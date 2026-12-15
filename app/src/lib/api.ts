/**
 * Talking to the Farm Manager server.
 *
 * The server address and the optional farm access key are kept on the device
 * and set on the Settings screen. Until they are, sensible defaults apply:
 * the web build talks to whoever served it, and a phone running the dev
 * build talks to port 4600 on the computer running Expo.
 */
import AsyncStorage from '@react-native-async-storage/async-storage'
import Constants from 'expo-constants'
import { Platform } from 'react-native'
import { demo, NO_AI } from './demo'
import { getLang } from './i18n'
import { allCached, cached, isLocal, isOffline, OfflineError, queue, remember, setReachable, sync } from './offline'
import { summary as localSummary } from './summary'

/** Set at build time for the portfolio's online demo (see lib/demo.ts). */
export const DEMO = process.env.EXPO_PUBLIC_DEMO === '1'

export type Rec = { id: string; createdAt?: string; updatedAt?: string; [k: string]: any }

export type Reminder = {
  kind: 'vaccination' | 'feed' | 'stock' | 'balance' | 'maintenance' | 'health' | 'birth'
  level: 'overdue' | 'warning' | 'due'
  title: string
  detail: string
  date: string
  ref: { collection: string; id: string }
}

export type Summary = {
  today: string
  livestock: Record<string, { head: number; sick: number }>
  month: { month: string; income: number; expense: number; net: number; expenseByCategory: Record<string, number> }
  balances: { id: string; name: string; balance: number; minBalance: number }[]
  totalBalance: number
  reminders: Reminder[]
}

const URL_KEY = 'farm.serverUrl'
const KEY_KEY = 'farm.accessKey'

function defaultUrl() {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && /:(8081|19006)$/.test(window.location.host)) return 'http://localhost:4600'
    return ''
  }
  const host = Constants.expoConfig?.hostUri?.split(':')[0]
  return host ? `http://${host}:4600` : ''
}

let cache: { url: string; key: string } | null = null

async function settings() {
  if (cache) return cache
  let url = ''
  let key = ''
  try {
    url = (await AsyncStorage.getItem(URL_KEY)) ?? ''
    key = (await AsyncStorage.getItem(KEY_KEY)) ?? ''
  } catch {}
  cache = { url: url || defaultUrl(), key }
  return cache
}

export async function getSettings() {
  return settings()
}

export async function saveSettings(url: string, key: string) {
  const clean = url.trim().replace(/\/+$/, '')
  await AsyncStorage.setItem(URL_KEY, clean)
  await AsyncStorage.setItem(KEY_KEY, key.trim())
  cache = { url: clean || defaultUrl(), key: key.trim() }
}

export async function request<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  if (DEMO) throw new Error(NO_AI)
  const { url, key } = await settings()
  let res: Response
  try {
    res = await fetch(`${url}/api${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...(key ? { 'x-farm-key': key } : {}), ...init.headers },
    })
  } catch {
    // No answer at all: no signal, or the server is down. Callers fall back to the copy on the phone.
    setReachable(false)
    throw new OfflineError()
  }
  setReachable(true)
  if (res.status === 204) return undefined as T
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw Object.assign(new Error(body.error ?? `Server said ${res.status}`), { status: res.status })
  return body as T
}

/** Collections added after the first release; an older farm server answers 404 for them. */
const NEWER = new Set(['breeding', 'milk'])
const tooOld = (c: string, e: any) => NEWER.has(c) && e?.status === 404
const OLD_SERVER = 'Your farm server is an older version that cannot save this yet. Update the server to use it.'

/** Collections the Overview needs, so it can be worked out on the phone when offline. */
const SUMMARY_COLLECTIONS = ['animals', 'vaccinations', 'inventory', 'accounts', 'transactions', 'maintenance', 'breeding']

const flush = () => sync((path, init) => request(path, init))

/** Once per session, keep a copy of everything the Overview needs, so it still opens without signal. */
let warmed = false
function warmCache() {
  if (warmed) return
  warmed = true
  for (const c of SUMMARY_COLLECTIONS) request<Rec[]>(`/${c}`).then((rows) => remember(c, rows)).catch(() => {})
}

const live = {
  async list(c: string): Promise<Rec[]> {
    await flush()
    try {
      return await remember(c, await request<Rec[]>(`/${c}`))
    } catch (e) {
      if (tooOld(c, e)) return []
      const rows = isOffline(e) ? await cached(c) : undefined
      if (rows) return [...rows]
      throw e
    }
  },
  async create(c: string, data: object): Promise<Rec> {
    try {
      await flush()
      return await request<Rec>(`/${c}`, { method: 'POST', body: JSON.stringify(data) })
    } catch (e) {
      if (tooOld(c, e)) throw new Error(OLD_SERVER)
      if (!isOffline(e)) throw e
      return (await queue({ op: 'create', c, data: { ...data } }))!
    }
  },
  async update(c: string, id: string, data: object): Promise<Rec> {
    try {
      if (isLocal(id)) throw new OfflineError()
      await flush()
      return await request<Rec>(`/${c}/${id}`, { method: 'PUT', body: JSON.stringify(data) })
    } catch (e) {
      if (!isOffline(e)) throw e
      return (await queue({ op: 'update', c, id, data: { ...data } }))!
    }
  },
  async remove(c: string, id: string): Promise<void> {
    try {
      if (isLocal(id)) throw new OfflineError()
      await flush()
      await request<void>(`/${c}/${id}`, { method: 'DELETE' })
    } catch (e) {
      if (!isOffline(e)) throw e
      await queue({ op: 'remove', c, id })
    }
  },
  async summary(): Promise<Summary> {
    await flush()
    try {
      const s = await request<Summary>('/summary')
      warmCache()
      return s
    } catch (e) {
      if (!isOffline(e)) throw e
      // Work it out here from the copy on the phone, with the same rules the server uses.
      const all = await allCached()
      if (!all.animals) throw e
      return localSummary(Object.fromEntries(SUMMARY_COLLECTIONS.map((k) => [k, all[k] ?? []])))
    }
  },
  status: () => request<{ ok: boolean; storage: string; ai: boolean; locked: boolean; ask?: boolean }>('/status'),
  diagnose: (body: { imageBase64: string; mediaType?: string; species?: string; notes?: string; animalId?: string }) =>
    request<{ result: Assessment; entry: Rec | null }>('/diagnose', { method: 'POST', body: JSON.stringify(body) }),
  async ask(body: { messages: AskMessage[]; species?: string; animal?: string; history?: string[] }): Promise<VetAnswer> {
    try {
      return await request<VetAnswer>('/ask', { method: 'POST', body: JSON.stringify({ ...body, lang: getLang() }) })
    } catch (e: any) {
      if (e?.status === 404) throw new Error(OLD_SERVER)
      throw e
    }
  },
  /** Send any changes made offline now. */
  sync: flush,
}

export const api: typeof live = DEMO
  ? {
      ...demo,
      status: async () => ({ ok: true, storage: 'browser', ai: false, locked: false }),
      diagnose: async () => { throw new Error(NO_AI) },
      ask: async () => { throw new Error(NO_AI) },
      sync: async () => {},
    }
  : live

export type AskMessage = { role: 'user' | 'assistant'; text: string }

/** The AI's answer to a symptom question. A screening aid, never a diagnosis. */
export type VetAnswer = {
  urgency: 'can_wait' | 'watch_closely' | 'call_vet_today' | 'emergency'
  answer: string
  likelyCauses: string[]
  doNow: string[]
  avoid: string[]
  callVetIf: string[]
  followUp: string[]
}

export type Assessment = {
  animalVisible: boolean
  species: string
  status: 'looks_healthy' | 'possible_concern' | 'likely_sick' | 'urgent'
  confidence: 'low' | 'medium' | 'high'
  signs: { sign: string; where: string }[]
  possibleConditions: string[]
  advice: string[]
  callVet: boolean
  summary: string
}
