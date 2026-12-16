// Headless Chrome check of team sign-in on the full web build: node scripts/e2e-team.mjs
// Needs `npx expo export --platform web` in app/ first (app/dist). Starts the farm server on a temp store.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'

const ROOT = path.resolve(import.meta.dirname, '..')
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'farm-e2e-'))
const port = 4700 + Math.floor(Math.random() * 200), dbg = port + 1000, base = `http://127.0.0.1:${port}`
const env = { ...process.env, PORT: String(port), FARM_DATA_DIR: data, FARM_WEB_DIR: path.join(ROOT, 'app/dist'), FARM_ACCESS_KEY: '', ANTHROPIC_API_KEY: '' }
delete env.FARM_CATALYST_PROJECT_ID
const server = spawn('node', ['server/src/index.js'], { cwd: ROOT, env, stdio: 'ignore' })
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', `--remote-debugging-port=${dbg}`, `--user-data-dir=${data}/chrome`, 'about:blank'], { stdio: 'ignore' })
let failed = 0
const check = async (name, fn) => { try { await fn(); console.log('ok  ', name) } catch (e) { failed++; console.log('FAIL', name, '\n    ', e.message) } }
const api = async (method, p, body, token) => (await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body) })).json()
try {
  for (let i = 0; i < 50; i++) { try { if ((await fetch(base + '/api/status')).ok) break } catch {} await sleep(200) }
  const owner = (await api('POST', '/api/auth/setup', { name: 'Gopi', username: 'gopi', password: 'farm-pass-1' })).token
  await api('POST', '/api/team', { name: 'Ravi', username: 'ravi', password: 'pass-ravi1', role: 'worker' }, owner)
  let ws
  for (let i = 0; i < 60 && !ws; i++) { try { const p = (await (await fetch(`http://127.0.0.1:${dbg}/json`)).json()).find((t) => t.type === 'page'); if (p) ws = new WebSocket(p.webSocketDebuggerUrl) } catch {} if (!ws) await sleep(250) }
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j })
  let id = 0; const pending = {}
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (pending[m.id]) { pending[m.id](m); delete pending[m.id] } }
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending[i] = r; ws.send(JSON.stringify({ id: i, method, params })) })
  const js = async (expr) => (await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result.result?.value
  const until = async (expr, ms = 20000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await js(expr)) return } catch {} await sleep(250) } throw new Error('timed out: ' + expr + '\n     page: ' + String(await js('document.body.innerText')).slice(0, 300)) }
  const text = (s) => `document.body.innerText.includes(${JSON.stringify(s)})`
  // Type into the i-th input (visible ones only: screens below stay in the page) like a person would, then click a button by its text.
  const type = async (i, v) => {
    await js(`(() => { const all = [...document.querySelectorAll('input')].filter((x) => x.getClientRects().length); const el = all.at(${i}); el.focus(); el.select(); return true })()`)
    await send('Input.insertText', { text: v })
  }
  const click = (label) => js(`(() => { const b = [...document.querySelectorAll('[role=button]')].filter((x) => x.getClientRects().length).filter((x) => { const t = x.innerText.replace(/[\\uE000-\\uF8FF]/g, '').trim(); return t === ${JSON.stringify(label)} }).pop(); b.click(); return !!b })()`)
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true })

  await check('opening the farm without signing in goes to Sign in', async () => {
    await send('Page.navigate', { url: base + '/' })
    await until(`location.pathname === '/sign-in' && ${text('Sign in with the username and password')}`)
  })
  await check('a worker signs in and sees the farm; Settings shows their role and no team button', async () => {
    await type(-2, 'ravi'); await type(-1, 'pass-ravi1'); await click('Sign in')
    await until(`location.pathname === '/'`)
    await send('Page.navigate', { url: base + '/settings' })
    await until(text('Signed in as Ravi (Worker)'))
    assert.equal(await js(text('People and roles')), false)
  })
  await check('a wrong password is refused with a message', async () => {
    await click('Sign out'); await until(`location.pathname === '/sign-in' && ${text('Sign in with the username')} && !${text('Farm access key')}`); await sleep(500)
    await type(-2, 'ravi'); await type(-1, 'nope-nope'); await click('Sign in')
    await until(text('Wrong username or password'))
  })
  await check('the owner signs in, opens People and roles, and adds a viewer', async () => {
    await type(-2, 'gopi'); await type(-1, 'farm-pass-1'); await click('Sign in')
    await until(`location.pathname === '/'`)
    await send('Page.navigate', { url: base + '/team' })
    await until(text('@ravi'))
    const n = await js(`[...document.querySelectorAll('input')].filter((x) => x.getClientRects().length).length`)
    await type(n - 3, 'Mala'); await type(n - 2, 'mala'); await type(n - 1, 'pass-mala1')
    await click('Viewer'); await click('Add')
    await until(text('@mala'))
    assert.equal(await js(`document.documentElement.scrollWidth > innerWidth + 1`), false, 'team page scrolls sideways')
    const people = await api('GET', '/api/team', null, owner)
    assert.equal(people.find((u) => u.username === 'mala').role, 'viewer')
  })
  await check('Buy and sell says plainly when the marketplace is not switched on', async () => {
    await send('Page.navigate', { url: base + '/market' })
    await until(text('The marketplace is not switched on yet'))
  })
  ws.close()
} finally {
  const exited = new Promise((r) => chrome.once('exit', r))
  chrome.kill(); server.kill()
  await Promise.race([exited, sleep(5000)])
  fs.rmSync(data, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}
process.exit(failed ? 1 : 0)
