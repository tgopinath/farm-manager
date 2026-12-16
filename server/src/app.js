/**
 * Farm Manager API.
 *
 *   GET    /api/status                      liveness + which storage is in use
 *   GET    /api/summary                     dashboard numbers and reminders
 *   GET    /api/:collection                 list
 *   POST   /api/:collection                 create
 *   PUT    /api/:collection/:id             update (merge)
 *   DELETE /api/:collection/:id             delete
 *   POST   /api/diagnose                    AI health check of a photo
 *   POST   /api/ask                         AI answers a symptom question (not a vet)
 *
 *   GET    /api/auth/state | POST /api/auth/setup | POST /api/auth/login | GET /api/auth/me
 *   GET/POST /api/team, PUT/DELETE /api/team/:id   owner only (see auth.js)
 *
 * Team access: once the first owner account exists, every /api call needs a
 * signed-in person (Authorization: Bearer <token>) and their role decides what
 * they may change. Before that, FARM_ACCESS_KEY (the old shared key, sent as
 * `x-farm-key`) still protects the server, and creating the owner needs it.
 *
 * The built web app (app/dist) is served from `/` when present, so one
 * hosted URL is both the API and the web version of the app.
 */
import express from 'express'
import cors from 'cors'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import * as store from './store.js'
import { summary } from './summary.js'
import { diagnose, aiReady } from './diagnose.js'
import { ask, askInput } from './ask.js'
import * as auth from './auth.js'

export function createApp({ accessKey = (process.env.FARM_ACCESS_KEY ?? '').trim(), webDir } = {}) {
const KEY = accessKey
const app = express()

app.use(cors())
app.use(express.json({ limit: '15mb' }))

app.get('/api/status', (_req, res) => res.json({ ok: true, storage: store.backend(), ai: aiReady(), ask: aiReady(), locked: !!KEY || auth.hasUsers(), accounts: auth.hasUsers() }))

auth.mount(app, { accessKey: KEY })

const FARM = store.COLLECTIONS.filter((c) => c !== 'users')
const all = () => Object.fromEntries(FARM.map((c) => [c, store.list(c)]))
/** Viewers only look; the AI photo check writes a health entry, so it needs a role that may. */
const canWrite = (c) => (req, res, next) => { req.routeCollection = c; auth.guard(req, res, next) }

app.get('/api/summary', (req, res) => {
  res.json(summary(all(), req.query.today ? String(req.query.today) : undefined))
})

app.post('/api/diagnose', canWrite('health'), async (req, res) => {
  const { imageBase64, mediaType, species, notes, animalId } = req.body ?? {}
  if (!imageBase64) return res.status(400).json({ error: 'imageBase64 is required' })
  if (!aiReady()) return res.status(503).json({ error: 'AI health check is not set up on the server (ANTHROPIC_API_KEY)' })
  try {
    const result = await diagnose({ imageBase64: String(imageBase64).replace(/^data:[^,]+,/, ''), mediaType, species, notes })
    let entry = null
    if (animalId && store.get('animals', animalId)) {
      entry = await store.create('health', {
        animalId,
        date: new Date().toISOString().slice(0, 10),
        kind: 'ai',
        summary: result.summary,
        status: result.status,
        details: result,
      })
      if (result.status === 'likely_sick' || result.status === 'urgent') {
        await store.update('animals', animalId, { status: 'sick' })
      }
    }
    res.json({ result, entry })
  } catch (err) {
    console.error('[diagnose]', err)
    res.status(err.status ?? 500).json({ error: err.message })
  }
})

/** Symptom questions in words. Same API key as the photo check; nothing is saved here. */
app.post('/api/ask', async (req, res) => {
  const input = askInput.safeParse(req.body ?? {})
  if (!input.success) return res.status(400).json({ error: 'Send messages: [{ role, text }], ending with the farmer\'s question' })
  if (!aiReady()) return res.status(503).json({ error: 'AI help is not set up on the server (ANTHROPIC_API_KEY)' })
  try {
    res.json(await ask(input.data))
  } catch (err) {
    console.error('[ask]', err)
    res.status(err.status ?? 500).json({ error: err.message })
  }
})

/** AI check on a CCTV snapshot. The server must be able to reach the camera. */
app.post('/api/cameras/:id/check', async (req, res) => {
  const cam = store.get('cameras', req.params.id)
  if (!cam) return res.status(404).json({ error: 'Camera not found' })
  if (!aiReady()) return res.status(503).json({ error: 'AI health check is not set up on the server (ANTHROPIC_API_KEY)' })
  try {
    const shot = await fetch(cam.url, { signal: AbortSignal.timeout(10000) })
    const type = shot.headers.get('content-type') ?? ''
    if (!shot.ok || !type.startsWith('image/')) throw Object.assign(new Error(`The camera did not return a picture (${shot.status} ${type || 'no type'})`), { status: 502 })
    const imageBase64 = Buffer.from(await shot.arrayBuffer()).toString('base64')
    res.json({ result: await diagnose({ imageBase64, mediaType: type.split(';')[0], notes: `CCTV snapshot from "${cam.name}"` }) })
  } catch (err) {
    const unreachable = err.name === 'TimeoutError' || err.cause?.code
    res.status(err.status ?? 502).json({ error: unreachable ? `The server could not reach ${cam.name}. A camera on your farm network is only reachable from a server on the same network.` : err.message })
  }
})

function collection(req, res, next) {
  if (!store.has(req.params.collection) || req.params.collection === 'users') return res.status(404).json({ error: `Unknown collection ${req.params.collection}` })
  next()
}

/** Fields the server owns. */
const clean = ({ id, createdAt, updatedAt, ...rest } = {}) => rest

app.get('/api/:collection', collection, (req, res) => res.json(store.list(req.params.collection)))

app.post('/api/:collection', collection, auth.guard, async (req, res, next) => {
  try { res.status(201).json(await store.create(req.params.collection, clean(req.body))) } catch (e) { next(e) }
})

app.put('/api/:collection/:id', collection, auth.guard, async (req, res, next) => {
  try {
    const r = await store.update(req.params.collection, req.params.id, clean(req.body))
    r ? res.json(r) : res.status(404).json({ error: 'Not found' })
  } catch (e) { next(e) }
})

app.delete('/api/:collection/:id', collection, auth.guard, async (req, res, next) => {
  try {
    (await store.remove(req.params.collection, req.params.id)) ? res.status(204).end() : res.status(404).json({ error: 'Not found' })
  } catch (e) { next(e) }
})

const WEB = webDir ?? process.env.FARM_WEB_DIR ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../app/dist')
if (fs.existsSync(WEB)) {
  app.use(express.static(WEB))
  app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(WEB, 'index.html')))
}

app.use((err, _req, res, _next) => {
  console.error(err)
  res.status(500).json({ error: err.message })
})

return app
}
