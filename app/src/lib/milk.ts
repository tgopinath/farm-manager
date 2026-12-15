/**
 * Milk yield. One record per animal per day, with morning and evening litres.
 */
export type MilkRec = { id?: string; animalId: string; date: string; morningL?: number | string; eveningL?: number | string }

const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0)
const DAY = 86400000
const shift = (iso: string, n: number) => new Date(Date.parse(iso.slice(0, 10)) + n * DAY).toISOString().slice(0, 10)

export const litres = (r: MilkRec) => Math.round((num(r.morningL) + num(r.eveningL)) * 10) / 10

/** Litres per day for the `days` days ending today, oldest first. Days with no record count as 0. */
export function dailyTotals(milk: MilkRec[], today: string, days: number, animalId?: string) {
  const out: { date: string; litres: number }[] = []
  const sum = new Map<string, number>()
  for (const r of milk) {
    if (animalId && r.animalId !== animalId) continue
    const d = String(r.date).slice(0, 10)
    sum.set(d, (sum.get(d) ?? 0) + litres(r))
  }
  for (let i = days - 1; i >= 0; i--) {
    const date = shift(today, -i)
    out.push({ date, litres: Math.round((sum.get(date) ?? 0) * 10) / 10 })
  }
  return out
}

/** Average litres a day over the last 7 days against the 7 before, from days that have a record. */
export function weekTrend(milk: MilkRec[], today: string, animalId?: string) {
  const days = dailyTotals(milk, today, 14, animalId)
  const avg = (xs: { litres: number }[]) => {
    const recorded = xs.filter((x) => x.litres > 0)
    return recorded.length ? Math.round((recorded.reduce((s, x) => s + x.litres, 0) / recorded.length) * 10) / 10 : null
  }
  const last = avg(days.slice(7))
  const prev = avg(days.slice(0, 7))
  const change = last != null && prev ? Math.round(((last - prev) / prev) * 100) : null
  return { last, prev, change }
}

/** The record for one animal on one day, if there is one. */
export const recordFor = (milk: MilkRec[], animalId: string, date: string) =>
  milk.find((r) => r.animalId === animalId && String(r.date).slice(0, 10) === date)

/** Animals that can be milked: female goats and cows, single animals, still on the farm, not young stock. */
export const milkable = (a: Record<string, any>, today = new Date().toISOString()) =>
  (a.species === 'cow' || a.species === 'goat') && a.sex === 'female' && Math.max(1, num(a.count)) === 1 &&
  a.status !== 'sold' && a.status !== 'dead' &&
  !(a.birthDate && Date.parse(today.slice(0, 10)) - Date.parse(String(a.birthDate).slice(0, 10)) < (a.species === 'cow' ? 600 : 300) * DAY)
