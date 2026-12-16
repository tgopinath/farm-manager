import { useEffect, useMemo, useState } from 'react'
import { Linking, Platform, Share, View } from 'react-native'
import { Stack, useLocalSearchParams } from 'expo-router'
import AsyncStorage from '@react-native-async-storage/async-storage'
import Constants from 'expo-constants'
import qrcode from 'qrcode-generator'
import { Badge, Button, Card, Chip, Empty, Input, Row, Screen, SpeciesIcon, T, useToast } from '../components/ui'
import { router } from 'expo-router'
import { api } from '../lib/api'
import { market, marketOn } from '../lib/marketApp'
import { useCollection } from '../lib/hooks'
import { getLang, LANGS, tr, type Lang } from '../lib/i18n'
import { listingUrl, type Listing } from '../lib/listing'
import { speciesOf, today, useTheme } from '../lib/theme'
import { dailyGainGrams, weightHistory } from '../lib/weight'

const SELLER_KEY = 'farm.seller'

/** Where a listing link opens: this web app itself, or the public web app from a phone. */
function siteOrigin() {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    const base = (Constants.expoConfig?.experiments as { baseUrl?: string } | undefined)?.baseUrl ?? ''
    return window.location.origin + base
  }
  return process.env.EXPO_PUBLIC_SITE_URL || 'https://farm-manager-lemon.vercel.app'
}

/** Shared cards are read later, so dates are written out in full, never "Today". */
const fullDate = (iso?: string) => {
  if (!iso) return ''
  const d = new Date(`${String(iso).slice(0, 10)}T00:00:00`)
  return Number.isNaN(d.getTime()) ? String(iso) : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

function ageText(birth: string | undefined, lang: Lang) {
  if (!birth) return null
  const months = Math.floor((Date.now() - Date.parse(birth)) / (30.44 * 86400000))
  if (!Number.isFinite(months) || months < 0) return null
  return months < 24 ? tr('{n} months', { n: months }, lang) : tr('{n} years', { n: Math.floor(months / 12) }, lang)
}

/** A QR code drawn with plain views, so it works the same on phones and the web. */
function QR({ text, size = 168 }: { text: string; size?: number }) {
  const t = useTheme()
  const cells = useMemo(() => {
    // Tamil text needs UTF-8 bytes in the QR code; the library's default only covers Latin-1.
    qrcode.stringToBytes = qrcode.stringToBytesFuncs['UTF-8']
    const q = qrcode(0, 'L')
    q.addData(text, 'Byte')
    q.make()
    const n = q.getModuleCount()
    return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => q.isDark(r, c)))
  }, [text])
  const cell = size / cells.length
  return (
    <View accessibilityLabel={tr('Scan for the full record')} style={{ padding: 8, backgroundColor: '#fff', borderRadius: 8, borderWidth: 1, borderColor: t.border }}>
      {cells.map((row, r) => (
        <View key={r} style={{ flexDirection: 'row' }}>
          {row.map((dark, c) => <View key={c} style={{ width: cell, height: cell, backgroundColor: dark ? '#000' : '#fff' }} />)}
        </View>
      ))}
    </View>
  )
}

/**
 * A one-page record of an animal for buyers: weight history, vaccines and the last
 * health check, in Tamil or English, with a QR code holding the same details.
 */
export default function SaleCard() {
  const t = useTheme()
  const toast = useToast()
  const { animalId } = useLocalSearchParams<{ animalId: string }>()
  const animals = useCollection('animals')
  const health = useCollection('health')
  const vacc = useCollection('vaccinations')
  const [lang, setLang] = useState<Lang>(getLang())
  const [typedPrice, setPrice] = useState<string | null>(null)
  const [posting, setPosting] = useState(false)
  const [seller, setSeller] = useState('')
  const [phone, setPhone] = useState('')
  const [place, setPlace] = useState('')
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    AsyncStorage.getItem(SELLER_KEY).then((v) => {
      if (!v) return
      try { const s = JSON.parse(v); setSeller(s.name ?? ''); setPhone(s.phone ?? ''); setPlace(s.place ?? '') } catch {}
    }).catch(() => {}).finally(() => setLoaded(true))
  }, [])
  useEffect(() => {
    if (loaded) AsyncStorage.setItem(SELLER_KEY, JSON.stringify({ name: seller, phone, place })).catch(() => {})
  }, [seller, phone, place, loaded])

  const a = animals.data.find((x) => x.id === animalId)
  // Start from the price saved when the animal was marked for sale.
  const price = typedPrice ?? (a?.askingPrice ? String(a.askingPrice) : '')
  if (!a) return <Screen>{animals.loading ? null : <Empty icon="paw-outline" title={tr('No match')} />}</Screen>

  const L = (en: string, vars?: Record<string, string | number>) => tr(en, vars, lang)
  const sp = speciesOf(a.species)
  const name = a.name || a.tag || L('Unnamed')
  const weights = weightHistory(health.data, a.id)
  const gain = dailyGainGrams(weights)
  const given = vacc.data
    .filter((v) => (v.animalId === a.id || (!v.animalId && v.species === a.species)) && v.givenDate)
    .sort((x, y) => String(y.givenDate).localeCompare(String(x.givenDate)))
  const lastCheck = health.data
    .filter((h) => h.animalId === a.id && h.kind !== 'weight')
    .sort((x, y) => String(y.date).localeCompare(String(x.date)))[0]
  const sexLabel = a.sex === 'female' ? L('Female') : a.sex === 'male' ? L('Male') : a.sex === 'mixed' ? L('Mixed') : null

  const facts: [string, string | null][] = [
    [L('Species'), sp ? L(sp.one) : a.species], [L('Breed'), a.breed || null], [L('Sex'), sexLabel],
    [L('Age'), ageText(a.birthDate, lang)], [L('Weight'), a.weightKg ? `${a.weightKg} kg` : null], [L('Tag'), a.tag ? `#${a.tag}` : null],
  ]

  // The listing link carries the card's details itself, so buyers can open it without the app or an account.
  const listing: Listing = {
    v: 1, name, species: a.species, breed: a.breed, sex: a.sex, birthDate: a.birthDate, weightKg: Number(a.weightKg) || undefined,
    weights: weights.slice(-4).map((w) => [w.date, w.kg]), vaccines: given.slice(0, 6).map((v) => [v.vaccine, v.givenDate]),
    lastCheck: lastCheck?.date, price: Number(price) || undefined, seller, phone, place, lang, at: today(),
  }
  const link = listingUrl(listing, siteOrigin())

  // The same details as plain text, for WhatsApp and inside the QR code.
  const message = [
    `${L('For sale')}: ${name}${sp ? ` (${L(sp.one)})` : ''}`,
    ...facts.filter(([k, v]) => v && k !== L('Species')).map(([k, v]) => `${k}: ${v}`),
    weights.length ? `${L('Weight record')}: ${weights.slice(-4).map((w) => `${fullDate(w.date)} ${w.kg} kg`).join(', ')}${gain != null ? ` (${gain > 0 ? '+' : ''}${gain} g/day)` : ''}` : null,
    `${L('Vaccines given')}: ${given.length ? given.slice(0, 6).map((v) => `${v.vaccine} ${fullDate(v.givenDate)}`).join(', ') : L('None recorded')}`,
    lastCheck ? `${L('Last health check')}: ${fullDate(lastCheck.date)}` : null,
    price ? `${L('Asking price')}: ₹${Number(price).toLocaleString('en-IN')}` : null,
    seller || phone || place ? `${L('Seller')}: ${[seller, place, phone].filter(Boolean).join(', ')}` : null,
    `${L('See the full record')}: ${link}`,
  ].filter(Boolean).join('\n')

  // The QR code carries a shorter version: long text makes a dense code that cheap phone cameras can't read.
  const qrText = [
    `${name}${sp ? ` (${sp.one})` : ''}${a.breed ? `, ${a.breed}` : ''}${a.tag ? ` #${a.tag}` : ''}`,
    weights.length ? `Weight ${weights[weights.length - 1].kg} kg on ${fullDate(weights[weights.length - 1].date)}` : a.weightKg ? `Weight ${a.weightKg} kg` : null,
    given.length ? `Vaccines: ${given.slice(0, 3).map((v) => `${v.vaccine} ${fullDate(v.givenDate)}`).join(', ')}` : null,
    price ? `Price Rs ${price}` : null,
    phone ? `Call ${phone}` : null,
  ].filter(Boolean).join('\n')

  const forSale = !!a.forSale
  async function markForSale(on: boolean) {
    await api.update('animals', a!.id, on ? { forSale: true, askingPrice: Number(price) || '' } : { forSale: false })
    animals.refresh()
    toast(on ? tr('{name} is marked for sale', { name }) : tr('{name} is no longer for sale', { name }))
  }

  async function share() {
    try { await Share.share({ message }) } catch {}
  }
  async function postToMarket() {
    if (!market) return
    if (!seller || phone.replace(/\D/g, '').length < 8) { toast(tr('Add your name and phone number first')); return }
    setPosting(true)
    try {
      const months = a!.birthDate ? Math.floor((Date.now() - Date.parse(a!.birthDate)) / (30.44 * 86400000)) : undefined
      await market.post({
        title: name, species: a!.species || 'other', breed: a!.breed, sex: a!.sex, ageMonths: months, weightKg: Number(a!.weightKg) || undefined,
        price: Number(price) || undefined, place, seller, phone,
        vaccines: given.slice(0, 6).map((v) => `${v.vaccine} ${fullDate(v.givenDate)}`).join(', ') || undefined,
      })
      if (!forSale) await markForSale(true)
      toast(tr('{name} is now in the marketplace', { name }), { label: tr('See it'), onPress: () => router.push('/market') })
    } catch (e: any) { toast(e.message) } finally { setPosting(false) }
  }
  async function copyLink() {
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
      try { await navigator.clipboard.writeText(link); toast(tr('Link copied')); return } catch {}
    }
    try { await Share.share({ message: link }) } catch {}
  }
  function whatsapp() {
    const url = `https://wa.me/?text=${encodeURIComponent(message)}`
    if (Platform.OS === 'web' && typeof window !== 'undefined') window.open(url, '_blank')
    else Linking.openURL(url).catch(() => share())
  }

  return (
    <Screen max={680}>
      <Stack.Screen options={{ title: tr('Sale card') }} />
      <T muted size={13} style={{ marginBottom: 12 }}>{tr('Show this card at the shandy, or share it. Buyers trust a written record.')}</T>

      <Card style={{ marginBottom: 14, gap: 8 }}>
        <Row style={{ justifyContent: 'space-between' }} wrap={false}>
          <View style={{ flex: 1 }}>
            <T weight={600}>{forSale ? tr('Marked for sale') : tr('Not marked for sale')}</T>
            <T muted size={12.5}>{tr('Animals for sale are listed under For sale on the Animals page.')}</T>
          </View>
          {forSale ? <Badge label={tr('For sale')} tone="info" /> : null}
        </Row>
        <View style={{ alignItems: 'flex-start' }}>
          {forSale
            ? <Button small kind="secondary" icon="close" title={tr('Take off sale')} onPress={() => markForSale(false)} />
            : <Button small icon="pricetag-outline" title={tr('Mark for sale')} onPress={() => markForSale(true)} />}
        </View>
      </Card>

      <T size={13.5} weight={500} style={{ marginBottom: 6 }}>{tr('Card language')}</T>
      <Row gap={6} style={{ marginBottom: 12 }}>
        {LANGS.map((x) => <Chip key={x.key} label={x.label} active={lang === x.key} onPress={() => setLang(x.key)} />)}
      </Row>
      <Input label={`${tr('Asking price')} (₹)`} value={price} onChangeText={(v) => setPrice(v.replace(/[^0-9]/g, ''))} keyboardType="number-pad" placeholder="18000" />
      <Row gap={10} wrap={false} align="flex-start">
        <View style={{ flex: 1 }}><Input label={tr('Seller name')} value={seller} onChangeText={setSeller} /></View>
        <View style={{ flex: 1 }}><Input label={tr('Phone')} value={phone} onChangeText={setPhone} keyboardType="phone-pad" /></View>
      </Row>
      <Input label={tr('Village or town')} value={place} onChangeText={setPlace} />

      <Card style={{ gap: 14, marginBottom: 16, borderWidth: 2, borderColor: t.primary }}>
        <Row gap={12} wrap={false} align="flex-start">
          <SpeciesIcon species={a.species} size={26} boxed={52} />
          <View style={{ flex: 1, gap: 2 }}>
            <T faint size={12}>{L('For sale')}</T>
            <T display size={22}>{name}</T>
            {price ? <T weight={700} size={20} color={t.primary}>₹{Number(price).toLocaleString('en-IN')}</T> : null}
          </View>
        </Row>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 10 }}>
          {facts.filter(([, v]) => v).map(([k, v]) => (
            <View key={k} style={{ width: '33.33%', paddingRight: 8 }}>
              <T faint size={12}>{k}</T>
              <T weight={500}>{v}</T>
            </View>
          ))}
        </View>
        <View style={{ gap: 4 }}>
          <T faint size={12}>{L('Weight record')}</T>
          {weights.length ? (
            <T>{weights.slice(-4).map((w) => `${fullDate(w.date)}: ${w.kg} kg`).join('  ·  ')}{gain != null ? `   (${gain > 0 ? '+' : ''}${gain} g/day)` : ''}</T>
          ) : <T muted>{L('None recorded')}</T>}
        </View>
        <View style={{ gap: 4 }}>
          <T faint size={12}>{L('Vaccines given')}</T>
          {given.length ? given.slice(0, 6).map((v) => <T key={v.id}>{v.vaccine} · {fullDate(v.givenDate)}</T>) : <T muted>{L('None recorded')}</T>}
        </View>
        {lastCheck ? (
          <View style={{ gap: 4 }}>
            <T faint size={12}>{L('Last health check')}</T>
            <T>{fullDate(lastCheck.date)} · {lastCheck.summary}</T>
          </View>
        ) : null}
        <Row gap={14} wrap={false} align="center">
          <QR text={qrText} size={200} />
          <View style={{ flex: 1, gap: 4 }}>
            <T muted size={12.5}>{L('Scan for the full record')}</T>
            {seller || phone ? <T weight={600}>{L('Seller')}: {[seller, phone].filter(Boolean).join(', ')}</T> : null}
          </View>
        </Row>
      </Card>

      <Row gap={10}>
        <Button icon="logo-whatsapp" title={tr('Share on WhatsApp')} onPress={whatsapp} />
        <Button kind="secondary" icon="share-outline" title={tr('Share')} onPress={share} />
        <Button kind="secondary" icon="link-outline" title={tr('Copy link')} onPress={copyLink} />
        {marketOn ? <Button kind="secondary" icon="storefront-outline" title={tr('Post to the marketplace')} busy={posting} onPress={postToMarket} /> : null}
      </Row>
      <T muted size={12} style={{ marginTop: 10 }}>{tr('The link opens a listing page with these details. Anyone with the link can see them, including your phone number.')}</T>
    </Screen>
  )
}
