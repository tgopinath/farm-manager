/**
 * The app's navigation, drawn by hand so it can be two things:
 * a sidebar on a laptop, and a bottom bar on a phone.
 */
import { useState } from 'react'
import { Platform, Pressable, Text, View, useColorScheme } from 'react-native'
import { router, usePathname } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Ionicons from '@expo/vector-icons/Ionicons'
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons'
import type { BottomTabBarProps } from 'expo-router/js-tabs'
import { HIG, M3, font, iosBar, ripple, useTheme } from '../lib/theme'
import { Icon, haptic } from './ios'
import { DEMO } from '../lib/api'
import { QuickAdd } from './QuickAdd'
import type { IconName } from './ui'
import { tr } from '../lib/i18n'

export const TABS: { name: string; label: string; icon: IconName; active: IconName }[] = [
  { name: 'index', label: 'Overview', icon: 'grid-outline', active: 'grid' },
  { name: 'animals', label: 'Animals', icon: 'paw-outline', active: 'paw' },
  { name: 'money', label: 'Money', icon: 'wallet-outline', active: 'wallet' },
  { name: 'stock', label: 'Stock', icon: 'cube-outline', active: 'cube' },
  { name: 'cameras', label: 'Cameras', icon: 'videocam-outline', active: 'videocam' },
]

const web = Platform.OS === 'web'

/** Which sidebar item a path belongs to, so detail pages keep their section lit. */
function sectionOf(path: string) {
  if (path === '/' || path.startsWith('/vaccinations')) return 'index'
  if (/^\/(animal|breeding|birth|family|milk|weights|weigh|sale-card|ask-vet|market)/.test(path)) return 'animals'
  if (path.startsWith('/camera') || path.startsWith('/health-check')) return 'cameras'
  if (path.startsWith('/money')) return 'money'
  if (path.startsWith('/stock')) return 'stock'
  if (path.startsWith('/settings')) return 'settings'
  return ''
}

/**
 * The desktop sidebar. It lives in the root layout rather than the tab bar,
 * so it stays put on every page, including an animal or a form, the way a
 * web app's navigation does.
 */
export function Sidebar() {
  const t = useTheme()
  const [adding, setAdding] = useState(false)
  const current = sectionOf(usePathname())

  const item = (key: string, label: string, icon: IconName, activeIcon: IconName, go: () => void) => {
    const on = current === key
    return (
      <Pressable
        key={key}
        accessibilityRole="link"
        accessibilityState={{ selected: on }}
        onPress={go}
        style={(s) => {
          const { hovered } = s as { pressed: boolean; hovered?: boolean }
          return {
            flexDirection: 'row', alignItems: 'center', gap: 10, height: 36, paddingHorizontal: 10, borderRadius: 8,
            backgroundColor: on ? t.soft : hovered ? t.sunk : 'transparent',
            ...(web ? { cursor: 'pointer', transitionDuration: '100ms' } as any : {}),
          }
        }}
      >
        <Ionicons name={on ? activeIcon : icon} size={18} color={on ? t.primary : t.muted} />
        <Text style={{ color: on ? t.primary : t.text, fontSize: 14, ...font(on ? 600 : 500) }}>{label}</Text>
      </Pressable>
    )
  }

  return (
    <View style={{ width: 240, backgroundColor: t.card, borderRightWidth: 1, borderRightColor: t.border, paddingHorizontal: 12, paddingTop: 18, paddingBottom: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 6, height: 36, marginBottom: 18 }}>
        <View style={{ width: 30, height: 30, borderRadius: 8, backgroundColor: t.primary, alignItems: 'center', justifyContent: 'center' }}>
          <MaterialCommunityIcons name="barn" size={18} color={t.primaryText} />
        </View>
        <View>
          <Text style={{ fontSize: 14.5, color: t.text, ...font(600) }}>Farm Manager</Text>
          <Text style={{ fontSize: 12, color: t.muted, ...font(400) }}>{DEMO ? tr('Sample farm') : tr('My farm')}</Text>
        </View>
      </View>

      <Pressable
        onPress={() => setAdding(true)}
        accessibilityRole="button"
        style={(s) => {
          const { pressed, hovered } = s as { pressed: boolean; hovered?: boolean }
          return {
            flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 8, height: 38, marginBottom: 18,
            backgroundColor: t.primary,
            ...(web ? { cursor: 'pointer', filter: hovered || pressed ? 'brightness(0.92)' : 'none', transitionDuration: '100ms' } as any : {}),
          }
        }}
      >
        <Ionicons name="add" size={18} color={t.primaryText} />
        <Text style={{ color: t.primaryText, fontSize: 14, ...font(600) }}>{tr('Add record')}</Text>
      </Pressable>

      <View style={{ gap: 2 }}>
        {TABS.map((tab) => item(tab.name, tr(tab.label), tab.icon, tab.active, () => router.navigate(tab.name === 'index' ? '/' : (`/${tab.name}` as any))))}
      </View>

      <View style={{ flex: 1 }} />
      {DEMO ? (
        <View style={{ borderWidth: 1, borderColor: t.border, borderRadius: 8, padding: 10, marginBottom: 8 }}>
          <Text style={{ color: t.text, fontSize: 12.5, ...font(600) }}>{tr('Demo data')}</Text>
          <Text style={{ color: t.muted, fontSize: 12, lineHeight: 17, ...font(400) }}>{tr('Changes stay in this browser.')}</Text>
        </View>
      ) : null}
      {item('settings', tr('Settings'), 'settings-outline', 'settings', () => router.navigate('/settings'))}
      <QuickAdd open={adding} onClose={() => setAdding(false)} />
    </View>
  )
}

export function BottomBar(props: BottomTabBarProps) {
  if (M3) return <M3NavigationBar {...props} />
  if (HIG) return <IOSTabBar {...props} />
  return <PlainBottomBar {...props} />
}

/** Android (M3) navigation bar: 80dp, surface container, pill indicator behind the active icon, ripple. */
function M3NavigationBar({ state, navigateToTab }: BottomTabBarProps) {
  const t = useTheme()
  const r = t.m3!
  const insets = useSafeAreaInsets()
  const current = state.routes[state.index]?.name
  return (
    <View accessibilityRole="tablist" style={{ flexDirection: 'row', backgroundColor: r.surfaceContainer, paddingBottom: insets.bottom, height: 80 + insets.bottom }}>
      {TABS.map((tab) => {
        const on = current === tab.name
        return (
          <Pressable
            key={tab.name}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={tr(tab.label)}
            {...ripple(t, true)}
            onPress={() => {
              const rt = state.routes.find((x) => x.name === tab.name)
              if (rt) navigateToTab(rt.key)
            }}
            style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4, paddingTop: 12, paddingBottom: 16 }}
          >
            <View style={{ width: 64, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? r.secondaryContainer : 'transparent' }}>
              <Ionicons name={on ? tab.active : tab.icon} size={24} color={on ? r.onSecondaryContainer : r.onSurfaceVariant} />
            </View>
            <Text numberOfLines={1} style={{ fontSize: 12, lineHeight: 16, letterSpacing: 0.5, color: on ? r.onSurface : r.onSurfaceVariant, ...font(on ? 700 : 500) }}>{tr(tab.label)}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}

/**
 * iOS (HIG, iOS 26) tab bar: a floating Liquid Glass-style capsule above the home indicator, SF Symbols
 * (filled when selected), 10 pt labels, the selected tab tinted on a soft pill, a selection haptic.
 */
function IOSTabBar({ state, navigateToTab }: BottomTabBarProps) {
  const t = useTheme()
  const insets = useSafeAreaInsets()
  const isDark = useColorScheme() === 'dark'
  const current = state.routes[state.index]?.name
  return (
    <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 20, paddingBottom: Math.max(insets.bottom - 8, 8) }} pointerEvents="box-none">
      <View
        accessibilityRole="tablist"
        style={{
          flexDirection: 'row', height: 62, borderRadius: 31, padding: 4, backgroundColor: iosBar(isDark),
          borderWidth: 0.5, borderColor: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.06)',
          shadowColor: '#000', shadowOpacity: isDark ? 0.4 : 0.12, shadowRadius: 18, shadowOffset: { width: 0, height: 8 },
          ...(web ? { backdropFilter: 'saturate(1.8) blur(20px)' } as any : {}),
        }}
      >
        {TABS.map((tab) => {
          const on = current === tab.name
          return (
            <Pressable
              key={tab.name}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              accessibilityLabel={tr(tab.label)}
              onPress={() => {
                haptic('selection')
                const rt = state.routes.find((x) => x.name === tab.name)
                if (rt) navigateToTab(rt.key)
              }}
              style={({ pressed }) => ({ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2, borderRadius: 27, backgroundColor: on ? (isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.06)') : 'transparent', opacity: pressed ? 0.6 : 1 })}
            >
              <Icon name={on ? tab.active : tab.icon} size={22} color={on ? t.primary : t.text} />
              <Text numberOfLines={1} style={{ fontSize: 10, lineHeight: 12, color: on ? t.primary : t.text, ...font(on ? 600 : 500) }}>{tr(tab.label)}</Text>
            </Pressable>
          )
        })}
      </View>
    </View>
  )
}

function PlainBottomBar({ state, navigateToTab }: BottomTabBarProps) {
  const t = useTheme()
  const insets = useSafeAreaInsets()
  const current = state.routes[state.index]?.name
  return (
    <View style={{ flexDirection: 'row', backgroundColor: t.card, borderTopWidth: 1, borderTopColor: t.border, paddingTop: 8, paddingBottom: Math.max(insets.bottom, 8), paddingHorizontal: 6 }}>
      {TABS.map((tab) => {
        const on = current === tab.name
        return (
          <Pressable
            key={tab.name}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={tr(tab.label)}
            onPress={() => { const r = state.routes.find((x) => x.name === tab.name); if (r) navigateToTab(r.key) }}
            style={{ flex: 1, alignItems: 'center', gap: 3 }}
          >
            <View style={{ paddingHorizontal: 14, paddingVertical: 3, borderRadius: 8, backgroundColor: on ? t.soft : 'transparent' }}>
              <Ionicons name={on ? tab.active : tab.icon} size={21} color={on ? t.primary : t.muted} />
            </View>
            <Text style={{ fontSize: 11, color: on ? t.primary : t.muted, ...font(on ? 600 : 500) }}>{tr(tab.label)}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}
