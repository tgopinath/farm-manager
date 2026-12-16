/**
 * Team access: one account per person, each with a role.
 *
 *   owner    everything, plus adding and removing people
 *   manager  everything except the team
 *   worker   sees everything; adds and updates animals, health, vaccinations, breeding, milk,
 *            stock and upkeep; cannot touch money, bank accounts, cameras, or delete anything
 *   viewer   sees everything, changes nothing
 *
 * Accounts live in the `users` collection (same storage as the farm), with scrypt password
 * hashes. Signing in returns a token signed with HMAC; FARM_SESSION_SECRET sets the secret,
 * otherwise one is made on first start and kept in storage so tokens survive a restart.
 * Until the first owner is created the server behaves as before (open, or FARM_ACCESS_KEY).
 */
import crypto from 'node:crypto'
import { z } from 'zod'
import * as store from './store.js'

export const ROLES = ['owner', 'manager', 'worker', 'viewer']
const WORKER_WRITE = new Set(['animals', 'health', 'vaccinations', 'breeding', 'milk', 'inventory', 'maintenance'])
const TOKEN_DAYS = 30

export const users = () => store.list('users').filter((u) => u.kind === 'user')
export const hasUsers = () => users().length > 0
export const publicUser = ({ passHash, salt, ...u }) => u
const byName = (username) => users().find((u) => u.username === username.trim().toLowerCase())

function hash(password, salt) {
  return crypto.scryptSync(password, salt, 32).toString('hex')
}
function verify(password, u) {
  const a = Buffer.from(hash(password, u.salt), 'hex'), b = Buffer.from(u.passHash, 'hex')
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}

async function secret() {
  if (process.env.FARM_SESSION_SECRET) return process.env.FARM_SESSION_SECRET
  const s = store.list('users').find((r) => r.kind === 'secret')
  if (s) return s.value
  return (await store.create('users', { kind: 'secret', value: crypto.randomBytes(32).toString('hex') })).value
}
const b64 = (s) => Buffer.from(s).toString('base64url')
async function sign(payload) {
  const body = b64(JSON.stringify(payload))
  return `${body}.${crypto.createHmac('sha256', await secret()).update(body).digest('base64url')}`
}
export async function readToken(token) {
  const [body, sig] = String(token || '').split('.')
  if (!body || !sig) return null
  const want = crypto.createHmac('sha256', await secret()).update(body).digest('base64url')
  if (sig.length !== want.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return null
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString())
    if (!p.exp || p.exp < Date.now()) return null
    const u = store.get('users', p.uid)
    // A password change or removal ends old sessions: the token carries the account's version.
    if (!u || u.kind !== 'user' || u.disabled || (u.ver ?? 0) !== p.ver) return null
    return u
  } catch {
    return null
  }
}
const tokenFor = (u) => sign({ uid: u.id, ver: u.ver ?? 0, exp: Date.now() + TOKEN_DAYS * 864e5 })

/** May this role do this method on this collection? */
export function allowed(role, method, collection) {
  if (method === 'GET') return true
  if (role === 'owner' || role === 'manager') return true
  if (role === 'worker') return method !== 'DELETE' && WORKER_WRITE.has(collection)
  return false
}

const username = z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{3,30}$/, 'Username: 3 to 30 letters, numbers, dot, dash or underscore')
const password = z.string().min(8, 'Password: at least 8 characters').max(200)
const name = z.string().trim().min(1).max(60)
export const setupInput = z.object({ name, username, password, accessKey: z.string().optional() })
export const loginInput = z.object({ username: z.string().min(1).max(60), password: z.string().min(1).max(200) })
export const memberInput = z.object({ name, username, password, role: z.enum(ROLES) })
export const memberPatch = z.object({ name: name.optional(), role: z.enum(ROLES).optional(), password: password.optional(), disabled: z.boolean().optional() })

async function createUser({ name, username, password, role }) {
  if (byName(username)) throw Object.assign(new Error('That username is already taken'), { status: 409 })
  const salt = crypto.randomBytes(16).toString('hex')
  return store.create('users', { kind: 'user', name, username, role, salt, passHash: hash(password, salt), ver: 0 })
}

// Slow down password guessing: a few tries per username per 15 minutes.
const tries = new Map()
function tooMany(key) {
  const now = Date.now(), t = (tries.get(key) || []).filter((x) => now - x < 15 * 60e3)
  tries.set(key, t)
  return t.length >= 8
}
const failed = (key) => tries.set(key, [...(tries.get(key) || []), Date.now()])

/** Express routes under /api/auth and /api/team, and the middleware that guards the rest. */
export function mount(app, { accessKey }) {
  app.get('/api/auth/state', (_req, res) => res.json({ setup: !hasUsers(), legacyKey: !!accessKey }))

  app.post('/api/auth/setup', async (req, res) => {
    if (hasUsers()) return res.status(409).json({ error: 'This farm already has an owner. Sign in instead.' })
    const input = setupInput.safeParse(req.body ?? {})
    if (!input.success) return res.status(400).json({ error: input.error.issues[0].message })
    // A server that was protected by a shared key keeps that protection until the owner exists.
    if (accessKey && input.data.accessKey !== accessKey) return res.status(401).json({ error: 'Enter the farm access key to create the owner account' })
    const u = await createUser({ ...input.data, role: 'owner' })
    res.status(201).json({ token: await tokenFor(u), user: publicUser(u) })
  })

  app.post('/api/auth/login', async (req, res) => {
    const input = loginInput.safeParse(req.body ?? {})
    if (!input.success) return res.status(400).json({ error: 'Enter your username and password' })
    const key = input.data.username.trim().toLowerCase()
    if (tooMany(key)) return res.status(429).json({ error: 'Too many tries. Wait 15 minutes.' })
    const u = byName(key)
    if (!u || u.disabled || !verify(input.data.password, u)) {
      failed(key)
      return res.status(401).json({ error: 'Wrong username or password' })
    }
    tries.delete(key)
    res.json({ token: await tokenFor(u), user: publicUser(u) })
  })

  // Everything else under /api: who is calling, and may they?
  app.use('/api', async (req, res, next) => {
    if (!hasUsers()) {
      if (!accessKey || req.get('x-farm-key') === accessKey) return next()
      return res.status(401).json({ error: 'Wrong or missing farm access key', code: 'key' })
    }
    const m = /^Bearer (.+)$/.exec(req.get('authorization') || '')
    const u = m ? await readToken(m[1]) : null
    if (!u) return res.status(401).json({ error: 'Please sign in', code: 'login' })
    req.user = u
    next()
  })

  app.get('/api/auth/me', (req, res) => res.json({ user: req.user ? publicUser(req.user) : null, setup: !hasUsers() }))

  const ownerOnly = (req, res, next) => (req.user?.role === 'owner' ? next() : res.status(403).json({ error: 'Only the farm owner can manage the team' }))
  app.get('/api/team', ownerOnly, (_req, res) => res.json(users().map(publicUser)))
  app.post('/api/team', ownerOnly, async (req, res) => {
    const input = memberInput.safeParse(req.body ?? {})
    if (!input.success) return res.status(400).json({ error: input.error.issues[0].message })
    try { res.status(201).json(publicUser(await createUser(input.data))) } catch (e) { res.status(e.status ?? 500).json({ error: e.message }) }
  })
  const lastOwner = (id) => users().filter((u) => u.role === 'owner' && !u.disabled).every((u) => u.id === id)
  app.put('/api/team/:id', ownerOnly, async (req, res) => {
    const u = store.get('users', req.params.id)
    if (!u || u.kind !== 'user') return res.status(404).json({ error: 'Not found' })
    const input = memberPatch.safeParse(req.body ?? {})
    if (!input.success) return res.status(400).json({ error: input.error.issues[0].message })
    const p = input.data
    if (u.role === 'owner' && ((p.role && p.role !== 'owner') || p.disabled) && lastOwner(u.id)) return res.status(409).json({ error: 'The farm needs at least one owner' })
    const patch = { ...(p.name ? { name: p.name } : {}), ...(p.role ? { role: p.role } : {}), ...(p.disabled != null ? { disabled: p.disabled } : {}) }
    if (p.password) { patch.salt = crypto.randomBytes(16).toString('hex'); patch.passHash = hash(p.password, patch.salt) }
    if (p.password || p.disabled || (p.role && p.role !== u.role)) patch.ver = (u.ver ?? 0) + 1
    res.json(publicUser(await store.update('users', u.id, patch)))
  })
  app.delete('/api/team/:id', ownerOnly, async (req, res) => {
    const u = store.get('users', req.params.id)
    if (!u || u.kind !== 'user') return res.status(404).json({ error: 'Not found' })
    if (u.role === 'owner' && lastOwner(u.id)) return res.status(409).json({ error: 'The farm needs at least one owner' })
    await store.remove('users', u.id)
    res.status(204).end()
  })
  /** Anyone signed in may change their own password. */
  app.post('/api/auth/password', async (req, res) => {
    if (!req.user) return res.status(400).json({ error: 'Create the owner account first' })
    const input = z.object({ current: z.string(), password }).safeParse(req.body ?? {})
    if (!input.success) return res.status(400).json({ error: input.error.issues[0].message })
    if (!verify(input.data.current, req.user)) return res.status(401).json({ error: 'Current password is wrong' })
    const salt = crypto.randomBytes(16).toString('hex')
    const u = await store.update('users', req.user.id, { salt, passHash: hash(input.data.password, salt), ver: (req.user.ver ?? 0) + 1 })
    res.json({ token: await tokenFor(u), user: publicUser(u) })
  })
}

/** Role check for a farm-record route. */
export function guard(req, res, next) {
  if (!req.user) return next() // no accounts yet: the old behaviour
  if (allowed(req.user.role, req.method, req.params.collection ?? req.routeCollection)) return next()
  res.status(403).json({ error: `A ${req.user.role} cannot do that`, code: 'role' })
}
