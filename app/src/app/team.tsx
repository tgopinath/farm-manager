import { useCallback, useEffect, useState } from 'react'
import { Alert, Platform, View } from 'react-native'
import { Badge, Button, Card, Chip, Empty, ErrorBox, Input, Row, Screen, T, useToast } from '../components/ui'
import { currentUser, DEMO, team, type Member, type Role } from '../lib/api'
import { tr } from '../lib/i18n'

const ROLE_TEXT: Record<Role, { label: string; detail: string }> = {
  owner: { label: 'Owner', detail: 'Everything, and adds or removes people' },
  manager: { label: 'Manager', detail: 'Everything except the team' },
  worker: { label: 'Worker', detail: 'Animals, health, vaccines, breeding, milk, stock and upkeep. No money, no deleting.' },
  viewer: { label: 'Viewer', detail: 'Can look at everything, changes nothing' },
}
const ROLES: Role[] = ['owner', 'manager', 'worker', 'viewer']

const confirm = (msg: string, yes: () => void) => {
  if (Platform.OS === 'web') { if (window.confirm(msg)) yes(); return }
  Alert.alert(msg, '', [{ text: tr('Cancel'), style: 'cancel' }, { text: tr('Yes'), style: 'destructive', onPress: yes }])
}

/** The owner's list of people: add someone with a role, change a role, reset a password, remove. */
export default function Team() {
  const toast = useToast()
  const [me, setMe] = useState<Member | null>(null)
  const [list, setList] = useState<Member[] | null>(null)
  const [error, setError] = useState('')
  const [form, setForm] = useState({ name: '', username: '', password: '', role: 'worker' as Role })
  const [busy, setBusy] = useState(false)
  const load = useCallback(() => { team.list().then(setList).catch((e) => setError(e.message)) }, [])
  useEffect(() => { currentUser().then(setMe); if (!DEMO) load() }, [load])

  if (DEMO) return <Screen max={720}><Card><T>{tr('The online demo has no accounts. The full app signs each person in to the farm server.')}</T></Card></Screen>
  if (error && !list) return <Screen max={720}><ErrorBox message={error} onRetry={() => { setError(''); load() }} /></Screen>

  async function add() {
    setBusy(true)
    try {
      await team.add(form)
      toast(tr('{name} can now sign in', { name: form.name }))
      setForm({ name: '', username: '', password: '', role: 'worker' })
      load()
    } catch (e: any) { toast(e.message) } finally { setBusy(false) }
  }
  const act = (p: Promise<unknown>) => p.then(load).catch((e) => toast(e.message))

  return (
    <Screen max={720}>
      <T muted size={14} style={{ marginBottom: 12 }}>{tr('Each person signs in with their own username and password. Their role decides what they can change.')}</T>
      {list?.length ? list.map((m) => (
        <Card key={m.id} style={{ marginBottom: 10, gap: 8 }}>
          <Row>
            <View style={{ flex: 1 }}>
              <T weight={600}>{m.name}{m.id === me?.id ? ` (${tr('you')})` : ''}</T>
              <T muted size={13}>@{m.username}</T>
            </View>
            <Badge label={tr(ROLE_TEXT[m.role].label)} tone={m.role === 'owner' ? 'info' : 'neutral'} />
            {m.disabled ? <Badge label={tr('Paused')} tone="warn" /> : null}
          </Row>
          {m.id !== me?.id ? (
            <>
              <Row gap={6}>{ROLES.map((r) => <Chip key={r} label={tr(ROLE_TEXT[r].label)} active={m.role === r} onPress={() => m.role !== r && act(team.update(m.id, { role: r }))} />)}</Row>
              <Row gap={8}>
                <Button small kind="secondary" icon={m.disabled ? 'play-outline' : 'pause-outline'} title={m.disabled ? tr('Allow sign-in') : tr('Pause sign-in')} onPress={() => act(team.update(m.id, { disabled: !m.disabled }))} />
                <Button small kind="ghost" icon="trash-outline" title={tr('Remove')} onPress={() => confirm(tr('Remove {name} from the farm?', { name: m.name }), () => act(team.remove(m.id)))} />
              </Row>
            </>
          ) : null}
        </Card>
      )) : <Empty icon="people-outline" title={tr('Just you so far')} />}

      <Card style={{ marginTop: 16 }}>
        <T weight={600} style={{ marginBottom: 10 }}>{tr('Add a person')}</T>
        <Input label={tr('Name')} value={form.name} onChangeText={(name) => setForm({ ...form, name })} />
        <Input label={tr('Username')} value={form.username} onChangeText={(username) => setForm({ ...form, username })} autoCapitalize="none" autoCorrect={false} />
        <Input label={tr('Password')} value={form.password} onChangeText={(password) => setForm({ ...form, password })} secureTextEntry autoComplete="new-password" help={tr('At least 8 characters. Tell them in person; they can change it later.')} />
        <T size={13.5} weight={500} style={{ marginBottom: 6 }}>{tr('Role')}</T>
        <Row gap={6}>{ROLES.map((r) => <Chip key={r} label={tr(ROLE_TEXT[r].label)} active={form.role === r} onPress={() => setForm({ ...form, role: r })} />)}</Row>
        <T muted size={13} style={{ marginVertical: 8 }}>{tr(ROLE_TEXT[form.role].detail)}</T>
        <Button title={tr('Add')} icon="person-add-outline" busy={busy} disabled={!form.name || !form.username || form.password.length < 8} onPress={add} />
      </Card>
    </Screen>
  )
}
