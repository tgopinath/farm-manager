import { useEffect, useMemo, useState } from 'react'
import { Linking, Platform, Share, View } from 'react-native'
import { Stack, useLocalSearchParams } from 'expo-router'
import AsyncStorage from '@react-native-async-storage/async-storage'
import qrcode from 'qrcode-generator'
import { Button, Card, Chip, Empty, Input, Row, Screen, SpeciesIcon, T } from '../components/ui'
import { useCollection } from '../lib/hooks'
import { getLang, tr, type Lang } from '../lib/i18n'
import { speciesOf, useTheme } from '../lib/theme'
import { dailyGainGrams, weightHistory } from '../lib/weight'

const SELLER_KEY = 'farm.seller'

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
  const { animalId } = useLocalSearchParams<{ animalId: string }>()
  const animals = useCollection('animals')
  const health = useCollection('health')
  const vacc = useCollection('vaccinations')
  const [lang, setLang] = useState<Lang>(getLang())
  const [price, setPrice] = useState('')
  const [seller, setSeller] = useState('')
  const [phone, setPhone] = useState('')

  useEffect(() => {
    AsyncStorage.getItem(SELLER_KEY).then((v) => {
      if (!v) return
      try { const s = JSON.parse(v); setSeller(s.name ?? ''); setPhone(s.phone ?? '') } catch {}
    }).catch(() => {})
  }, [])
  useEffect(() => {
    AsyncStorage.setItem(SELLER_KEY, JSON.stringify({ name: seller, phone })).catch(() => {})
  }, [seller, phone])

  const a = animals.data.find((x) => x.id === animalId)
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

  // The same details as plain text, for WhatsApp and inside the QR code.
  const message = [
    `${L('For sale')}: ${name}${sp ? ` (${L(sp.one)})` : ''}`,
    ...facts.filter(([k, v]) => v && k !== L('Species')).map(([k, v]) => `${k}: ${v}`),
    weights.length ? `${L('Weight record')}: ${weights.slice(-4).map((w) => `${fullDate(w.date)} ${w.kg} kg`).join(', ')}${gain != null ? ` (${gain > 0 ? '+' : ''}${gain} g/day)` : ''}` : null,
    `${L('Vaccines given')}: ${given.length ? given.slice(0, 6).map((v) => `${v.vaccine} ${fullDate(v.givenDate)}`).join(', ') : L('None recorded')}`,
    lastCheck ? `${L('Last health check')}: ${fullDate(lastCheck.date)}` : null,
    price ? `${L('Asking price')}: ₹${Number(price).toLocaleString('en-IN')}` : null,
    seller || phone ? `${L('Seller')}: ${[seller, phone].filter(Boolean).join(', ')}` : null,
  ].filter(Boolean).join('\n')

  // The QR code carries a shorter version: long text makes a dense code that cheap phone cameras can't read.
  const qrText = [
    `${name}${sp ? ` (${sp.one})` : ''}${a.breed ? `, ${a.breed}` : ''}${a.tag ? ` #${a.tag}` : ''}`,
    weights.length ? `Weight ${weights[weights.length - 1].kg} kg on ${fullDate(weights[weights.length - 1].date)}` : a.weightKg ? `Weight ${a.weightKg} kg` : null,
    given.length ? `Vaccines: ${given.slice(0, 3).map((v) => `${v.vaccine} ${fullDate(v.givenDate)}`).join(', ')}` : null,
    price ? `Price Rs ${price}` : null,
    phone ? `Call ${phone}` : null,
  ].filter(Boolean).join('\n')

  async function share() {
    try { await Share.share({ message }) } catch {}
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

      <T size={13.5} weight={500} style={{ marginBottom: 6 }}>{tr('Card language')}</T>
      <Row gap={6} style={{ marginBottom: 12 }}>
        <Chip label="தமிழ்" active={lang === 'ta'} onPress={() => setLang('ta')} />
        <Chip label="English" active={lang === 'en'} onPress={() => setLang('en')} />
      </Row>
      <Input label={`${tr('Asking price')} (₹)`} value={price} onChangeText={(v) => setPrice(v.replace(/[^0-9]/g, ''))} keyboardType="number-pad" placeholder="18000" />
      <Row gap={10} wrap={false} align="flex-start">
        <View style={{ flex: 1 }}><Input label={tr('Seller name')} value={seller} onChangeText={setSeller} /></View>
        <View style={{ flex: 1 }}><Input label={tr('Phone')} value={phone} onChangeText={setPhone} keyboardType="phone-pad" /></View>
      </Row>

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
      </Row>
    </Screen>
  )
}
