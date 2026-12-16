import { useEffect, useState } from 'react'
import { View } from 'react-native'
import { router, Stack } from 'expo-router'
import { Button, Card, ErrorBox, Input, Screen, T } from '../components/ui'
import { api, DEMO, team } from '../lib/api'
import { tr } from '../lib/i18n'

/**
 * Sign in to the farm server with your own account. The very first time, when the farm has no
 * accounts yet, this screen creates the owner (and asks for the old shared access key if the
 * server had one), after which everyone signs in with their own username and password.
 */
export default function SignIn() {
  const [state, setState] = useState<{ setup: boolean; legacyKey: boolean } | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [name, setName] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [accessKey, setAccessKey] = useState('')

  useEffect(() => { if (!DEMO) team.state().then(setState).catch((e) => setError(e.message)) }, [])

  if (DEMO) return <Screen max={520}><Card><T>{tr('The online demo has no accounts. The full app signs each person in to the farm server.')}</T></Card></Screen>

  async function go() {
    setBusy(true); setError('')
    try {
      if (state?.setup) await team.setup({ name, username, password, accessKey: accessKey || undefined })
      else await team.login(username, password)
      await api.sync().catch(() => {})
      router.replace('/')
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const setup = !!state?.setup
  return (
    <Screen max={520}>
      <Stack.Screen options={{ title: setup ? tr('Create the owner account') : tr('Sign in') }} />
      <T muted size={14} style={{ marginBottom: 16 }}>
        {setup
          ? tr('This farm has no accounts yet. Create yours first: you become the owner and can then add your family and workers, each with their own sign-in.')
          : tr('Sign in with the username and password the farm owner gave you.')}
      </T>
      {setup ? <Input label={tr('Your name')} value={name} onChangeText={setName} autoComplete="name" /> : null}
      <Input label={tr('Username')} value={username} onChangeText={setUsername} autoCapitalize="none" autoCorrect={false} autoComplete="username" />
      <Input label={tr('Password')} value={password} onChangeText={setPassword} secureTextEntry autoComplete={setup ? 'new-password' : 'current-password'}
        help={setup ? tr('At least 8 characters.') : undefined} onSubmitEditing={go} />
      {setup && state?.legacyKey ? <Input label={tr('Farm access key')} value={accessKey} onChangeText={setAccessKey} secureTextEntry autoCapitalize="none"
        help={tr('Your server still uses a shared key. Enter it once to prove this is your farm.')} /> : null}
      <Button title={setup ? tr('Create the owner account') : tr('Sign in')} busy={busy} onPress={go} full />
      {error ? <View style={{ marginTop: 12 }}><ErrorBox message={error} /></View> : null}
      <View style={{ marginTop: 20 }}><Button kind="ghost" title={tr('Farm server address')} icon="server-outline" onPress={() => router.push('/settings')} /></View>
      <T faint size={12} style={{ marginTop: 8 }}>{tr('Your password is sent only to your own farm server, which keeps a scrambled (hashed) copy.')}</T>
    </Screen>
  )
}
