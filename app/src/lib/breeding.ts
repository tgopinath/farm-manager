/**
 * Breeding and births. Gestation lengths and the due-date rule live in summary.js,
 * so the Overview reminder and these screens always agree on a date.
 */
import { birthDue, GESTATION_DAYS } from './summary.js'

export { birthDue, GESTATION_DAYS }

export const canBreed = (species?: string) => !!species && species in GESTATION_DAYS

const DAY = 86400000

/** Whole days from `today` to `date`; negative once it has passed. */
export function daysFrom(today: string, date: string) {
  return Math.round((Date.parse(date.slice(0, 10)) - Date.parse(today.slice(0, 10))) / DAY)
}

export type Stage = { key: 'waiting' | 'soon' | 'late' | 'born' | 'failed'; days: number | null; due: string | null }

/** Where a breeding record stands today. */
export function stageOf(rec: Record<string, any>, species: string | undefined, today: string): Stage {
  const due = birthDue(rec, species)
  if (rec.outcome === 'born') return { key: 'born', days: null, due }
  if (rec.outcome === 'failed') return { key: 'failed', days: null, due }
  if (!due) return { key: 'waiting', days: null, due }
  const days = daysFrom(today, due)
  return { key: days < 0 ? 'late' : days <= 7 ? 'soon' : 'waiting', days, due }
}
