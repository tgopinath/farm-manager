import { test } from 'node:test'
import assert from 'node:assert/strict'
import { canTape, dailyGainGrams, plausible, tapeWeightKg, weightHistory } from './weight.ts'

test('Schaeffer formula, metric: girth² × length / 10840', () => {
  // A typical adult goat: 70 cm girth, 65 cm length -> about 29.4 kg.
  assert.equal(tapeWeightKg({ girthCm: 70, lengthCm: 65 }), 29.4)
  // A medium cow: 170 cm girth, 140 cm length -> about 373 kg.
  assert.equal(tapeWeightKg({ girthCm: 170, lengthCm: 140 }), 373.2)
  assert.equal(tapeWeightKg({ girthCm: 0, lengthCm: 65 }), null)
  assert.equal(tapeWeightKg({ girthCm: NaN, lengthCm: 65 }), null)
})

test('flags readings outside what a species can weigh', () => {
  assert.equal(plausible(29.4, 'goat'), true)
  assert.equal(plausible(373, 'goat'), false)
  assert.equal(plausible(373, 'cow'), true)
  assert.equal(canTape('chicken'), false)
})

test('weight history and daily gain', () => {
  const log = [
    { animalId: 'a1', kind: 'weight', date: '2026-11-01', weightKg: 25 },
    { animalId: 'a1', kind: 'check', date: '2026-11-05', summary: 'ok' },
    { animalId: 'a2', kind: 'weight', date: '2026-11-02', weightKg: 99 },
    { animalId: 'a1', kind: 'weight', date: '2026-12-01', weightKg: 28 },
  ]
  const h = weightHistory(log, 'a1')
  assert.deepEqual(h, [{ date: '2026-11-01', kg: 25 }, { date: '2026-12-01', kg: 28 }])
  assert.equal(dailyGainGrams(h), 100)
  assert.equal(dailyGainGrams(h.slice(0, 1)), null)
})
