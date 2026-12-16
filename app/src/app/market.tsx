import { useCallback, useEffect, useState } from 'react'
import { Alert, Linking, Platform, View } from 'react-native'
import { Badge, Button, Card, Chip, Empty, ErrorBox, Row, Screen, SpeciesIcon, T, useToast } from '../components/ui'
import { tr } from '../lib/i18n'
import { waLink, type MarketListing } from '../lib/market'
import { market, marketOn } from '../lib/marketApp'
import { SPECIES, speciesOf, useTheme } from '../lib/theme'

const ask = (msg: string, yes: () => void) => {
  if (Platform.OS === 'web') { if (window.confirm(msg)) yes(); return }
  Alert.alert(msg, '', [{ text: tr('Cancel'), style: 'cancel' }, { text: tr('Yes'), onPress: yes }])
}
const open = (url: string) => (Platform.OS === 'web' && typeof window !== 'undefined' ? window.open(url, '_blank') : Linking.openURL(url).catch(() => {}))

/**
 * Buy and sell: animals farmers have listed, newest first, with Call and WhatsApp straight to the
 * seller. Your own listings (from this phone) sit on top, where you can mark them sold or remove them.
 * Listings are posted from an animal's Sale card.
 */
export default function MarketScreen() {
  const t = useTheme()
  const toast = useToast()
  const [species, setSpecies] = useState('')
  const [list, setList] = useState<MarketListing[] | null>(null)
  const [mine, setMine] = useState<MarketListing[]>([])
  const [error, setError] = useState('')
  const load = useCallback(async () => {
    if (!market) return
    setError('')
    try {
      const [all, own] = await Promise.all([market.browse(species || undefined), market.mine().catch(() => [])])
      setList(all); setMine(own)
    } catch (e: any) { setError(e.message) }
  }, [species])
  useEffect(() => { load() }, [load])

  if (!marketOn) {
    return (
      <Screen max={760}>
        <Empty icon="storefront-outline" title={tr('The marketplace is not switched on yet')}
          detail={tr('It needs the farm’s online listing service to be set up. Until then, share an animal’s Sale card on WhatsApp.')} />
      </Screen>
    )
  }

  const card = (l: MarketListing, own: boolean) => {
    const sp = speciesOf(l.species)
    const facts = [l.breed, l.sex === 'female' ? tr('Female') : l.sex === 'male' ? tr('Male') : null, l.ageMonths ? tr('{n} months', { n: l.ageMonths }) : null, l.weightKg ? `${l.weightKg} kg` : null].filter(Boolean)
    return (
      <Card key={l.id} style={{ marginBottom: 10, gap: 8 }}>
        <Row gap={12} wrap={false} align="flex-start">
          <SpeciesIcon species={l.species} size={22} boxed={44} />
          <View style={{ flex: 1, gap: 2 }}>
            <T weight={600} size={16}>{l.title}{sp ? ` · ${tr(sp.one)}` : ''}</T>
            {facts.length ? <T muted size={13}>{facts.join(' · ')}</T> : null}
            <T muted size={13}>{[l.place, l.district].filter(Boolean).join(', ')}{l.place || l.district ? ' · ' : ''}{l.seller}</T>
          </View>
          {l.price ? <T weight={700} size={17} color={t.primary}>₹{Number(l.price).toLocaleString('en-IN')}</T> : null}
        </Row>
        {l.vaccines ? <T size={13}>{tr('Vaccines given')}: {l.vaccines}</T> : null}
        {l.note ? <T size={13}>{l.note}</T> : null}
        {own ? (
          <Row gap={8}>
            <Badge label={l.status === 'active' ? tr('For sale') : l.status === 'sold' ? tr('Sold') : tr('Hidden by a moderator')} tone={l.status === 'active' ? 'info' : 'neutral'} />
            {l.status !== 'hidden' ? <Button small kind="secondary" icon={l.status === 'active' ? 'checkmark-done-outline' : 'refresh'} title={l.status === 'active' ? tr('Mark sold') : tr('List again')}
              onPress={() => market!.setStatus(l.id, l.status === 'active' ? 'sold' : 'active').then(load).catch((e) => toast(e.message))} /> : null}
            <Button small kind="ghost" icon="trash-outline" title={tr('Remove')} onPress={() => ask(tr('Remove this listing?'), () => market!.remove(l.id).then(load).catch((e) => toast(e.message)))} />
          </Row>
        ) : (
          <Row gap={8}>
            <Button small icon="call-outline" title={tr('Call')} onPress={() => open(`tel:${l.phone.replace(/[^0-9+]/g, '')}`)} />
            <Button small kind="secondary" icon="logo-whatsapp" title="WhatsApp" onPress={() => open(waLink(l.phone, tr('Hello, is {name} still for sale?', { name: l.title })))} />
            <Button small kind="ghost" icon="flag-outline" title={tr('Report')} onPress={() => ask(tr('Report this listing to the moderator?'), () => market!.report(l.id, 'Reported from the app').then(() => toast(tr('Thanks. A moderator will look at it.'))).catch((e) => toast(e.message)))} />
          </Row>
        )}
      </Card>
    )
  }

  const others = (list ?? []).filter((l) => !mine.some((m) => m.id === l.id))
  return (
    <Screen max={760} refreshing={false} onRefresh={load}>
      <T muted size={14} style={{ marginBottom: 12 }}>{tr('Animals other farmers have listed. Call or WhatsApp the seller, and always see the animal before you pay.')}</T>
      <Row gap={6} style={{ marginBottom: 14 }}>
        <Chip label={tr('All')} active={!species} onPress={() => setSpecies('')} />
        {SPECIES.map((s) => <Chip key={s.key} label={tr(s.label)} active={species === s.key} onPress={() => setSpecies(s.key)} />)}
      </Row>
      {error ? <ErrorBox message={error} onRetry={load} /> : null}
      {mine.length ? <View style={{ marginBottom: 12 }}><T weight={600} style={{ marginBottom: 8 }}>{tr('Your listings')}</T>{mine.map((l) => card(l, true))}</View> : null}
      {list && !others.length ? <Empty icon="storefront-outline" title={tr('Nothing for sale here yet')} detail={tr('List one of your animals from its Sale card.')} /> : others.map((l) => card(l, false))}
      <T faint size={12} style={{ marginTop: 12 }}>{tr('Listings are posted by farmers themselves and checked only when someone reports them. Farm Manager does not handle payments.')}</T>
    </Screen>
  )
}
