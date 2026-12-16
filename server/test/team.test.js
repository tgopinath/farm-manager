// Team access: owner setup, sign-in, roles, team management. Runs the real routes on a temp file store.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'farm-team-'))
process.env.FARM_DATA_DIR = dir
for (const k of ['FARM_CATALYST_PROJECT_ID', 'FARM_SESSION_SECRET', 'ANTHROPIC_API_KEY']) delete process.env[k]
const store = await import('../src/store.js')
const { createApp } = await import('../src/app.js')

let server, base
const call = async (method, p, body, token, extra = {}) => {
  const r = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...extra }, body: body ? JSON.stringify(body) : undefined })
  return { status: r.status, body: r.status === 204 ? null : await r.json().catch(() => null) }
}
before(async () => {
  await store.load()
  server = createApp({ accessKey: 'old-shared-key', webDir: path.join(dir, 'none') }).listen(0)
  base = `http://127.0.0.1:${server.address().port}`
})
after(() => { server?.close(); fs.rmSync(dir, { recursive: true, force: true }) })

let owner, worker, viewer, manager
test('before the owner exists, the old shared key still guards the farm', async () => {
  assert.deepEqual((await call('GET', '/api/auth/state')).body, { setup: true, legacyKey: true })
  assert.equal((await call('GET', '/api/animals')).status, 401)
  assert.equal((await call('GET', '/api/animals', null, null, { 'x-farm-key': 'old-shared-key' })).status, 200)
})

test('creating the owner needs the old key, then the shared key stops working', async () => {
  assert.equal((await call('POST', '/api/auth/setup', { name: 'Gopi', username: 'gopi', password: 'farm-pass-1' })).status, 401)
  assert.equal((await call('POST', '/api/auth/setup', { name: 'Gopi', username: 'gopi', password: 'short', accessKey: 'old-shared-key' })).status, 400)
  const r = await call('POST', '/api/auth/setup', { name: 'Gopi', username: 'Gopi', password: 'farm-pass-1', accessKey: 'old-shared-key' })
  assert.equal(r.status, 201)
  assert.equal(r.body.user.role, 'owner'); assert.equal(r.body.user.username, 'gopi')
  assert.ok(!('passHash' in r.body.user) && !('salt' in r.body.user))
  owner = r.body.token
  assert.equal((await call('POST', '/api/auth/setup', { name: 'X', username: 'xxx', password: 'farm-pass-2', accessKey: 'old-shared-key' })).status, 409)
  assert.equal((await call('GET', '/api/animals', null, null, { 'x-farm-key': 'old-shared-key' })).status, 401)
  assert.equal((await call('GET', '/api/animals', null, owner)).status, 200)
  assert.equal((await call('GET', '/api/auth/me', null, owner)).body.user.name, 'Gopi')
})

test('the owner adds people with roles; usernames are unique; users never leak through the generic routes', async () => {
  for (const [username, role] of [['ravi', 'worker'], ['mala', 'viewer'], ['kumar', 'manager']]) {
    const r = await call('POST', '/api/team', { name: username, username, password: 'pass-' + username + '1', role }, owner)
    assert.equal(r.status, 201, JSON.stringify(r.body))
  }
  assert.equal((await call('POST', '/api/team', { name: 'R', username: 'ravi', password: 'whatever-1', role: 'viewer' }, owner)).status, 409)
  assert.equal((await call('GET', '/api/team', null, owner)).body.length, 4)
  assert.equal((await call('GET', '/api/users', null, owner)).status, 404)
  worker = (await call('POST', '/api/auth/login', { username: 'ravi', password: 'pass-ravi1' })).body.token
  viewer = (await call('POST', '/api/auth/login', { username: 'mala', password: 'pass-mala1' })).body.token
  manager = (await call('POST', '/api/auth/login', { username: 'KUMAR', password: 'pass-kumar1' })).body.token
  assert.ok(worker && viewer && manager)
  assert.equal((await call('POST', '/api/auth/login', { username: 'ravi', password: 'nope' })).status, 401)
})

test('roles decide what each person may change', async () => {
  const goat = await call('POST', '/api/animals', { name: 'Lakshmi', species: 'goat' }, worker)
  assert.equal(goat.status, 201)
  assert.equal((await call('PUT', `/api/animals/${goat.body.id}`, { status: 'sick' }, worker)).status, 200)
  assert.equal((await call('DELETE', `/api/animals/${goat.body.id}`, null, worker)).status, 403)
  assert.equal((await call('POST', '/api/transactions', { amount: 500 }, worker)).status, 403)
  assert.equal((await call('POST', '/api/milk', { morningL: 2 }, worker)).status, 201)
  assert.equal((await call('GET', '/api/transactions', null, viewer)).status, 200)
  assert.equal((await call('POST', '/api/animals', { name: 'X' }, viewer)).status, 403)
  assert.equal((await call('GET', '/api/summary', null, viewer)).status, 200)
  assert.equal((await call('POST', '/api/transactions', { amount: 500 }, manager)).status, 201)
  assert.equal((await call('DELETE', `/api/animals/${goat.body.id}`, null, manager)).status, 204)
  assert.equal((await call('GET', '/api/team', null, manager)).status, 403)
  assert.equal((await call('POST', '/api/diagnose', { imageBase64: 'x' }, viewer)).status, 403)
  assert.equal((await call('GET', '/api/animals')).status, 401)
  assert.equal((await call('GET', '/api/animals', null, 'forged.token')).status, 401)
})

test('changing a role or password ends old sessions; the last owner stays', async () => {
  const team = (await call('GET', '/api/team', null, owner)).body
  const ravi = team.find((u) => u.username === 'ravi'), gopi = team.find((u) => u.username === 'gopi')
  assert.equal((await call('PUT', `/api/team/${ravi.id}`, { role: 'viewer' }, owner)).status, 200)
  assert.equal((await call('GET', '/api/animals', null, worker)).status, 401)
  assert.equal((await call('PUT', `/api/team/${gopi.id}`, { role: 'manager' }, owner)).status, 409)
  assert.equal((await call('DELETE', `/api/team/${gopi.id}`, null, owner)).status, 409)
  const p = await call('POST', '/api/auth/password', { current: 'pass-mala1', password: 'new-pass-mala' }, viewer)
  assert.equal(p.status, 200)
  assert.equal((await call('GET', '/api/animals', null, viewer)).status, 401)
  assert.equal((await call('GET', '/api/animals', null, p.body.token)).status, 200)
  assert.equal((await call('DELETE', `/api/team/${ravi.id}`, null, owner)).status, 204)
  assert.equal((await call('POST', '/api/auth/login', { username: 'ravi', password: 'pass-ravi1' })).status, 401)
})

test('accounts survive a restart (stored with the farm, passwords hashed)', async () => {
  await new Promise((r) => setTimeout(r, 120))
  const saved = JSON.parse(fs.readFileSync(path.join(dir, 'db.json'), 'utf8'))
  const gopi = saved.users.find((u) => u.username === 'gopi')
  assert.ok(gopi.passHash && gopi.passHash !== 'farm-pass-1' && gopi.salt)
  assert.ok(saved.users.some((u) => u.kind === 'secret'))
})
