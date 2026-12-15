import { test } from 'node:test'
import assert from 'node:assert/strict'
import { offspring, pedigree, related } from './family.ts'
import { stageOf, canBreed, daysFrom } from './breeding.ts'
import { dailyTotals, litres, milkable, recordFor, weekTrend } from './milk.ts'
import { decodeListing, encodeListing, listingUrl } from './listing.ts'
import { gains, recentGainGrams } from './weight.ts'

const herd = [
  { id: 'gs', name: 'Grand sire' }, { id: 'gd', name: 'Grand dam' },
  { id: 'raja', name: 'Raja', sireId: 'gs', damId: 'gd' },
  { id: 'lakshmi', name: 'Lakshmi' },
  { id: 'kid1', name: 'Kid 1', sireId: 'raja', damId: 'lakshmi', birthDate: '2026-11-02' },
  { id: 'kid0', name: 'Kid 0', damId: 'lakshmi', birthDate: '2025-10-01' },
  { id: 'other', name: 'Other', sireId: 'gs' },
]

test('pedigree: three generations, missing parents are null', () => {
  const p = pedigree(herd, 'kid1')
  assert.deepEqual(p.map((row) => row.map((a) => a?.id ?? null)), [
    ['kid1'], ['raja', 'lakshmi'], ['gs', 'gd', null, null],
  ])
  assert.deepEqual(pedigree(herd, 'missing')[1], [null, null])
})

test('offspring, oldest first, and close-kin check', () => {
  assert.deepEqual(offspring(herd, 'lakshmi').map((a) => a.id), ['kid0', 'kid1'])
  assert.equal(related(herd, 'kid1', 'raja'), true) // parent
  assert.equal(related(herd, 'raja', 'other'), true) // half siblings
  assert.equal(related(herd, 'kid1', 'other'), true) // shares grand sire
  assert.equal(related(herd, 'raja', 'lakshmi'), false)
})

test('breeding stage from mating date', () => {
  assert.equal(canBreed('goat'), true)
  assert.equal(canBreed('chicken'), false)
  assert.equal(daysFrom('2026-12-01', '2026-12-04'), 3)
  assert.deepEqual(stageOf({ matingDate: '2026-07-10' }, 'goat', '2026-12-01'), { key: 'soon', days: 6, due: '2026-12-07' })
  assert.equal(stageOf({ matingDate: '2026-02-10' }, 'cow', '2026-12-01').key, 'late') // 283 days -> 2026-11-20
  assert.equal(stageOf({ matingDate: '2026-11-01' }, 'goat', '2026-12-01').key, 'waiting')
  assert.equal(stageOf({ matingDate: '2026-11-01', outcome: 'born' }, 'goat', '2026-12-01').key, 'born')
})

test('milk: litres a day, trend and who can be milked', () => {
  const milk = [
    { animalId: 'g', date: '2026-12-01', morningL: 4, eveningL: 3.5 },
    { animalId: 'g', date: '2026-11-30', morningL: 4, eveningL: 3 },
    { animalId: 'x', date: '2026-12-01', morningL: 1, eveningL: '0.5' },
    { animalId: 'g', date: '2026-11-22', morningL: 3, eveningL: 3 },
  ]
  assert.equal(litres(milk[2]), 1.5)
  assert.deepEqual(dailyTotals(milk, '2026-12-01', 3), [
    { date: '2026-11-29', litres: 0 }, { date: '2026-11-30', litres: 7 }, { date: '2026-12-01', litres: 9 },
  ])
  assert.deepEqual(dailyTotals(milk, '2026-12-01', 2, 'g').map((d) => d.litres), [7, 7.5])
  assert.deepEqual(weekTrend(milk, '2026-12-01', 'g'), { last: 7.3, prev: 6, change: 22 })
  assert.equal(recordFor(milk, 'g', '2026-11-30')?.eveningL, 3)
  assert.equal(milkable({ species: 'cow', sex: 'female', status: 'healthy' }), true)
  assert.equal(milkable({ species: 'cow', sex: 'male' }), false)
  assert.equal(milkable({ species: 'goat', sex: 'female', count: 9 }), false)
  assert.equal(milkable({ species: 'goat', sex: 'female', status: 'sold' }), false)
  assert.equal(milkable({ species: 'goat', sex: 'female', birthDate: '2026-06-01' }, '2026-12-01'), false) // a kid
  assert.equal(milkable({ species: 'goat', sex: 'female', birthDate: '2025-06-01' }, '2026-12-01'), true)
})

test('weight gain per interval', () => {
  const pts = [{ date: '2026-10-01', kg: 20 }, { date: '2026-10-31', kg: 23 }, { date: '2026-11-10', kg: 24 }]
  assert.deepEqual(gains(pts).map((g) => g.gPerDay), [100, 100])
  assert.equal(gains(pts)[0].kg, 3)
  assert.equal(recentGainGrams(pts), 100)
  assert.equal(recentGainGrams(pts.slice(0, 1)), null)
})

test('a listing survives the round trip through a link, Tamil included', () => {
  const l = { v: 1 as const, name: 'லட்சுமி', species: 'goat', price: 18000, weights: [['2026-11-01', 30]] as [string, number][], seller: '', at: '2026-12-01' }
  const url = listingUrl(l, 'https://farm.example/')
  assert.ok(url.startsWith('https://farm.example/listing#'))
  const back = decodeListing(url.split('#')[1])
  assert.equal(back?.name, 'லட்சுமி')
  assert.equal(back?.price, 18000)
  assert.equal('seller' in (back ?? {}), false)
  assert.equal(decodeListing('#not-json'), null)
  assert.equal(decodeListing(encodeListing({ ...l, v: 2 as any })), null)
})
