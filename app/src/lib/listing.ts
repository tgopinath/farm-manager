/**
 * A "for sale" listing that lives entirely in its link: the details are written into
 * the URL's #fragment, so anyone can open it without an account or a marketplace
 * server, and the fragment never reaches a web server's logs.
 */
export type Listing = {
  v: 1
  name: string
  species?: string
  breed?: string
  sex?: string
  birthDate?: string
  weightKg?: number
  weights?: [string, number][] // [date, kg]
  vaccines?: [string, string][] // [vaccine, given date]
  lastCheck?: string
  price?: number
  seller?: string
  phone?: string
  place?: string
  lang?: string
  at: string // date listed
}

export function encodeListing(l: Listing) {
  // Drop empty fields to keep the link short.
  const clean = Object.fromEntries(Object.entries(l).filter(([, v]) => v !== '' && v != null && !(Array.isArray(v) && !v.length)))
  return encodeURIComponent(JSON.stringify(clean))
}

export function decodeListing(hash: string): Listing | null {
  try {
    const l = JSON.parse(decodeURIComponent(hash.replace(/^#/, '')))
    return l && l.v === 1 && typeof l.name === 'string' ? (l as Listing) : null
  } catch {
    return null
  }
}

/** Where shared links point. The web app serves /listing; phones link to the public web app. */
export function listingUrl(l: Listing, origin: string) {
  return `${origin.replace(/\/+$/, '')}/listing#${encodeListing(l)}`
}
