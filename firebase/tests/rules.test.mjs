// Firestore rules for the marketplace (fm_ block), on the emulator: npm test (in firebase/)
import test, { before, after, beforeEach } from 'node:test'
import { readFileSync } from 'node:fs'
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing'
import { doc, getDoc, setDoc, updateDoc, deleteDoc, collection, query, where, getDocs, serverTimestamp, Timestamp } from 'firebase/firestore'

let env
before(async () => { env = await initializeTestEnvironment({ projectId: 'demo-farm-manager', firestore: { rules: readFileSync(new URL('.full.rules', import.meta.url), 'utf8'), host: '127.0.0.1', port: 8191 } }) })
after(() => env?.cleanup())
beforeEach(async () => {
  await env.clearFirestore()
  await env.withSecurityRulesDisabled(async (c) => {
    const db = c.firestore()
    await setDoc(doc(db, 'fm_mods/mod1'), { since: 1 })
    await setDoc(doc(db, 'fm_listings/act'), { uid: 's1', title: 'Lakshmi', species: 'goat', seller: 'Ravi', phone: '9876543210', status: 'active', createdAt: Timestamp.now() })
    await setDoc(doc(db, 'fm_listings/sold'), { uid: 's1', title: 'Raja', species: 'goat', seller: 'Ravi', phone: '9876543210', status: 'sold', createdAt: Timestamp.now() })
  })
})
const as = (uid) => (uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).firestore()
const L = (uid, extra = {}) => ({ uid, title: 'Gauri', species: 'cow', seller: 'Mala', phone: '+91 98765 43210', price: 45000, status: 'active', createdAt: serverTimestamp(), ...extra })

test('anyone browses active listings; sold ones only by the seller or a moderator', async () => {
  await assertSucceeds(getDocs(query(collection(as(null), 'fm_listings'), where('status', '==', 'active'))))
  await assertSucceeds(getDocs(query(collection(as(null), 'fm_listings'), where('status', '==', 'active'), where('species', '==', 'goat'))))
  await assertFails(getDoc(doc(as(null), 'fm_listings/sold')))
  await assertSucceeds(getDoc(doc(as('s1'), 'fm_listings/sold')))
  await assertSucceeds(getDocs(query(collection(as('s1'), 'fm_listings'), where('uid', '==', 's1'))))
  await assertSucceeds(getDoc(doc(as('mod1'), 'fm_listings/sold')))
})

test('a signed-in farmer lists as themself, active, with a real phone and sane fields', async () => {
  await assertSucceeds(setDoc(doc(as('s2'), 'fm_listings/n1'), L('s2')))
  await assertFails(setDoc(doc(as(null), 'fm_listings/n2'), L('s2')))
  await assertFails(setDoc(doc(as('s2'), 'fm_listings/n3'), L('s3')))
  await assertFails(setDoc(doc(as('s2'), 'fm_listings/n4'), L('s2', { status: 'sold' })))
  await assertFails(setDoc(doc(as('s2'), 'fm_listings/n5'), L('s2', { phone: 'call me' })))
  await assertFails(setDoc(doc(as('s2'), 'fm_listings/n6'), L('s2', { price: -5 })))
  await assertFails(setDoc(doc(as('s2'), 'fm_listings/n7'), L('s2', { verified: true })))
  await assertFails(setDoc(doc(as('s2'), 'fm_listings/n8'), L('s2', { title: '' })))
})

test('only the seller marks sold or removes; a moderator can hide; the seller cannot unhide', async () => {
  await assertFails(updateDoc(doc(as('s9'), 'fm_listings/act'), { status: 'sold' }))
  await assertFails(updateDoc(doc(as('s1'), 'fm_listings/act'), { title: 'Other' }))
  await assertSucceeds(updateDoc(doc(as('s1'), 'fm_listings/act'), { status: 'sold' }))
  await assertSucceeds(updateDoc(doc(as('s1'), 'fm_listings/act'), { status: 'active', price: 9000 }))
  await assertSucceeds(updateDoc(doc(as('mod1'), 'fm_listings/act'), { status: 'hidden' }))
  await assertFails(updateDoc(doc(as('s1'), 'fm_listings/act'), { status: 'active' }))
  await assertFails(deleteDoc(doc(as('s9'), 'fm_listings/sold')))
  await assertSucceeds(deleteDoc(doc(as('s1'), 'fm_listings/sold')))
})

test('reports are write-only except for moderators; the moderator list is locked', async () => {
  const r = { uid: 'b1', listing: 'act', reason: 'Fake', createdAt: serverTimestamp() }
  await assertSucceeds(setDoc(doc(as('b1'), 'fm_reports/act_b1'), r))
  await assertFails(setDoc(doc(as('b1'), 'fm_reports/x'), { ...r, uid: 'b2' }))
  await assertFails(getDoc(doc(as('b1'), 'fm_reports/act_b1')))
  await assertSucceeds(getDoc(doc(as('mod1'), 'fm_reports/act_b1')))
  await assertFails(setDoc(doc(as('b1'), 'fm_mods/b1'), { since: 1 }))
})
