import { View } from 'react-native'
import { router } from 'expo-router'
import { Badge, Button, ListRow, T, type Tone } from './ui'
import type { Rec } from '../lib/api'
import { stageOf } from '../lib/breeding'
import { tr } from '../lib/i18n'
import { niceDate, today } from '../lib/theme'

/** How a breeding record stands, as a short badge. */
export function stageBadge(b: Rec, species?: string): { label: string; tone: Tone } {
  const s = stageOf(b, species, today())
  if (s.key === 'born') return { label: tr('Born {date}', { date: niceDate(b.birthDate || s.due || '') }), tone: 'ok' }
  if (s.key === 'failed') return { label: tr('Did not take'), tone: 'neutral' }
  if (s.days == null) return { label: tr('Mated'), tone: 'info' }
  if (s.days < 0) return { label: tr('{n} days past due', { n: -s.days }), tone: 'danger' }
  if (s.days === 0) return { label: tr('Due today'), tone: 'warn' }
  return { label: tr('Due in {n} days', { n: s.days }), tone: s.key === 'soon' ? 'warn' : 'info' }
}

/** One mating: who with, when, when the birth is due, and the button to record it. */
export function BreedingRow({ b, animals, showDam = true }: { b: Rec; animals: Rec[]; showDam?: boolean }) {
  const dam = animals.find((a) => a.id === b.damId)
  const sire = animals.find((a) => a.id === b.sireId)
  const s = stageOf(b, dam?.species, today())
  const badge = stageBadge(b, dam?.species)
  const pending = s.key !== 'born' && s.key !== 'failed'
  const sireName = sire ? sire.name || sire.tag : b.sireNote
  return (
    <ListRow
      onPress={() => router.push({ pathname: '/edit/[collection]', params: { collection: 'breeding', id: b.id } })}
      trailing={pending ? <Button small kind={s.key === 'late' || s.key === 'soon' ? 'primary' : 'secondary'} icon="add" title={tr('Record birth')} onPress={() => router.push({ pathname: '/birth', params: { breedingId: b.id } })} /> : null}
    >
      <View style={{ gap: 4 }}>
        <T weight={500}>
          {showDam ? (dam?.name || dam?.tag || tr('Unnamed')) : tr('Mated {date}', { date: niceDate(b.matingDate) })}
          {sireName ? <T muted size={13}>{'  ×  '}{sireName}</T> : null}
        </T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <Badge label={badge.label} tone={badge.tone} />
          {pending && s.due ? <T muted size={12.5}>{tr('Expected {date}', { date: niceDate(s.due) })}</T> : null}
          {showDam ? <T faint size={12.5}>{tr('Mated {date}', { date: niceDate(b.matingDate) })}</T> : null}
        </View>
      </View>
    </ListRow>
  )
}
