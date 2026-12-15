/**
 * The demo build: the whole farm lives in this browser instead of on a server.
 *
 * Built with EXPO_PUBLIC_DEMO=1 for the portfolio, so anyone with the link can
 * click through a working app. It starts from a sample farm dated relative to
 * today, saves every change in localStorage, and works out the dashboard with
 * the server's own summary.js. The AI health check is the one thing it cannot
 * do, because that needs the server's API key; it says so rather than faking
 * a result.
 */
import type { Rec } from './api'
import { summary } from './summary'

const KEY = 'farm.demo.v2'
type DB = Record<string, Rec[]>

let db: DB | null = null
const memory: { saved?: string } = {}

const day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10)
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36)

function seed(): DB {
  const now = new Date().toISOString()
  // Stable ids, so a sample animal has a link that works for everyone (e.g. /animal/raja).
  let n = 0
  const r = (data: Record<string, any>): Rec => ({ ...data, id: data.id ?? `s${++n}`, createdAt: now, updatedAt: now })
  const sbi = r({ name: 'SBI savings', openingBalance: 42000, minBalance: 15000 })
  const cash = r({ name: 'Cash box', openingBalance: 3000, minBalance: 2000 })
  const lakshmi = r({ id: 'lakshmi', species: 'goat', name: 'Lakshmi', tag: 'G-014', breed: 'Boer', sex: 'female', status: 'pregnant', birthDate: '2024-03-10', weightKg: 38, count: 1 })
  const raja = r({ id: 'raja', species: 'goat', name: 'Raja', tag: 'G-002', breed: 'Jamunapari', sex: 'male', status: 'sick', birthDate: '2023-01-05', weightKg: 52, count: 1, notes: 'Coughing since Monday' })
  const gauri = r({ id: 'gauri', species: 'cow', name: 'Gauri', tag: 'C-01', breed: 'Gir', sex: 'female', status: 'healthy', birthDate: '2021-07-01', weightKg: 380, count: 1 })
  const tx = (type: string, amount: number, category: string, d: number, accountId: string, species = '') =>
    r({ type, amount, category, date: day(d), accountId, species })
  return {
    accounts: [sbi, cash],
    animals: [
      lakshmi, raja, gauri,
      r({ species: 'goat', name: 'Kid group', breed: 'Mixed', sex: 'mixed', status: 'healthy', count: 9 }),
      r({ id: 'nandi', species: 'cow', name: 'Nandi', tag: 'C-02', breed: 'Sahiwal', sex: 'male', status: 'healthy', count: 1 }),
      ...extraAnimals(r),
      r({ species: 'chicken', name: 'Layer flock A', breed: 'BV-380', sex: 'female', status: 'healthy', count: 120 }),
      r({ species: 'chicken', name: 'Country chickens', breed: 'Kadaknath', sex: 'mixed', status: 'healthy', count: 35 }),
    ],
    vaccinations: [
      r({ vaccine: 'PPR', species: 'goat', dueDate: day(-2) }),
      r({ vaccine: 'Lasota (ND)', species: 'chicken', dueDate: day(3) }),
      r({ vaccine: 'FMD', animalId: gauri.id, dueDate: day(20) }),
      r({ vaccine: 'ET', animalId: lakshmi.id, dueDate: day(-30), givenDate: day(-30) }),
    ],
    inventory: [
      r({ name: 'Layer mash', category: 'feed', quantity: 45, unit: 'kg', minLevel: 30, dailyUse: 14, unitCost: 32 }),
      r({ name: 'Green fodder', category: 'feed', quantity: 600, unit: 'kg', minLevel: 150, dailyUse: 45 }),
      r({ name: 'Goat pellets', category: 'feed', quantity: 120, unit: 'kg', minLevel: 40, dailyUse: 6, unitCost: 28 }),
      r({ name: 'Mineral mixture', category: 'medicine', quantity: 4, unit: 'kg', minLevel: 2 }),
      r({ name: 'Eggs in store', category: 'produce', quantity: 180, unit: 'pcs' }),
    ],
    maintenance: [
      r({ title: 'Clean water tank', asset: 'Main tank', everyDays: 30, lastDone: day(-27) }),
      r({ title: 'Service borewell pump', asset: 'Pump', dueDate: day(-1), cost: 1500 }),
      r({ title: 'Lime wash poultry shed', asset: 'Shed B', everyDays: 90, lastDone: day(-40) }),
    ],
    transactions: [
      tx('income', 9600, 'Eggs', -3, sbi.id, 'chicken'), tx('income', 14200, 'Milk', -5, sbi.id, 'cow'),
      tx('income', 18000, 'Animal sale', -12, sbi.id, 'goat'), tx('expense', 22400, 'Feed', -8, sbi.id),
      tx('expense', 1800, 'Vet', -2, cash.id, 'goat'), tx('expense', 12000, 'Labour', -1, sbi.id),
      tx('expense', 2300, 'Electricity', -6, sbi.id), tx('expense', 900, 'Medicine', -4, cash.id),
      tx('expense', 14500, 'Feed', -35, sbi.id), tx('income', 15800, 'Milk', -36, sbi.id, 'cow'),
    ],
    health: [r({ animalId: raja.id, date: day(-2), kind: 'vet', summary: 'Vet visit: mild respiratory infection. Oxytetracycline for 5 days.', cost: 600 }), ...weighings(r)],
    breeding: breedingSeed(r),
    milk: milkSeed(r),
    cameras: [r({ name: 'Goat shed', kind: 'hls', url: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8', location: 'Shed A (demo stream)' })],
  }
}

type Make = (data: Record<string, any>) => Rec

/** Family links for the sample herd: Lakshmi's earlier kids by Raja, and Gauri's calf by Nandi. */
function extraAnimals(r: Make): Rec[] {
  return [
    r({ id: 'meena', species: 'goat', name: 'Meena', tag: 'G-021', breed: 'Boer cross', sex: 'female', status: 'healthy', birthDate: day(-210), weightKg: 24, count: 1, damId: 'lakshmi', sireId: 'raja' }),
    r({ id: 'veeran', species: 'goat', name: 'Veeran', tag: 'G-022', breed: 'Boer cross', sex: 'male', status: 'healthy', birthDate: day(-210), weightKg: 27, count: 1, damId: 'lakshmi', sireId: 'raja' }),
    r({ id: 'kamadhenu', species: 'cow', name: 'Kamadhenu', tag: 'C-03', breed: 'Gir', sex: 'female', status: 'healthy', birthDate: day(-400), weightKg: 190, count: 1, damId: 'gauri', sireId: 'nandi' }),
  ]
}

/** Monthly weighings, so the weight-gain report has something to show. */
function weighings(r: Make): Rec[] {
  const w = (animalId: string, d: number, kg: number) => r({ animalId, date: day(d), kind: 'weight', weightKg: kg, summary: `${kg} kg on a scale` })
  return [
    w('meena', -90, 15.5), w('meena', -60, 18.4), w('meena', -30, 21.3), w('meena', -2, 24),
    w('veeran', -90, 17), w('veeran', -60, 20.6), w('veeran', -30, 24.1), w('veeran', -2, 27),
    w('raja', -60, 54), w('raja', -2, 52),
    w('lakshmi', -45, 34), w('lakshmi', -5, 38),
  ]
}

function breedingSeed(r: Make): Rec[] {
  return [
    r({ damId: 'lakshmi', sireId: 'raja', matingDate: day(-145), outcome: 'pregnant' }), // due in 5 days
    r({ damId: 'lakshmi', sireId: 'raja', matingDate: day(-360), outcome: 'born', birthDate: day(-210), born: 2, offspringIds: ['meena', 'veeran'] }),
    r({ damId: 'gauri', sireId: 'nandi', matingDate: day(-60), outcome: 'mated' }),
  ]
}

/** Two weeks of milk from Gauri, easing off a little this week. */
function milkSeed(r: Make): Rec[] {
  const out: Rec[] = []
  for (let i = 13; i >= 0; i--) {
    const m = Math.round((6.2 - (i < 7 ? 0.3 : 0) + ((i * 7) % 5) * 0.1) * 10) / 10
    const e = Math.round((m - 1.1) * 10) / 10
    if (i === 0) continue // today's milking is left for you to enter
    out.push(r({ animalId: 'gauri', date: day(-i), morningL: m, eveningL: e }))
  }
  return out
}

function read(): string | undefined {
  try { return globalThis.localStorage?.getItem(KEY) ?? memory.saved } catch { return memory.saved }
}

function write() {
  const text = JSON.stringify(db)
  memory.saved = text
  try { globalThis.localStorage?.setItem(KEY, text) } catch {}
}

function load(): DB {
  if (db) return db
  try { db = JSON.parse(read() ?? '') } catch { db = null }
  if (!db) { db = seed(); write() }
  if (!db.breeding) {
    // A sample farm saved before breeding and milk existed: add the new sample records, keep the farmer's changes.
    const fresh = seed()
    const have = new Set((db.animals ?? []).map((a) => a.id))
    if (have.has('lakshmi') && have.has('gauri')) {
      db.animals = [...db.animals, ...fresh.animals.filter((a) => ['meena', 'veeran', 'kamadhenu'].includes(a.id) && !have.has(a.id))]
      db.animals = db.animals.map((a) => (a.name === 'Nandi' && !have.has('nandi') ? { ...a, id: 'nandi' } : a))
      const fresh_ = (rs: Rec[]) => rs.map((x) => ({ ...x, id: uid() }))
      db.health = [...(db.health ?? []), ...fresh_(fresh.health.filter((h) => h.kind === 'weight'))]
      db.breeding = fresh_(fresh.breeding)
      db.milk = fresh_(fresh.milk)
    } else {
      db.breeding = []
      db.milk = []
    }
    write()
  }
  return db
}

const rows = (c: string) => (load()[c] ??= [])
const tick = () => new Promise((r) => setTimeout(r, 120)) // feels like a network call

export const demo = {
  async list(c: string) { await tick(); return [...rows(c)] },
  async create(c: string, data: object) {
    await tick()
    const now = new Date().toISOString()
    const rec: Rec = { ...data, id: uid(), createdAt: now, updatedAt: now }
    rows(c).push(rec); write(); return rec
  },
  async update(c: string, id: string, data: object) {
    await tick()
    const list = rows(c)
    const i = list.findIndex((r) => r.id === id)
    if (i < 0) throw new Error('Not found')
    list[i] = { ...list[i], ...data, id, updatedAt: new Date().toISOString() }
    write(); return list[i]
  },
  async remove(c: string, id: string) {
    await tick()
    load()[c] = rows(c).filter((r) => r.id !== id); write()
  },
  async summary() { await tick(); return summary(load()) },
  reset() { db = seed(); write() },
}

export const NO_AI = 'The AI health check needs the farm server and its API key, so it is switched off in this online demo. Everything else works and saves in your browser.'
