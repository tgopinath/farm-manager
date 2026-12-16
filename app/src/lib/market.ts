/**
 * Buy and sell marketplace: animals that farmers list for sale, which anyone can browse and
 * contact by phone or WhatsApp. Listings live in Firestore on the shared gopinath-apps project,
 * in the fm_ collections guarded by firebase/fm.rules. This file talks to Firestore's REST API
 * with plain fetch (no SDK), signing in anonymously, so it runs the same on phones, the web and
 * in Node tests against the emulators.
 *
 * Switched on by EXPO_PUBLIC_FIREBASE_CONFIG (the public web config JSON) at build time.
 */
export type MarketListing = {
  id: string
  uid: string
  title: string
  species: string
  breed?: string
  sex?: string
  ageMonths?: number
  weightKg?: number
  price?: number
  district?: string
  place?: string
  seller: string
  phone: string
  note?: string
  vaccines?: string
  status: 'active' | 'sold' | 'hidden'
  createdAt?: string
}
export type NewListing = Omit<MarketListing, 'id' | 'uid' | 'status' | 'createdAt'>
export type MarketConfig = { apiKey: string; projectId: string; authBase?: string; tokenBase?: string; firestoreBase?: string }
export type KV = { get(k: string): Promise<string | null>; set(k: string, v: string): Promise<void> }

const memory = (): KV => { const m = new Map<string, string>(); return { get: async (k) => m.get(k) ?? null, set: async (k, v) => { m.set(k, v) } } }

export function configFromEnv(raw = process.env.EXPO_PUBLIC_FIREBASE_CONFIG): MarketConfig | null {
  if (!raw) return null
  try {
    const c = JSON.parse(raw)
    return c.apiKey && c.projectId ? { apiKey: c.apiKey, projectId: c.projectId } : null
  } catch {
    return null
  }
}

// ---- Firestore REST value encoding
type FV = { stringValue?: string; integerValue?: string; doubleValue?: number; booleanValue?: boolean; timestampValue?: string; nullValue?: null }
export function toFields(o: Record<string, unknown>) {
  const f: Record<string, FV> = {}
  for (const [k, v] of Object.entries(o)) {
    if (v === undefined || v === '' || (typeof v === 'number' && !Number.isFinite(v))) continue
    if (typeof v === 'string') f[k] = { stringValue: v }
    else if (typeof v === 'number') f[k] = Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }
    else if (typeof v === 'boolean') f[k] = { booleanValue: v }
  }
  return f
}
export function fromFields(f: Record<string, FV> = {}) {
  const o: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(f)) {
    o[k] = v.stringValue ?? (v.integerValue != null ? Number(v.integerValue) : v.doubleValue ?? v.booleanValue ?? v.timestampValue ?? null)
  }
  return o
}

/** Keeps only the fields the rules allow, trimmed to their limits. */
export function cleanListing(l: NewListing): NewListing {
  const s = (v: unknown, n: number) => (typeof v === 'string' ? v.trim().slice(0, n) : undefined)
  const n = (v: unknown, max: number) => { const x = Math.round(Number(v)); return Number.isFinite(x) && x > 0 && x <= max ? x : undefined }
  return {
    title: s(l.title, 60) || '', species: s(l.species, 20) || 'other', breed: s(l.breed, 40), sex: s(l.sex, 10),
    ageMonths: n(l.ageMonths, 360), weightKg: n(l.weightKg, 2000), price: n(l.price, 10_000_000),
    district: s(l.district, 40), place: s(l.place, 60), seller: s(l.seller, 40) || '', phone: String(l.phone ?? '').replace(/[^0-9+ -]/g, '').trim().slice(0, 16),
    note: s(l.note, 400), vaccines: s(l.vaccines, 300),
  }
}

export function createMarket(cfg: MarketConfig, kv: KV = memory()) {
  const authBase = cfg.authBase ?? 'https://identitytoolkit.googleapis.com'
  const tokenBase = cfg.tokenBase ?? 'https://securetoken.googleapis.com'
  const fsBase = cfg.firestoreBase ?? 'https://firestore.googleapis.com'
  const root = `projects/${cfg.projectId}/databases/(default)/documents`
  let session: { idToken: string; refreshToken: string; uid: string; exp: number } | null = null

  async function json(r: Response) {
    const j = await r.json().catch(() => ({}))
    if (!r.ok) throw Object.assign(new Error(j?.error?.message || `Marketplace error ${r.status}`), { status: r.status })
    return j
  }
  /** Anonymous sign-in, kept on the device so the same person can manage their listings later. */
  async function auth() {
    if (session && session.exp > Date.now() + 60e3) return session
    const saved = session ?? JSON.parse((await kv.get('fm.session')) || 'null')
    let j
    if (saved?.refreshToken) {
      j = await fetch(`${tokenBase}/v1/token?key=${cfg.apiKey}`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `grant_type=refresh_token&refresh_token=${encodeURIComponent(saved.refreshToken)}` })
        .then(json).then((x) => ({ idToken: x.id_token, refreshToken: x.refresh_token, localId: x.user_id, expiresIn: x.expires_in })).catch(() => null)
    }
    j ??= await fetch(`${authBase}/v1/accounts:signUp?key=${cfg.apiKey}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ returnSecureToken: true }) }).then(json)
    session = { idToken: j.idToken, refreshToken: j.refreshToken, uid: j.localId, exp: Date.now() + Number(j.expiresIn || 3600) * 1000 }
    await kv.set('fm.session', JSON.stringify(session))
    return session
  }
  const headers = async (signed: boolean): Promise<Record<string, string>> => ({ 'content-type': 'application/json', ...(signed ? { authorization: `Bearer ${(await auth()).idToken}` } : {}) })
  const toListing = (d: { name: string; fields: Record<string, FV> }) => ({ id: d.name.split('/').pop()!, ...fromFields(d.fields) }) as MarketListing
  async function query(where: [string, string][], signed: boolean) {
    const filters = where.map(([field, value]) => ({ fieldFilter: { field: { fieldPath: field }, op: 'EQUAL', value: { stringValue: value } } }))
    const body = { structuredQuery: { from: [{ collectionId: 'fm_listings' }], where: filters.length > 1 ? { compositeFilter: { op: 'AND', filters } } : filters[0], limit: 200 } }
    const rows = await fetch(`${fsBase}/v1/${root}:runQuery`, { method: 'POST', headers: await headers(signed), body: JSON.stringify(body) }).then(json)
    return (rows as { document?: { name: string; fields: Record<string, FV> } }[]).filter((r) => r.document).map((r) => toListing(r.document!))
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
  }

  return {
    uid: async () => (await auth()).uid,
    /** Everything for sale now, newest first; no sign-in needed to look. */
    browse: (species?: string) => query([['status', 'active'], ...(species ? [['species', species] as [string, string]] : [])], false),
    /** This device's own listings, whatever their status. */
    mine: async () => query([['uid', (await auth()).uid]], true),
    async post(l: NewListing) {
      const s = await auth(), data = cleanListing(l)
      if (!data.title || !data.seller || data.phone.replace(/\D/g, '').length < 8) throw new Error('A name, the seller and a phone number are needed')
      const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
      const name = `${root}/fm_listings/${id}`
      await fetch(`${fsBase}/v1/${root.replace(/\/documents$/, '')}/documents:commit`, {
        method: 'POST', headers: await headers(true),
        body: JSON.stringify({ writes: [{ update: { name, fields: toFields({ ...data, uid: s.uid, status: 'active' }) }, currentDocument: { exists: false },
          updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }] }] }),
      }).then(json)
      return id
    },
    async setStatus(id: string, status: 'active' | 'sold') {
      await fetch(`${fsBase}/v1/${root}/fm_listings/${id}?updateMask.fieldPaths=status`, { method: 'PATCH', headers: await headers(true), body: JSON.stringify({ fields: { status: { stringValue: status } } }) }).then(json)
    },
    async remove(id: string) {
      await fetch(`${fsBase}/v1/${root}/fm_listings/${id}`, { method: 'DELETE', headers: await headers(true) }).then(json)
    },
    async report(id: string, reason: string) {
      const s = await auth()
      await fetch(`${fsBase}/v1/${root.replace(/\/documents$/, '')}/documents:commit`, {
        method: 'POST', headers: await headers(true),
        body: JSON.stringify({ writes: [{ update: { name: `${root}/fm_reports/${id}_${s.uid}`, fields: toFields({ uid: s.uid, listing: id, reason: reason.slice(0, 300) }) },
          updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }] }] }),
      }).then(json)
    },
  }
}
export type Market = ReturnType<typeof createMarket>

/** Phone number as a WhatsApp link (Indian numbers without a country code get +91). */
export const waLink = (phone: string, text = '') => `https://wa.me/${phone.replace(/[^0-9]/g, '').replace(/^(?=\d{10}$)/, '91')}${text ? `?text=${encodeURIComponent(text)}` : ''}`
