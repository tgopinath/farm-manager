import { Stack } from 'expo-router/stack'
import { router, usePathname } from 'expo-router'
import Constants from 'expo-constants'
import { StatusBar } from 'expo-status-bar'
import { Platform, Text, View } from 'react-native'
import { useFonts, Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold } from '@expo-google-fonts/inter'
import { ToastProvider } from '../components/ui'
import { Sidebar } from '../components/NavBar'
import { HIG, M3, font, useTheme, useWide } from '../lib/theme'
import { api, DEMO, onNeedLogin } from '../lib/api'
import { useEffect, useRef, useState } from 'react'
import { loadLang, onLangChange, tr, type Lang } from '../lib/i18n'
import { onSync, type SyncState } from '../lib/offline'

/**
 * Offline notice for the full build: shown while there is no connection to the farm
 * server or changes are waiting to be sent. Changes go up by themselves once it is back.
 */
function SyncStrip() {
  const t = useTheme()
  const [s, setS] = useState<SyncState | null>(null)
  useEffect(() => onSync(setS), [])
  useEffect(() => {
    // Try again when the phone or browser gets its connection back, and every half minute while waiting.
    const retry = () => { api.sync().catch(() => {}) }
    if (Platform.OS === 'web' && typeof window !== 'undefined') window.addEventListener('online', retry)
    const timer = setInterval(() => { if (s?.pending) retry() }, 30000)
    return () => {
      clearInterval(timer)
      if (Platform.OS === 'web' && typeof window !== 'undefined') window.removeEventListener('online', retry)
    }
  }, [s?.pending])
  if (!s || (!s.offline && !s.pending && !s.error)) return null
  const text = s.syncing ? tr('Sending {n} changes…', { n: s.pending })
    : s.offline ? (s.pending ? tr('Offline. {n} changes saved on this phone, will send when back online.', { n: s.pending }) : tr('Offline. Showing the last saved copy.'))
      : s.error ? tr('A change could not be saved: {error}', { error: s.error }) : tr('{n} changes waiting to send', { n: s.pending })
  return (
    <View accessibilityLiveRegion="polite" style={{ backgroundColor: s.error && !s.offline ? t.dangerSoft : t.warnSoft, paddingVertical: 6, paddingHorizontal: 12, alignItems: 'center' }}>
      <Text style={{ color: s.error && !s.offline ? t.danger : t.warn, fontSize: 12.5, textAlign: 'center', ...font(500) }}>{text}</Text>
    </View>
  )
}

/** On the web, a service worker keeps the app's files so it opens without a connection. */
function useServiceWorker() {
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return
    if (!window.isSecureContext) return
    const base = (Constants.expoConfig?.experiments as { baseUrl?: string } | undefined)?.baseUrl ?? ''
    navigator.serviceWorker.register(`${base}/sw.js`, { scope: `${base}/` }).catch(() => {})
  }, [])
}

/** On a phone the demo notice is a thin strip; the sidebar carries it on a wide screen. */
function DemoStrip() {
  const t = useTheme()
  const wide = useWide()
  // The native apps draw edge to edge, so a strip here would sit under the status bar; Settings explains the demo instead.
  if (wide || Platform.OS !== 'web') return null
  return (
    <View style={{ backgroundColor: t.soft, paddingVertical: 6, paddingHorizontal: 12, alignItems: 'center' }}>
      <Text style={{ color: t.primary, fontSize: 12.5, ...font(500) }}>{tr('Demo farm. Changes stay in this browser.')}</Text>
    </View>
  )
}

export default function RootLayout() {
  const t = useTheme()
  const wide = useWide()
  const [loaded] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold })
  const [lang, setLang] = useState<Lang | null>(null)
  // A buyer opening a shared listing sees just the listing, without the farm's navigation.
  const bare = usePathname() === '/listing'
  useServiceWorker()
  // Team accounts: when the farm server says "please sign in", open the sign-in screen (not on top of itself or Settings).
  const path = usePathname()
  const pathRef = useRef(path)
  pathRef.current = path
  useEffect(() => (DEMO ? undefined : onNeedLogin(() => { if (!/^\/(sign-in|settings|listing|market)/.test(pathRef.current)) router.push('/sign-in') })), [])
  useEffect(() => {
    loadLang().then(setLang)
    return onLangChange(setLang)
  }, [])
  if (!loaded || !lang) return <View style={{ flex: 1, backgroundColor: t.bg }} />
  return (
    <ToastProvider>
      {/* Keyed by language so every screen re-renders its text after a switch in Settings. */}
      <View key={lang} style={{ flex: 1, backgroundColor: t.bg }}>
        <StatusBar style="auto" />
        {DEMO && !bare ? <DemoStrip /> : null}
        {!DEMO && !bare ? <SyncStrip /> : null}
        <View style={{ flex: 1, flexDirection: 'row' }}>
        {wide && !bare ? <Sidebar /> : null}
        <View style={{ flex: 1 }}>
        <Stack
          screenOptions={M3 ? {
            // Android (M3): small top app bar on the surface, no divider, title-large, on-surface back arrow.
            headerStyle: { backgroundColor: t.bg },
            headerShadowVisible: false,
            headerTintColor: t.text,
            headerTitleStyle: { color: t.text, fontSize: 22, ...font(400) },
            contentStyle: { backgroundColor: t.bg },
          } : HIG ? {
            // iOS (HIG): the native navigation bar on the grouped background, tinted back chevron with the
            // previous screen's title, 17 pt semibold title; forms open as native page sheets.
            headerStyle: { backgroundColor: t.bg },
            headerShadowVisible: false,
            headerTintColor: t.primary,
            headerTitleStyle: { color: t.text, fontSize: 17, ...font(600) },
            headerBackButtonDisplayMode: 'default',
            contentStyle: { backgroundColor: t.bg },
          } : {
            headerStyle: { backgroundColor: t.card },
            headerShadowVisible: true,
            headerTintColor: t.primary,
            headerTitleStyle: { color: t.text, fontSize: 17, ...font(600) },
            contentStyle: { backgroundColor: t.bg },
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="animal/[id]" options={{ title: '' }} />
          <Stack.Screen name="camera/[id]" options={{ title: tr('Live camera') }} />
          <Stack.Screen name="weigh" options={{ title: tr('Add weight') }} />
          <Stack.Screen name="sale-card" options={{ title: tr('Sale card') }} />
          <Stack.Screen name="breeding" options={{ title: tr('Breeding') }} />
          <Stack.Screen name="birth" options={{ title: tr('Record birth') }} />
          <Stack.Screen name="family" options={{ title: tr('Family tree') }} />
          <Stack.Screen name="milk" options={{ title: tr('Milk') }} />
          <Stack.Screen name="weights" options={{ title: tr('Weight gain') }} />
          <Stack.Screen name="ask-vet" options={{ title: tr('Ask about symptoms') }} />
          <Stack.Screen name="listing" options={{ title: tr('For sale') }} />
          <Stack.Screen name="edit/[collection]" options={{ title: 'Edit', presentation: 'modal' }} />
          <Stack.Screen name="health-check" options={{ title: tr('Health check') }} />
          <Stack.Screen name="vaccinations" options={{ title: tr('Vaccinations') }} />
          <Stack.Screen name="settings" options={{ title: tr('Settings') }} />
          <Stack.Screen name="sign-in" options={{ title: tr('Sign in') }} />
          <Stack.Screen name="market" options={{ title: tr('Buy and sell') }} />
          <Stack.Screen name="team" options={{ title: tr('People and roles') }} />
        </Stack>
        </View>
        </View>
      </View>
    </ToastProvider>
  )
}
