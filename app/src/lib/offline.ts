/**
 * Offline support for the full (server) build.
 *
 * Every list the server sends is kept on the device. When the server can't be
 * reached, screens read that copy, and adds, edits and deletes go into an
 * outbox that is replayed in order once the server answers again. A record
 * added offline gets a temporary `local-` id; when the server gives it a real
 * one, the outbox and the cached rows that point at it (an animal's health
 * entries, say) are rewritten to the new id.
 *
 * Conflicts: the server keeps whichever write reaches it last.
 */
import AsyncStorage from '@react-native-async-storage/async-storage'
import type { Rec } from './api'

const CACHE_KEY = 'farm.cache.v1'
const OUTBOX_KEY = 'farm.outbox.v1'

export type Op =
  | { op: 'create'; c: string; id: string; data: Record<string, any> }
  | { op: 'update'; c: string; id: string; data: Record<string, any> }
  | { op: 'remove'; c: string; id: string }

export type SyncState = { pending: number; offline: boolean; syncing: boolean; error: string | null }

/** Thrown by `request` when there was no answer at all, as opposed to an error from the server. */
export class OfflineError extends Error {
  offline = true
  constructor() { super('No connection to the farm server') }
}
export const isOffline = (e: unknown) => !!(e as any)?.offline

let cache: Record<string, Rec[]> | null = null
let outbox: Op[] | null = null
let state: SyncState = { pending: 0, offline: false, syncing: false, error: null }
const listeners = new Set<(s: SyncState) => void>()

export function onSync(cb: (s: SyncState) => void) {
  listeners.add(cb)
  cb(state)
  return () => { listeners.delete(cb) }
}
export const syncState = () => state

/** Called on every server call: whether the server answered at all. */
export function setReachable(ok: boolean) {
  if (state.offline === !ok) return
  set({ offline: !ok })
}

function set(patch: Partial<SyncState>) {
  state = { ...state, ...patch, pending: outbox?.length ?? state.pending }
  listeners.forEach((cb) => cb(state))
}

async function load() {
  if (cache && outbox) return
  try {
    cache = JSON.parse((await AsyncStorage.getItem(CACHE_KEY)) ?? '{}') ?? {}
    outbox = JSON.parse((await AsyncStorage.getItem(OUTBOX_KEY)) ?? '[]') ?? []
  } catch {
    cache = {}
    outbox = []
  }
  set({})
}

// Writes are chained so two quick saves can't land out of order.
let writing: Promise<void> = Promise.resolve()
function persist() {
  const c = JSON.stringify(cache)
  const o = JSON.stringify(outbox)
  writing = writing.then(() => AsyncStorage.multiSet([[CACHE_KEY, c], [OUTBOX_KEY, o]])).catch(() => {})
  return writing
}

export async function cached(c: string): Promise<Rec[] | undefined> {
  await load()
  return cache![c]
}

export async function allCached() {
  await load()
  return cache!
}

/** Keep the server's copy of a collection, with any changes still waiting on top. */
export async function remember(c: string, rows: Rec[]) {
  await load()
  cache![c] = rows
  for (const op of outbox!) if (op.c === c) applyToCache(op)
  await persist()
  return cache![c]
}

function applyToCache(op: Op) {
  const rows = (cache![op.c] ??= [])
  const i = rows.findIndex((r) => r.id === op.id)
  if (op.op === 'remove') { if (i >= 0) rows.splice(i, 1); return }
  const now = new Date().toISOString()
  if (i >= 0) rows[i] = { ...rows[i], ...op.data, id: op.id, updatedAt: now }
  else rows.push({ ...op.data, id: op.id, createdAt: now, updatedAt: now })
}

const uid = () => `local-${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`
export const isLocal = (id?: string) => !!id && id.startsWith('local-')

/** Save a change for later and show it straight away. Returns the record as it now stands. */
export async function queue(op: { op: 'create'; c: string; data: Record<string, any> } | Exclude<Op, { op: 'create' }>): Promise<Rec | undefined> {
  await load()
  const full: Op = op.op === 'create' ? { op: 'create', c: op.c, id: uid(), data: op.data } : op
  const box = outbox!
  if (full.op === 'update' && isLocal(full.id)) {
    // Not on the server yet: fold the edit into the pending create.
    const create = box.find((o) => o.op === 'create' && o.id === full.id) as Extract<Op, { op: 'create' }> | undefined
    if (create) Object.assign(create.data, full.data)
    else box.push(full)
  } else if (full.op === 'remove' && isLocal(full.id)) {
    outbox = box.filter((o) => o.id !== full.id)
  } else {
    box.push(full)
  }
  applyToCache(full)
  set({ offline: true })
  await persist()
  return cache![full.c]?.find((r) => r.id === full.id)
}

/** Point everything that used a temporary id at the server's real id. */
function swapId(from: string, to: string) {
  const fix = (v: any): any => (v === from ? to : Array.isArray(v) ? v.map(fix) : v)
  for (const o of outbox!) {
    if (o.id === from) o.id = to
    if ('data' in o) for (const k of Object.keys(o.data)) o.data[k] = fix(o.data[k])
  }
  for (const rows of Object.values(cache!)) {
    for (const r of rows) for (const k of Object.keys(r)) r[k] = fix(r[k])
  }
}

type Send = (path: string, init?: RequestInit) => Promise<any>
let running: Promise<void> | null = null

/** Send waiting changes to the server, oldest first. Stops at the first sign of no connection. */
export function sync(send: Send): Promise<void> {
  if (running) return running
  running = (async () => {
    await load()
    if (!outbox!.length) { set({ offline: false }); return }
    set({ syncing: true, error: null })
    try {
      while (outbox!.length) {
        const op = outbox![0]
        try {
          if (op.op === 'create') {
            const rec = await send(`/${op.c}`, { method: 'POST', body: JSON.stringify(op.data) })
            outbox!.shift()
            if (rec?.id) swapId(op.id, rec.id)
          } else if (op.op === 'update') {
            await send(`/${op.c}/${op.id}`, { method: 'PUT', body: JSON.stringify(op.data) })
            outbox!.shift()
          } else {
            await send(`/${op.c}/${op.id}`, { method: 'DELETE' })
            outbox!.shift()
          }
        } catch (e: any) {
          if (isOffline(e)) { set({ offline: true }); return }
          if (e?.status === 401 || (e?.status ?? 500) >= 500) { set({ error: e.message }); return }
          // The server turned this one change down (deleted elsewhere, unknown collection): drop it, keep going.
          outbox!.shift()
          set({ error: e?.message ?? 'A change could not be saved' })
        }
        await persist()
      }
      set({ offline: false })
    } finally {
      await persist()
      running = null
      set({ syncing: false })
    }
  })()
  return running
}
