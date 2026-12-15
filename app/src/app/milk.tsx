import { useMemo, useState } from 'react'
import { TextInput, View, Platform } from 'react-native'
import { router, Stack } from 'expo-router'
import { Bars, shortDay } from '../components/Bars'
import { Badge, Button, Chip, Empty, ErrorBox, List, ListRow, Panel, Row, Screen, SpeciesIcon, Stat, T, useToast } from '../components/ui'
import { api } from '../lib/api'
import { useCollection } from '../lib/hooks'
import { tr } from '../lib/i18n'
import { dailyTotals, litres, milkable, recordFor, weekTrend, type MilkRec } from '../lib/milk'
import { font, today, useTheme, useWide } from '../lib/theme'

const yesterday = () => new Date(Date.now() - 86400000).toISOString().slice(0, 10)
const clean = (v: string) => v.replace(',', '.').replace(/[^0-9.]/g, '')

/** A small litres box for the morning or evening milking. */
function LitreBox({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const t = useTheme()
  return (
    <View style={{ width: 76 }}>
      <T faint size={11} style={{ marginBottom: 2 }}>{label}</T>
      <TextInput
        value={value}
        onChangeText={(v) => onChange(clean(v))}
        keyboardType="decimal-pad"
        placeholder="0"
        placeholderTextColor={t.faint}
        accessibilityLabel={label}
        style={[{ borderWidth: 1, borderColor: t.strong, borderRadius: 8, paddingVertical: 8, paddingHorizontal: 10, fontSize: 15, color: t.text, backgroundColor: t.card, textAlign: 'right', ...font(500) }, Platform.OS === 'web' ? { outlineStyle: 'none' } as any : null]}
      />
    </View>
  )
}

/** Morning and evening milk for every milking animal, with the farm's daily total and trend. */
export default function Milk() {
  const wide = useWide()
  const toast = useToast()
  const animals = useCollection('animals')
  const milk = useCollection('milk')
  const [date, setDate] = useState(today())
  // Only what has been typed is kept here; everything else shows what is already saved for that day.
  const [typed, setTyped] = useState<Record<string, { m?: string; e?: string }>>({})
  const [busy, setBusy] = useState(false)

  const herd = useMemo(() => animals.data.filter((a) => milkable(a)).sort((a, b) => String(a.species).localeCompare(String(b.species)) || String(a.name ?? '').localeCompare(String(b.name ?? ''))), [animals.data])
  const rows = milk.data as unknown as (MilkRec & { id: string })[]

  const saved = (v: unknown) => (v != null && v !== '' ? String(v) : '')
  const entry: Record<string, { m: string; e: string }> = {}
  for (const a of herd) {
    const r = recordFor(rows, a.id, date)
    const k = typed[`${date}/${a.id}`] ?? {}
    entry[a.id] = { m: k.m ?? saved(r?.morningL), e: k.e ?? saved(r?.eveningL) }
  }
  const type = (id: string, patch: { m?: string; e?: string }) =>
    setTyped((s) => ({ ...s, [`${date}/${id}`]: { ...s[`${date}/${id}`], ...patch } }))

  const days = dailyTotals(rows, today(), 14)
  const trend = weekTrend(rows, today())
  const todayTotal = days[days.length - 1].litres

  async function save() {
    setBusy(true)
    try {
      let n = 0
      for (const a of herd) {
        const v = entry[a.id]
        if (!v || (v.m === '' && v.e === '')) continue
        const body = { animalId: a.id, date, morningL: v.m === '' ? '' : Number(v.m), eveningL: v.e === '' ? '' : Number(v.e) }
        const old = recordFor(rows, a.id, date)
        if (old?.id) {
          if (String(old.morningL ?? '') === String(body.morningL) && String(old.eveningL ?? '') === String(body.eveningL)) continue
          await api.update('milk', old.id, body)
        } else await api.create('milk', body)
        n++
      }
      toast(n ? tr('Milk saved for {n}', { n }) : tr('Nothing new to save'))
      await milk.refresh()
      setTyped({})
    } catch (e: any) {
      toast(e?.message ?? 'Could not save')
    } finally {
      setBusy(false)
    }
  }

  const total = Object.values(entry).reduce((s, v) => s + (Number(v.m) || 0) + (Number(v.e) || 0), 0)

  return (
    <Screen max={820} refreshing={milk.loading} onRefresh={() => { milk.refresh(); animals.refresh() }}>
      <Stack.Screen options={{ title: tr('Milk') }} />
      {milk.error ? <ErrorBox message={milk.error} onRetry={milk.refresh} /> : null}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 20 }}>
        <Stat label={tr('Today')} value={`${todayTotal} L`} />
        <Stat label={tr('Average a day')} value={trend.last != null ? `${trend.last} L` : '—'} hint={tr('Last 7 days')} />
        <Stat
          label={tr('Change')}
          value={trend.change != null ? `${trend.change > 0 ? '+' : ''}${trend.change}%` : '—'}
          hint={tr('Against the week before')}
          tone={trend.change == null ? undefined : trend.change < -10 ? 'danger' : trend.change >= 0 ? 'ok' : 'warn'}
        />
      </View>

      <Panel title={tr('Milk per day')} subtitle={tr('Last 14 days, all animals')}>
        <View style={{ padding: 16 }}>
          <Bars data={days.map((d) => ({ key: d.date, value: d.litres, label: shortDay(d.date), a11y: `${shortDay(d.date)}: ${d.litres} L` }))} labelEvery={wide ? 2 : 4} height={110} />
        </View>
      </Panel>

      <Panel
        title={tr('Enter milk')}
        subtitle={total ? tr('{n} litres in total', { n: Math.round(total * 10) / 10 }) : undefined}
        action={
          <Row gap={6}>
            <Chip label={tr('Today')} active={date === today()} onPress={() => setDate(today())} />
            <Chip label={tr('Yesterday')} active={date === yesterday()} onPress={() => setDate(yesterday())} />
          </Row>
        }
      >
        {!animals.loading && herd.length === 0 ? (
          <View style={{ padding: 16 }}>
            <Empty icon="water-outline" title={tr('No milking animals')} detail={tr('Female cows and goats, added one by one, show up here.')} />
          </View>
        ) : (
          <List bare>
            {herd.map((a) => {
              const v = entry[a.id] ?? { m: '', e: '' }
              const wk = weekTrend(rows, today(), a.id)
              return (
                <View key={a.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 10 }}>
                  <SpeciesIcon species={a.species} size={16} boxed={30} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T weight={500} numberOfLines={1}>{a.name || a.tag || tr('Unnamed')}</T>
                    <T faint size={12} numberOfLines={1}>{wk.last != null ? tr('{n} L a day this week', { n: wk.last }) : tr('No milk recorded yet')}</T>
                  </View>
                  <LitreBox label={tr('Morning')} value={v.m} onChange={(m) => type(a.id, { m })} />
                  <LitreBox label={tr('Evening')} value={v.e} onChange={(e) => type(a.id, { e })} />
                </View>
              )
            })}
          </List>
        )}
        {herd.length ? <View style={{ padding: 16, paddingTop: 6 }}><Button full icon="checkmark" title={tr('Save milk')} busy={busy} onPress={save} /></View> : null}
      </Panel>

      {herd.length ? (
        <Panel title={tr('By animal')} subtitle={tr('Average a day, last 7 days')}>
          <List bare>
            {herd.map((a) => {
              const wk = weekTrend(rows, today(), a.id)
              const last = rows.filter((r) => r.animalId === a.id).sort((x, y) => String(y.date).localeCompare(String(x.date)))[0]
              return (
                <ListRow key={a.id} onPress={() => router.push(`/animal/${a.id}`)}>
                  <Row gap={10} wrap={false}>
                    <T weight={500} style={{ flex: 1 }} numberOfLines={1}>{a.name || a.tag || tr('Unnamed')}</T>
                    {wk.change != null ? <Badge label={`${wk.change > 0 ? '+' : ''}${wk.change}%`} tone={wk.change < -10 ? 'danger' : wk.change >= 0 ? 'ok' : 'warn'} /> : null}
                    <T num weight={600} style={{ width: 70, textAlign: 'right' }}>{wk.last != null ? `${wk.last} L` : '—'}</T>
                  </Row>
                  {last ? <T faint size={12}>{tr('Last: {n} L on {date}', { n: litres(last), date: shortDay(String(last.date)) })}</T> : null}
                </ListRow>
              )
            })}
          </List>
        </Panel>
      ) : null}
    </Screen>
  )
}
