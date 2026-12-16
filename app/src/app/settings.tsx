import { Platform, View } from 'react-native'
import { useEffect, useState } from 'react'
import { Button, Card, Chip, Input, Row, Screen, T } from '../components/ui'
import { router } from 'expo-router'
import { api, currentUser, DEMO, getSettings, saveSettings, team, type Member } from '../lib/api'
import { demo } from '../lib/demo'
import { useTheme } from '../lib/theme'
import { getLang, LANGS, saveLang, tr } from '../lib/i18n'
import { onSync, type SyncState } from '../lib/offline'

export default function Settings() {
  const t = useTheme()
  const [url, setUrl] = useState('')
  const [key, setKey] = useState('')
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [sync, setSync] = useState<SyncState | null>(null)
  const [me, setMe] = useState<Member | null>(null)
  const [accounts, setAccounts] = useState<boolean | null>(null)

  useEffect(() => {
    getSettings().then((s) => { setUrl(s.url); setKey(s.key) })
    if (!DEMO) { currentUser().then(setMe); team.state().then((st) => setAccounts(!st.setup)).catch(() => {}) }
  }, [])
  useEffect(() => (DEMO ? undefined : onSync(setSync)), [])

  async function test() {
    setBusy(true)
    try {
      await saveSettings(url, key)
      const h = await api.status()
      await api.summary() // fails with 401 when the key is wrong
      await api.sync()
      setStatus({ ok: true, text: `${tr('Connected')} · ${h.storage === 'catalyst' ? 'Zoho Catalyst' : tr('a local file')} · ${tr('AI health check')} ${h.ai ? tr('on') : tr('off')}${h.ask === undefined ? ` · ${tr('Update the server for symptom questions, breeding and milk.')}` : ''}` })
    } catch (e: any) {
      setStatus({ ok: false, text: e.message })
    } finally {
      setBusy(false)
    }
  }

  const language = (
    <View style={{ marginBottom: 20 }}>
      <T size={13.5} weight={500} style={{ marginBottom: 6 }}>{tr('Language')}</T>
      <Row gap={6}>
        {LANGS.map((l) => <Chip key={l.key} label={l.label} active={getLang() === l.key} onPress={() => saveLang(l.key)} />)}
      </Row>
    </View>
  )

  if (DEMO) {
    return (
      <Screen max={760}>
        {language}
        <Card>
          <T bold>Online demo</T>
          <T muted size={14} style={{ marginVertical: 8 }}>
            {Platform.OS === 'web'
              ? 'This copy of Farm Manager runs entirely in your browser with a sample farm. Changes are saved on this device only.'
              : 'This copy of Farm Manager runs on your phone with a sample farm. Changes last until you close the app.'}{' '}The full app connects to a farm server, which adds shared data, the AI health check and phone reminders.
          </T>
          <Button kind="ghost" title="Reset the sample farm" onPress={() => { demo.reset(); if (typeof window !== 'undefined') window.location.reload() }} />
        </Card>
      </Screen>
    )
  }

  return (
    <Screen max={760}>
      {language}
      <Card style={{ marginBottom: 20, gap: 8 }}>
        <T weight={600}>{tr('Team')}</T>
        {me ? <T size={14}>{tr('Signed in as {name} ({role})', { name: me.name, role: tr(me.role[0].toUpperCase() + me.role.slice(1)) })}</T>
          : <T muted size={13}>{accounts ? tr('Not signed in.') : tr('Give each person their own sign-in and role instead of one shared key.')}</T>}
        <Row gap={8}>
          {me ? <Button small kind="secondary" icon="log-out-outline" title={tr('Sign out')} onPress={async () => { await team.signOut(); setMe(null); router.push('/sign-in') }} />
            : <Button small icon="log-in-outline" title={accounts ? tr('Sign in') : tr('Create the owner account')} onPress={() => router.push('/sign-in')} />}
          {me?.role === 'owner' ? <Button small kind="secondary" icon="people-outline" title={tr('People and roles')} onPress={() => router.push('/team')} /> : null}
        </Row>
      </Card>
      <Input
        label={tr('Farm server address')}
        value={url}
        onChangeText={setUrl}
        placeholder="https://your-farm.catalystappsail.in"
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        help="Leave empty in the web app to use the address it was opened from."
      />
      <Input
        label={tr('Farm access key')}
        value={key}
        onChangeText={setKey}
        placeholder="Only for servers without team accounts"
        autoCapitalize="none"
        autoCorrect={false}
        secureTextEntry
      />
      <Button title={tr('Save and test connection')} busy={busy} onPress={test} />
      {status ? (
        <Card style={{ marginTop: 12, backgroundColor: status.ok ? t.soft : t.dangerSoft, borderColor: 'transparent' }}>
          <T color={status.ok ? t.ok : t.danger}>{status.text}</T>
        </Card>
      ) : null}
      <Card style={{ marginTop: 20, gap: 6 }}>
        <T weight={600}>{tr('Offline')}</T>
        <T muted size={13}>{tr('Records you open are kept on this device. Without signal you can still add and change them; they are sent to the farm server when the connection is back. If two people change the same record, the last change sent wins.')}</T>
        {sync ? <T size={13} color={sync.pending ? t.warn : t.ok}>{sync.pending ? tr('{n} changes waiting to send', { n: sync.pending }) : tr('Everything is sent.')}</T> : null}
        {sync?.pending ? <View style={{ alignItems: 'flex-start' }}><Button small kind="secondary" icon="refresh" title={tr('Send now')} onPress={() => api.sync()} /></View> : null}
      </Card>
      <T muted size={12} style={{ marginTop: 20 }}>
        Reminders for vaccinations, maintenance, low feed and low account balances are scheduled on this phone every time you open the Farm tab.
      </T>
    </Screen>
  )
}
