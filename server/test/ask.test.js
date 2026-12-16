// AI vet help: the route and the answer shape, with Anthropic's API mocked (no key is used).
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'farm-ask-'))
process.env.FARM_DATA_DIR = dir
delete process.env.ANTHROPIC_API_KEY
const store = await import('../src/store.js')
const { createApp } = await import('../src/app.js')
const askMod = await import('../src/ask.js')

let server, base
before(async () => { await store.load(); server = createApp({ accessKey: '', webDir: path.join(dir, 'x') }).listen(0); base = `http://127.0.0.1:${server.address().port}` })
after(() => { server?.close(); fs.rmSync(dir, { recursive: true, force: true }); delete process.env.ANTHROPIC_API_KEY })
const post = (body) => fetch(base + '/api/ask', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })

test('without ANTHROPIC_API_KEY the server says AI help is not set up (503)', async () => {
  const r = await post({ messages: [{ role: 'user', text: 'My goat is not eating' }] })
  assert.equal(r.status, 503)
  assert.match((await r.json()).error, /ANTHROPIC_API_KEY/)
})

test('bad input is refused before any AI call', async () => {
  process.env.ANTHROPIC_API_KEY = 'test-only'
  assert.equal((await post({ messages: [] })).status, 400)
  assert.equal((await post({ messages: [{ role: 'assistant', text: 'hi' }] })).status, 400)
})

test('a question returns the structured, no-dose answer from the model', async () => {
  process.env.ANTHROPIC_API_KEY = 'test-only'
  let sent
  askMod.setClient({ beta: { messages: { parse: async (req) => { sent = req; return { stop_reason: 'end_turn', model: 'mock', parsed_output: {
    urgency: 'call_vet_today', answer: 'A swollen left side can be bloat.', likelyCauses: ['Bloat'], doNow: ['Keep her standing and walking'], avoid: ['Do not give oil by force'], callVetIf: ['She cannot stand'], followUp: ['Is the left side tight like a drum?'],
  } } } } } })
  const r = await post({ messages: [{ role: 'user', text: 'Goat belly swollen on the left' }], species: 'goat', lang: 'ta' })
  assert.equal(r.status, 200)
  const j = await r.json()
  assert.equal(j.urgency, 'call_vet_today'); assert.deepEqual(j.likelyCauses, ['Bloat'])
  assert.match(sent.system, /Never give drug names with doses/)
  assert.match(sent.system, /Tamil/)
  assert.match(sent.messages[0].content, /Species: goat/)
})
