import { useState } from 'react'
import { View } from 'react-native'
import { router, Stack, useLocalSearchParams } from 'expo-router'
import { Button, Card, Chip, Empty, Input, Row, Screen, SpeciesIcon, T, useToast } from '../components/ui'
import { api } from '../lib/api'
import { useCollection } from '../lib/hooks'
import { tr } from '../lib/i18n'
import { niceDate, today, useTheme } from '../lib/theme'

type Young = { sex: 'female' | 'male'; name: string }

/**
 * Record a birth: each kid or calf becomes its own animal, linked to its mother
 * and father, so it shows up in the family tree and can be weighed from day one.
 */
export default function Birth() {
  const t = useTheme()
  const toast = useToast()
  const { breedingId } = useLocalSearchParams<{ breedingId: string }>()
  const breeding = useCollection('breeding')
  const animals = useCollection('animals')
  const b = breeding.data.find((x) => x.id === breedingId)
  const dam = animals.data.find((a) => a.id === b?.damId)
  const [date, setDate] = useState(today())
  const [young, setYoung] = useState<Young[]>([{ sex: 'female', name: '' }])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!b || !dam) return <Screen>{breeding.loading || animals.loading ? null : <Empty icon="heart-outline" title={tr('No match')} />}</Screen>
  const damName = dam.name || dam.tag || tr('Unnamed')
  const word = dam.species === 'cow' ? tr('Calf') : tr('Kid')

  const setOne = (i: number, patch: Partial<Young>) => setYoung((ys) => ys.map((y, j) => (j === i ? { ...y, ...patch } : y)))

  async function save() {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return setError(tr('Enter the date as YYYY-MM-DD.'))
    setBusy(true)
    setError(null)
    try {
      const ids: string[] = []
      for (const [i, y] of young.entries()) {
        const rec = await api.create('animals', {
          species: dam!.species, name: y.name.trim() || `${damName} ${word.toLowerCase()} ${i + 1}`, sex: y.sex, count: 1,
          breed: dam!.breed ?? '', birthDate: date, status: 'healthy', damId: dam!.id, sireId: b!.sireId ?? '',
          notes: b!.sireNote ? `Sire: ${b!.sireNote}` : '',
        })
        ids.push(rec.id)
      }
      await api.update('breeding', b!.id, { outcome: 'born', birthDate: date, born: young.length, offspringIds: ids })
      if (dam!.status === 'pregnant') await api.update('animals', dam!.id, { status: 'healthy' })
      toast(tr('{n} added to your animals', { n: young.length }))
      router.back()
    } catch (e: any) {
      setError(e?.message ?? 'Could not save')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Screen max={620}>
      <Stack.Screen options={{ title: tr('Record birth') }} />
      <Row gap={10} style={{ marginBottom: 14 }}>
        <SpeciesIcon species={dam.species} size={22} boxed={40} />
        <View style={{ flex: 1 }}>
          <T weight={600} size={16}>{damName}</T>
          <T muted size={13}>{tr('Mated {date}', { date: niceDate(b.matingDate) })}</T>
        </View>
      </Row>

      <Input label={tr('Date of birth')} value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" autoCapitalize="none" />
      <T size={13.5} weight={500} style={{ marginBottom: 6 }}>{tr('How many born?')}</T>
      <Row gap={6} style={{ marginBottom: 16 }}>
        {[1, 2, 3, 4].map((n) => (
          <Chip key={n} label={String(n)} active={young.length === n} onPress={() => setYoung((ys) => Array.from({ length: n }, (_, i) => ys[i] ?? { sex: 'female', name: '' }))} />
        ))}
      </Row>

      {young.map((y, i) => (
        <Card key={i} style={{ marginBottom: 12, paddingBottom: 0 }}>
          <T weight={600} style={{ marginBottom: 8 }}>{word} {i + 1}</T>
          <Row gap={6} style={{ marginBottom: 12 }}>
            <Chip label={tr('Female')} active={y.sex === 'female'} onPress={() => setOne(i, { sex: 'female' })} />
            <Chip label={tr('Male')} active={y.sex === 'male'} onPress={() => setOne(i, { sex: 'male' })} />
          </Row>
          <Input label={tr('Name (optional)')} value={y.name} onChangeText={(v) => setOne(i, { name: v })} placeholder={`${damName} ${word.toLowerCase()} ${i + 1}`} />
        </Card>
      ))}

      {error ? <T color={t.danger} style={{ marginBottom: 12 }}>{error}</T> : null}
      <Button full icon="checkmark" title={tr('Save birth')} busy={busy} onPress={save} />
    </Screen>
  )
}
