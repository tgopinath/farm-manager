import { useState } from 'react'
import { View } from 'react-native'
import { router, Stack, useLocalSearchParams } from 'expo-router'
import { Badge, Button, Card, Chip, Input, Row, Screen, SpeciesIcon, T, useToast, type Tone } from '../components/ui'
import { api, DEMO, type AskMessage, type VetAnswer } from '../lib/api'
import { NO_AI } from '../lib/demo'
import { useCollection } from '../lib/hooks'
import { tr } from '../lib/i18n'
import { SPECIES, today, useTheme } from '../lib/theme'

/** Signs farmers most often ask about; tapping one adds it to the question. */
const SIGNS = ['Not eating', 'Loose dung', 'Cough', 'Limping', 'Swollen belly', 'Fever', 'Less milk', 'Weak, lying down', 'Nose or eye discharge', 'Wounds or skin spots']

const URGENCY: Record<VetAnswer['urgency'], { label: string; tone: Tone }> = {
  can_wait: { label: 'Can wait', tone: 'ok' },
  watch_closely: { label: 'Watch closely', tone: 'warn' },
  call_vet_today: { label: 'Call the vet today', tone: 'danger' },
  emergency: { label: 'Emergency: call a vet now', tone: 'danger' },
}

function List({ title, items }: { title: string; items: string[] }) {
  if (!items?.length) return null
  return (
    <View style={{ gap: 2, marginTop: 10 }}>
      <T weight={600}>{title}</T>
      {items.map((x, i) => <T key={i} size={14}>• {x}</T>)}
    </View>
  )
}

function AnswerCard({ a }: { a: VetAnswer }) {
  const t = useTheme()
  const u = URGENCY[a.urgency] ?? URGENCY.watch_closely
  return (
    <Card style={{ borderLeftWidth: 4, borderLeftColor: u.tone === 'ok' ? t.ok : u.tone === 'warn' ? t.warn : t.danger, marginBottom: 12 }}>
      <View style={{ alignItems: 'flex-start', marginBottom: 8 }}><Badge label={tr(u.label)} tone={u.tone} /></View>
      <T>{a.answer}</T>
      <List title={tr('Could be')} items={a.likelyCauses} />
      <List title={tr('What to do now')} items={a.doNow} />
      <List title={tr('Do not')} items={a.avoid} />
      <List title={tr('Call the vet straight away if')} items={a.callVetIf} />
    </Card>
  )
}

/**
 * Ask about symptoms in your own words and get plain advice back: how urgent it looks,
 * what it could be, what to do today and when to call the vet. Not a vet.
 */
export default function AskVet() {
  const t = useTheme()
  const toast = useToast()
  const params = useLocalSearchParams<{ animalId?: string }>()
  const animals = useCollection('animals')
  const health = useCollection('health')
  const [animalId, setAnimalId] = useState(params.animalId ?? '')
  const [species, setSpecies] = useState('')
  const [text, setText] = useState('')
  const [chat, setChat] = useState<{ q: string; a: VetAnswer }[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  const animal = animals.data.find((a) => a.id === animalId)
  const sp = animal?.species ?? (species || undefined)

  async function send(question: string) {
    const q = question.trim()
    if (!q) return setError(tr('Write what you have noticed.'))
    setBusy(true); setError(null)
    const messages: AskMessage[] = [
      ...chat.flatMap((c) => [{ role: 'user' as const, text: c.q }, { role: 'assistant' as const, text: [c.a.answer, ...c.a.doNow].join('\n') }]),
      { role: 'user', text: q },
    ]
    const history = health.data
      .filter((h) => h.animalId === animalId)
      .sort((x, y) => String(y.date).localeCompare(String(x.date)))
      .slice(0, 6)
      .map((h) => `${h.date}: ${String(h.summary ?? '').slice(0, 200)}`)
    const about = animal ? [animal.breed, animal.sex, animal.birthDate ? `born ${animal.birthDate}` : null, animal.weightKg ? `${animal.weightKg} kg` : null, animal.status, Number(animal.count) > 1 ? `flock of ${animal.count}` : null].filter(Boolean).join(', ') : undefined
    try {
      const a = await api.ask({ messages, species: sp, animal: about, history: history.length ? history : undefined })
      setChat((c) => [...c, { q, a }])
      setText('')
      setSaved(false)
    } catch (e: any) {
      setError(e?.message ?? 'Could not get an answer')
    } finally {
      setBusy(false)
    }
  }

  async function saveToLog() {
    const last = chat[chat.length - 1]
    if (!animalId || !last) return
    await api.create('health', { animalId, date: today(), kind: 'ask', summary: `${last.q}\n→ ${last.a.answer}`, urgency: last.a.urgency })
    setSaved(true)
    toast(tr('Saved to the health log'))
  }

  const last = chat[chat.length - 1]

  return (
    <Screen max={760}>
      <Stack.Screen options={{ title: tr('Ask about symptoms') }} />
      <Card style={{ backgroundColor: t.warnSoft, borderColor: 'transparent', marginBottom: 14 }}>
        <T color={t.warn} size={13.5} weight={600}>{tr('This is not a vet.')}</T>
        <T color={t.warn} size={13}>{tr('The AI only reads what you write. It can be wrong. For medicine and doses, and whenever an animal is very weak, ask your vet.')}</T>
      </Card>
      {DEMO ? <Card style={{ marginBottom: 14 }}><T muted size={13}>{NO_AI}</T></Card> : null}

      {chat.length === 0 ? (
        <>
          <T bold style={{ marginBottom: 6 }}>{tr('Which animal? (optional)')}</T>
          <Row style={{ marginBottom: 12 }}>
            <Chip label={tr('Not listed')} active={!animalId} onPress={() => setAnimalId('')} />
            {animals.data.filter((a) => a.status !== 'sold' && a.status !== 'dead').slice(0, 30).map((a) => (
              <Chip key={a.id} lead={<SpeciesIcon species={a.species} size={15} />} label={a.name || a.tag || a.species} active={animalId === a.id} onPress={() => setAnimalId(a.id)} />
            ))}
          </Row>
          {!animalId ? (
            <Row style={{ marginBottom: 12 }}>
              {SPECIES.map((s) => <Chip key={s.key} lead={<SpeciesIcon species={s.key} size={15} />} label={tr(s.one)} active={species === s.key} onPress={() => setSpecies(species === s.key ? '' : s.key)} />)}
            </Row>
          ) : null}
          <T bold style={{ marginBottom: 6 }}>{tr('What do you see?')}</T>
          <Row style={{ marginBottom: 12 }}>
            {SIGNS.map((s) => <Chip key={s} label={tr(s)} onPress={() => setText((x) => (x ? `${x}, ${tr(s).toLowerCase()}` : tr(s)))} />)}
          </Row>
        </>
      ) : null}

      {chat.map((c, i) => (
        <View key={i}>
          <View style={{ alignSelf: 'flex-end', maxWidth: '85%', backgroundColor: t.soft, borderRadius: 12, padding: 10, marginBottom: 8 }}>
            <T>{c.q}</T>
          </View>
          <AnswerCard a={c.a} />
        </View>
      ))}

      {last?.a.followUp?.length ? (
        <View style={{ marginBottom: 10 }}>
          <T muted size={13} style={{ marginBottom: 6 }}>{tr('It may help to tell it:')}</T>
          {last.a.followUp.map((f, i) => <T key={i} size={13.5}>• {f}</T>)}
        </View>
      ) : null}

      <Input
        label={chat.length ? tr('Add more or ask again') : tr('Describe the problem')}
        placeholder={tr('Since when, how many animals, eating or not, dung, breathing…')}
        value={text}
        onChangeText={setText}
        multiline
      />
      {error ? <T color={t.danger} style={{ marginBottom: 12 }}>{error}</T> : null}
      <Row gap={10}>
        <Button icon="chatbubbles-outline" title={busy ? tr('Asking…') : tr('Ask')} busy={busy} disabled={DEMO} onPress={() => send(text)} />
        {last && animalId ? <Button kind="secondary" icon="document-text-outline" title={saved ? tr('Saved') : tr('Save to health log')} disabled={saved} onPress={saveToLog} /> : null}
        {chat.length ? <Button kind="ghost" title={tr('Start again')} onPress={() => { setChat([]); setText(''); setError(null) }} /> : null}
      </Row>
      {animal ? <View style={{ marginTop: 16 }}><Button kind="ghost" icon="camera-outline" title={tr('Check from a photo instead')} onPress={() => router.push({ pathname: '/health-check', params: { animalId } })} /></View> : null}
    </Screen>
  )
}
