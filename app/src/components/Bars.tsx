/**
 * A small bar chart drawn with plain views, so it looks the same on phones and
 * the web without a charting library. Used for milk per day and weight over time.
 */
import { View } from 'react-native'
import { T } from './ui'
import { useTheme } from '../lib/theme'

export type Bar = { key: string; value: number; label?: string; a11y: string }

export function Bars({ data, height = 96, unit = '', showValues = false, labelEvery = 1 }: {
  data: Bar[]; height?: number; unit?: string; showValues?: boolean; labelEvery?: number
}) {
  const t = useTheme()
  const max = Math.max(...data.map((d) => d.value), 0.0001)
  const top = height - (showValues ? 16 : 0)
  return (
    <View accessibilityRole="image" accessibilityLabel={data.map((d) => d.a11y).join(', ')}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: data.length > 20 ? 2 : 4, height }}>
        {data.map((d, i) => (
          <View key={d.key} style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end', height }}>
            {showValues && d.value > 0 ? <T faint size={10.5} num numberOfLines={1}>{d.value}{unit}</T> : null}
            <View
              style={{
                width: '78%', maxWidth: 30, borderRadius: 3,
                height: d.value > 0 ? Math.max(3, (d.value / max) * top) : 2,
                backgroundColor: d.value > 0 ? (i === data.length - 1 ? t.primary : t.primary + 'B3') : t.border,
              }}
            />
          </View>
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: data.length > 20 ? 2 : 4, marginTop: 4 }}>
        {data.map((d, i) => (
          <View key={d.key} style={{ flex: 1, alignItems: 'center', overflow: 'visible' }}>
            {/* Labels may be wider than their bar; they overflow into the unlabelled neighbours. */}
            {d.label && (data.length - 1 - i) % labelEvery === 0 ? <T faint size={10.5} style={{ width: 56, textAlign: 'center' }}>{d.label}</T> : null}
          </View>
        ))}
      </View>
    </View>
  )
}

/** A short day label for chart axes: "3 Dec". */
export const shortDay = (iso: string) => {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00`)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
}
