import { useState } from 'react'
import { Linking, Platform, View } from 'react-native'
import { Stack } from 'expo-router'
import { Badge, Button, Card, Empty, Row, Screen, SpeciesIcon, T } from '../components/ui'
import { decodeListing, type Listing } from '../lib/listing'
import { tr, type Lang } from '../lib/i18n'
import { speciesOf, useTheme } from '../lib/theme'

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

/**
 * The page a buyer sees when a seller shares a listing link. Everything shown comes
 * from the link itself; nothing is looked up on a server, so it needs no account.
 */
export default function ListingPage() {
  const t = useTheme()
  const [l] = useState<Listing | null>(() => (Platform.OS === 'web' && typeof window !== 'undefined' ? decodeListing(window.location.hash) : null))
  if (!l) return <Screen><Empty icon="pricetag-outline" title={tr('This link is incomplete')} detail={tr('Ask the seller to share it again.')} /></Screen>

  const lang = (l.lang === 'ta' || l.lang === 'hi' ? l.lang : 'en') as Lang
  const L = (en: string, vars?: Record<string, string | number>) => tr(en, vars, lang)
  const sp = speciesOf(l.species)
  const facts: [string, string | null][] = [
    [L('Species'), sp ? L(sp.one) : l.species ?? null], [L('Breed'), l.breed || null],
    [L('Sex'), l.sex === 'female' ? L('Female') : l.sex === 'male' ? L('Male') : null],
    [L('Age'), ageText(l.birthDate, lang)], [L('Weight'), l.weightKg ? `${l.weightKg} kg` : null],
  ]
  const call = () => l.phone && Linking.openURL(`tel:${l.phone.replace(/[^0-9+]/g, '')}`)
  const chat = () => l.phone && Linking.openURL(`https://wa.me/${l.phone.replace(/[^0-9]/g, '').replace(/^(?=\d{10}$)/, '91')}`)

  return (
    <Screen max={560}>
      <Stack.Screen options={{ title: L('For sale') }} />
      <Card style={{ gap: 14, borderWidth: 2, borderColor: t.primary }}>
        <Row gap={12} wrap={false} align="flex-start">
          <SpeciesIcon species={l.species} size={26} boxed={52} />
          <View style={{ flex: 1, gap: 2 }}>
            <Badge label={L('For sale')} tone="info" />
            <T display size={22}>{l.name}</T>
            {l.price ? <T weight={700} size={22} color={t.primary}>₹{Number(l.price).toLocaleString('en-IN')}</T> : null}
          </View>
        </Row>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 10 }}>
          {facts.filter(([, v]) => v).map(([k, v]) => (
            <View key={k} style={{ width: '50%', paddingRight: 8 }}>
              <T faint size={12}>{k}</T>
              <T weight={500}>{v}</T>
            </View>
          ))}
        </View>
        {l.weights?.length ? (
          <View style={{ gap: 2 }}>
            <T faint size={12}>{L('Weight record')}</T>
            {l.weights.map(([d, kg]) => <T key={d}>{fullDate(d)}: {kg} kg</T>)}
          </View>
        ) : null}
        <View style={{ gap: 2 }}>
          <T faint size={12}>{L('Vaccines given')}</T>
          {l.vaccines?.length ? l.vaccines.map(([v, d], i) => <T key={i}>{v} · {fullDate(d)}</T>) : <T muted>{L('None recorded')}</T>}
        </View>
        {l.lastCheck ? <View style={{ gap: 2 }}><T faint size={12}>{L('Last health check')}</T><T>{fullDate(l.lastCheck)}</T></View> : null}
        {l.seller || l.place ? <T weight={600}>{L('Seller')}: {[l.seller, l.place].filter(Boolean).join(', ')}</T> : null}
        {l.phone ? (
          <Row gap={10}>
            <Button icon="call-outline" title={L('Call')} onPress={call} />
            <Button kind="secondary" icon="logo-whatsapp" title="WhatsApp" onPress={chat} />
          </Row>
        ) : null}
      </Card>
      <T faint size={12} style={{ marginTop: 12, textAlign: 'center' }}>
        {L('Listed {date}. Details are from the seller’s own farm records; see the animal before you pay.', { date: fullDate(l.at) })}
      </T>
    </Screen>
  )
}
