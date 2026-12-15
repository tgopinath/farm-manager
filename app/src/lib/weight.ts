/**
 * Live weight from a tape measure, for farms without a weighing scale.
 *
 * Schaeffer's formula, in its metric form: weight (kg) = heart girth² × body length / 10,840
 * (both in cm). It is the standard field method for cattle and is widely used for goats and
 * sheep too. Expect roughly ±10% against a scale; the trend matters more than any one reading.
 */
export type TapeInput = { girthCm: number; lengthCm: number; species?: string }

const RANGE: Record<string, [number, number]> = {
  goat: [3, 160],
  cow: [20, 1200],
}

export const canTape = (species?: string) => species === 'goat' || species === 'cow'

export function tapeWeightKg({ girthCm, lengthCm }: TapeInput): number | null {
  if (!(girthCm > 0) || !(lengthCm > 0)) return null
  return Math.round(((girthCm * girthCm * lengthCm) / 10840) * 10) / 10
}

/** False when the result is outside what that species can weigh, which usually means a slip of the tape. */
export function plausible(kg: number, species?: string) {
  const [lo, hi] = RANGE[species ?? ''] ?? [1, 1500]
  return kg >= lo && kg <= hi
}

/** Weight entries recorded in the health log, oldest first. */
export type WeightPoint = { date: string; kg: number }

export function weightHistory(health: Record<string, any>[], animalId: string): WeightPoint[] {
  return health
    .filter((h) => h.animalId === animalId && h.kind === 'weight' && Number(h.weightKg) > 0 && h.date)
    .map((h) => ({ date: String(h.date), kg: Number(h.weightKg) }))
    .sort((a, b) => a.date.localeCompare(b.date))
}

/** Average gain per day between the first and last reading, in grams. */
export function dailyGainGrams(points: WeightPoint[]): number | null {
  if (points.length < 2) return null
  const a = points[0]
  const b = points[points.length - 1]
  const days = (Date.parse(b.date) - Date.parse(a.date)) / 86400000
  if (!(days > 0)) return null
  return Math.round(((b.kg - a.kg) * 1000) / days)
}

/** Gain between each pair of readings, in grams a day. */
export function gains(points: WeightPoint[]) {
  const out: { from: string; to: string; kg: number; days: number; gPerDay: number | null }[] = []
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]
    const b = points[i]
    const days = Math.round((Date.parse(b.date) - Date.parse(a.date)) / 86400000)
    out.push({ from: a.date, to: b.date, kg: Math.round((b.kg - a.kg) * 10) / 10, days, gPerDay: days > 0 ? Math.round(((b.kg - a.kg) * 1000) / days) : null })
  }
  return out
}

/** Gain over the most recent interval, in grams a day. */
export function recentGainGrams(points: WeightPoint[]) {
  const g = gains(points).filter((x) => x.gPerDay != null)
  return g.length ? g[g.length - 1].gPerDay : null
}
