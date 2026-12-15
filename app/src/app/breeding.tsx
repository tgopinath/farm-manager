import { View } from 'react-native'
import { router, Stack } from 'expo-router'
import { BreedingRow } from '../components/BreedingRow'
import { Button, Empty, ErrorBox, Fab, List, Panel, Screen, T } from '../components/ui'
import { useCollection } from '../lib/hooks'
import { stageOf } from '../lib/breeding'
import { tr } from '../lib/i18n'
import { today, useWide } from '../lib/theme'

/** Every mating on the farm: births coming up first, then the record of past ones. */
export default function Breeding() {
  const wide = useWide()
  const breeding = useCollection('breeding')
  const animals = useCollection('animals')
  const speciesOf = (damId: string) => animals.data.find((a) => a.id === damId)?.species
  const withStage = breeding.data.map((b) => ({ b, s: stageOf(b, speciesOf(b.damId), today()) }))
  const open = withStage.filter((x) => x.s.key !== 'born' && x.s.key !== 'failed')
    .sort((x, y) => String(x.s.due ?? '9').localeCompare(String(y.s.due ?? '9')))
  const past = withStage.filter((x) => x.s.key === 'born' || x.s.key === 'failed')
    .sort((x, y) => String(y.b.matingDate).localeCompare(String(x.b.matingDate)))
  const add = () => router.push({ pathname: '/edit/[collection]', params: { collection: 'breeding' } })

  return (
    <Screen
      max={760}
      refreshing={breeding.loading}
      onRefresh={() => { breeding.refresh(); animals.refresh() }}
      fab={<Fab onPress={add} label={tr('Add mating')} />}
    >
      <Stack.Screen options={{ title: tr('Breeding') }} />
      {breeding.error ? <ErrorBox message={breeding.error} onRetry={breeding.refresh} /> : null}
      <T muted size={13.5} style={{ marginBottom: 14 }}>{tr('Due dates are worked out from the mating date: goat 150 days, cow 283 days.')}</T>
      {wide ? <View style={{ alignItems: 'flex-start', marginBottom: 16 }}><Button icon="add" title={tr('Add mating')} onPress={add} /></View> : null}

      {!breeding.loading && breeding.data.length === 0 ? (
        <Empty icon="heart-outline" title={tr('No matings yet')} detail={tr('Add a mating to get the expected birth date and a reminder the week before.')} action={<Button icon="add" title={tr('Add mating')} onPress={add} />} />
      ) : null}

      {open.length ? (
        <Panel title={tr('Expecting')} subtitle={tr('{n} due', { n: open.length })}>
          <List bare>{open.map(({ b }) => <BreedingRow key={b.id} b={b} animals={animals.data} />)}</List>
        </Panel>
      ) : null}
      {past.length ? (
        <Panel title={tr('Past matings')}>
          <List bare>{past.map(({ b }) => <BreedingRow key={b.id} b={b} animals={animals.data} />)}</List>
        </Panel>
      ) : null}
    </Screen>
  )
}
