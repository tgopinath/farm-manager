// The app's marketplace client (app/src/lib/market.ts, plain REST) against the Auth and Firestore emulators.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createMarket, cleanListing, toFields, fromFields, waLink } from '../../app/src/lib/market.ts'

const cfg = { apiKey: 'demo-key', projectId: 'demo-farm-manager', authBase: 'http://127.0.0.1:9198/identitytoolkit.googleapis.com', tokenBase: 'http://127.0.0.1:9198/securetoken.googleapis.com', firestoreBase: 'http://127.0.0.1:8191' }
const seller = createMarket(cfg), buyer = createMarket(cfg)

test('field encoding round-trips and drops empties', () => {
  assert.deepEqual(fromFields(toFields({ a: 'x', n: 5, d: 2.5, e: '', u: undefined })), { a: 'x', n: 5, d: 2.5 })
  const c = cleanListing({ title: '  Lakshmi ', species: 'goat', seller: 'Ravi', phone: 'Ph: 98765-43210', price: '12000', weightKg: -3 })
  assert.equal(c.title, 'Lakshmi'); assert.equal(c.phone, '98765-43210'); assert.equal(c.price, 12000); assert.equal(c.weightKg, undefined)
  assert.equal(waLink('98765 43210', 'hi'), 'https://wa.me/919876543210?text=hi')
})

test('a seller posts; a buyer on another device browses and filters; sold listings leave the list', async () => {
  const id = await seller.post({ title: 'Lakshmi', species: 'goat', breed: 'Tellicherry', price: 12000, district: 'Salem', seller: 'Ravi', phone: '9876543210', vaccines: 'PPR 2026-10-01' })
  await seller.post({ title: 'Gauri', species: 'cow', price: 45000, seller: 'Ravi', phone: '9876543210' })
  const all = await buyer.browse()
  assert.equal(all.length, 2)
  const goat = (await buyer.browse('goat'))
  assert.equal(goat.length, 1); assert.equal(goat[0].id, id); assert.equal(goat[0].price, 12000); assert.equal(goat[0].breed, 'Tellicherry')
  assert.ok(goat[0].createdAt, 'server time set')
  assert.equal(goat[0].uid, await seller.uid())
  await assert.rejects(buyer.setStatus(id, 'sold'))
  await seller.setStatus(id, 'sold')
  assert.equal((await buyer.browse('goat')).length, 0)
  const mine = await seller.mine()
  assert.equal(mine.length, 2); assert.ok(mine.some((l) => l.status === 'sold'))
  await buyer.report(mine.find((l) => l.status === 'active').id, 'Looks fake')
  await assert.rejects(buyer.remove(id))
  await seller.remove(id)
  assert.equal((await seller.mine()).length, 1)
})

test('posting needs a name, seller and phone', async () => {
  await assert.rejects(seller.post({ title: 'X', species: 'goat', seller: 'Ravi', phone: '12' }), /phone/)
})
