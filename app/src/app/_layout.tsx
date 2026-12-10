import { Stack } from 'expo-router/stack'
import { StatusBar } from 'expo-status-bar'
import { Platform, Text, View } from 'react-native'
import { useFonts, Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold } from '@expo-google-fonts/inter'
import { ToastProvider } from '../components/ui'
import { Sidebar } from '../components/NavBar'
import { HIG, M3, font, useTheme, useWide } from '../lib/theme'
import { DEMO } from '../lib/api'
import { useEffect, useState } from 'react'
import { loadLang, onLangChange, tr, type Lang } from '../lib/i18n'

/** On a phone the demo notice is a thin strip; the sidebar carries it on a wide screen. */
function DemoStrip() {
  const t = useTheme()
  const wide = useWide()
  // The native apps draw edge to edge, so a strip here would sit under the status bar; Settings explains the demo instead.
  if (wide || Platform.OS !== 'web') return null
  return (
    <View style={{ backgroundColor: t.soft, paddingVertical: 6, paddingHorizontal: 12, alignItems: 'center' }}>
      <Text style={{ color: t.primary, fontSize: 12.5, ...font(500) }}>Demo farm. Changes stay in this browser.</Text>
    </View>
  )
}

export default function RootLayout() {
  const t = useTheme()
  const wide = useWide()
  const [loaded] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold })
  const [lang, setLang] = useState<Lang | null>(null)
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
        {DEMO ? <DemoStrip /> : null}
        <View style={{ flex: 1, flexDirection: 'row' }}>
        {wide ? <Sidebar /> : null}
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
          <Stack.Screen name="camera/[id]" options={{ title: 'Live camera' }} />
          <Stack.Screen name="weigh" options={{ title: tr('Weigh with a tape') }} />
          <Stack.Screen name="sale-card" options={{ title: tr('Sale card') }} />
          <Stack.Screen name="edit/[collection]" options={{ title: 'Edit', presentation: 'modal' }} />
          <Stack.Screen name="health-check" options={{ title: tr('Health check') }} />
          <Stack.Screen name="vaccinations" options={{ title: tr('Vaccinations') }} />
          <Stack.Screen name="settings" options={{ title: tr('Settings') }} />
        </Stack>
        </View>
        </View>
      </View>
    </ToastProvider>
  )
}
