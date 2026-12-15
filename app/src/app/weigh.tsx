import { useState } from 'react'
import { View } from 'react-native'
import { router, Stack, useLocalSearchParams } from 'expo-router'
import { Button, Card, Chip, Empty, Input, Row, Screen, SpeciesIcon, T, useToast } from '../components/ui'
import { api } from '../lib/api'
import { useCollection } from '../lib/hooks'
import { tr } from '../lib/i18n'
import { today, useTheme } from '../lib/theme'
import { canTape, plausible, tapeWeightKg } from '../lib/weight'

/** Estimate an animal's live weight from two tape measurements and log it. */
export default function Weigh() {
  const t = useTheme()
  const toast = useToast()
  const { animalId } = useLocalSearchParams<{ animalId: string }>()
  const animals = useCollection('animals')
  const a = animals.data.find((x) => x.id === animalId)
  const [girth, setGirth] = useState('')
  const [length, setLength] = useState('')
  const [scaleKg, setScaleKg] = useState('')
  const [mode, setMode] = useState<'tape' | 'scale' | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!a) return <Screen>{animals.loading ? null : <Empty icon="paw-outline" title={tr('No match')} />}</Screen>
  const name = a.name || a.tag || tr('Unnamed')
  // Chickens can't be taped; a scale reading (a bird's or the flock's average) still works.
  const how = mode ?? (canTape(a.species) ? 'tape' : 'scale')

  const kg = how === 'tape' ? tapeWeightKg({ girthCm: Number(girth), lengthCm: Number(length) }) : Number(scaleKg) > 0 ? Math.round(Number(scaleKg) * 100) / 100 : null
  const odd = how === 'tape' && kg != null && !plausible(kg, a.species)

  async function save() {
    if (kg == null) return setError(how === 'tape' ? tr('Enter both measurements in centimetres.') : tr('Enter the weight in kg.'))
    if (odd) return setError(tr('Those measurements look unusual for this animal. Please measure again.'))
    setBusy(true)
    try {
      await api.create('health', how === 'tape' ? {
        animalId: a!.id, date: today(), kind: 'weight', weightKg: kg, girthCm: Number(girth), lengthCm: Number(length),
        summary: `${kg} kg by tape (girth ${girth} cm, length ${length} cm)`,
      } : { animalId: a!.id, date: today(), kind: 'weight', weightKg: kg, summary: `${kg} kg on a scale` })
      await api.update('animals', a!.id, { weightKg: kg })
      toast(tr('Weight saved: {kg} kg', { kg }))
      router.back()
    } catch (e: any) {
      setError(e?.message ?? 'Could not save')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Screen max={620}>
      <Stack.Screen options={{ title: tr('Add weight') }} />
      <Row gap={10} style={{ marginBottom: 12 }}>
        <SpeciesIcon species={a.species} size={22} boxed={40} />
        <View style={{ flex: 1 }}>
          <T weight={600} size={16}>{name}</T>
          {how === 'tape' ? <T muted size={13}>{tr('No scale? A cloth measuring tape is enough.')}</T> : null}
        </View>
      </Row>

      <Row gap={6} style={{ marginBottom: 14 }}>
        {canTape(a.species) ? <Chip label={tr('Tape')} active={how === 'tape'} onPress={() => { setMode('tape'); setError(null) }} /> : null}
        <Chip label={tr('Scale')} active={how === 'scale'} onPress={() => { setMode('scale'); setError(null) }} />
      </Row>

      {how === 'scale' ? (
        <Input label={tr('Weight (kg)')} help={Number(a.count) > 1 ? tr('For a flock, weigh a few birds and enter the average.') : undefined} value={scaleKg}
          onChangeText={(v) => { setScaleKg(v.replace(',', '.').replace(/[^0-9.]/g, '')); setError(null) }} keyboardType="decimal-pad" placeholder="30" />
      ) : <>
      <Input label={tr('Heart girth (cm)')} help={tr('Round the chest, just behind the front legs')} value={girth}
        onChangeText={(v) => { setGirth(v.replace(/[^0-9.]/g, '')); setError(null) }} keyboardType="decimal-pad" placeholder="70" />
      <Input label={tr('Body length (cm)')} help={tr('From the point of the shoulder to the pin bone')} value={length}
        onChangeText={(v) => { setLength(v.replace(/[^0-9.]/g, '')); setError(null) }} keyboardType="decimal-pad" placeholder="65" />

      <Card style={{ marginBottom: 16, alignItems: 'center', gap: 4, backgroundColor: odd ? t.dangerSoft : t.soft, borderColor: 'transparent' }}>
        <T muted size={13}>{tr('Estimated weight')}</T>
        <T display size={36} num color={odd ? t.danger : t.text}>{kg != null ? tr('About {kg} kg', { kg }) : '—'}</T>
        <T muted size={12.5} style={{ textAlign: 'center' }}>
          {tr('Usually within about 10% of a scale. Measure the same way each time to see the trend.')}
        </T>
      </Card>
      </>}
      {error ? <T color={t.danger} style={{ marginBottom: 12 }}>{error}</T> : null}
      <Button full icon="checkmark" title={tr('Save weight')} busy={busy} disabled={kg == null} onPress={save} />
    </Screen>
  )
}
