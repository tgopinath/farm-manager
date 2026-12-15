import { Pressable, View } from 'react-native'
import { router, Stack, useLocalSearchParams } from 'expo-router'
import Ionicons from '@expo/vector-icons/Ionicons'
import { Button, Card, Empty, List, ListRow, Panel, Row, Screen, SpeciesIcon, T } from '../components/ui'
import type { Rec } from '../lib/api'
import { offspring, pedigree, related } from '../lib/family'
import { useCollection } from '../lib/hooks'
import { tr } from '../lib/i18n'
import { niceDate, useTheme } from '../lib/theme'

const ROLES = [[''], ['Father', 'Mother'], ["Father's father", "Father's mother", "Mother's father", "Mother's mother"]]

/** One box in the tree. Tapping a known animal moves the tree to it. */
function Node({ a, role, self }: { a: Rec | null; role: string; self?: boolean }) {
  const t = useTheme()
  const box = {
    flex: 1, minHeight: 56, borderRadius: 10, padding: 8, gap: 2, justifyContent: 'center' as const,
    borderWidth: self ? 2 : 1, borderColor: self ? t.primary : t.border, borderStyle: a ? ('solid' as const) : ('dashed' as const),
    backgroundColor: a ? t.card : 'transparent',
  }
  const body = (
    <>
      {role ? <T faint size={11} numberOfLines={1}>{tr(role)}</T> : null}
      {a ? (
        <Row gap={6} wrap={false}>
          <SpeciesIcon species={a.species} size={14} />
          <T weight={600} size={13.5} numberOfLines={1} style={{ flexShrink: 1 }}>{a.name || a.tag || tr('Unnamed')}</T>
        </Row>
      ) : <T muted size={13}>{tr('Not recorded')}</T>}
      {a?.breed ? <T faint size={11.5} numberOfLines={1}>{a.breed}</T> : null}
    </>
  )
  if (!a || self) return <View style={box} accessibilityLabel={`${tr(role)} ${a?.name ?? tr('Not recorded')}`}>{body}</View>
  return (
    <Pressable style={({ pressed }) => [box, { opacity: pressed ? 0.7 : 1 }]} accessibilityRole="button" onPress={() => router.setParams({ animalId: a.id })}>
      {body}
    </Pressable>
  )
}

/** Three generations: the animal, its parents and its grandparents, plus its young. */
export default function Family() {
  const t = useTheme()
  const { animalId } = useLocalSearchParams<{ animalId: string }>()
  const animals = useCollection('animals')
  const rows = pedigree(animals.data, animalId)
  const a = rows[0][0]
  if (!a) return <Screen>{animals.loading ? null : <Empty icon="git-network-outline" title={tr('No match')} />}</Screen>
  const kids = offspring(animals.data, a.id)
  const kin = related(animals.data, a.sireId, a.damId)
  const edit = () => router.push({ pathname: '/edit/[collection]', params: { collection: 'animals', id: a.id } })

  return (
    <Screen max={760}>
      <Stack.Screen options={{ title: tr('Family tree') }} />
      <T muted size={13.5} style={{ marginBottom: 14 }}>{tr('Tap a parent or grandparent to see their family.')}</T>

      {/* Oldest generation on top, so the tree reads down to this animal. */}
      <Card style={{ gap: 10, marginBottom: 16 }}>
        {[2, 1, 0].map((g) => (
          <View key={g} style={{ gap: 6 }}>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {rows[g].map((x, i) => <Node key={i} a={x} role={ROLES[g][i]} self={g === 0} />)}
            </View>
            {g > 0 ? <View style={{ alignItems: 'center' }}><Ionicons name="arrow-down" size={14} color={t.faint} /></View> : null}
          </View>
        ))}
      </Card>

      {kin ? (
        <Card style={{ backgroundColor: t.warnSoft, borderColor: 'transparent', marginBottom: 16 }}>
          <T color={t.warn} size={13.5}>{tr('The father and mother are close relatives. Avoid mating close relatives: the young are weaker.')}</T>
        </Card>
      ) : null}
      {!a.sireId && !a.damId ? (
        <View style={{ marginBottom: 16, alignItems: 'flex-start' }}>
          <Button kind="secondary" icon="create-outline" title={tr('Add father and mother')} onPress={edit} />
        </View>
      ) : null}

      <Panel title={tr('Young ({n})', { n: kids.length })}>
        {kids.length === 0 ? <View style={{ padding: 16 }}><T muted>{tr('None recorded')}</T></View> : (
          <List bare>
            {kids.map((k) => (
              <ListRow key={k.id} onPress={() => router.setParams({ animalId: k.id })}>
                <Row gap={10} wrap={false}>
                  <SpeciesIcon species={k.species} size={16} boxed={30} />
                  <View style={{ flex: 1 }}>
                    <T weight={500}>{k.name || k.tag || tr('Unnamed')}</T>
                    <T muted size={12.5}>{[k.sex === 'female' ? tr('Female') : k.sex === 'male' ? tr('Male') : null, k.birthDate ? tr('Born {date}', { date: niceDate(k.birthDate) }) : null].filter(Boolean).join(' · ')}</T>
                  </View>
                </Row>
              </ListRow>
            ))}
          </List>
        )}
      </Panel>
      <Button kind="ghost" title={tr('Open {name}', { name: a.name || a.tag || tr('Unnamed') })} onPress={() => router.push(`/animal/${a.id}`)} />
    </Screen>
  )
}
