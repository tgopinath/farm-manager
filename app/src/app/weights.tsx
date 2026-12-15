import { View } from 'react-native'
import { router, Stack } from 'expo-router'
import { Badge, Empty, List, ListRow, Panel, Row, Screen, SpeciesIcon, T } from '../components/ui'
import { useCollection } from '../lib/hooks'
import { tr } from '../lib/i18n'
import { niceDate } from '../lib/theme'
import { dailyGainGrams, recentGainGrams, weightHistory } from '../lib/weight'

/** Weight-gain report: every animal weighed at least twice, fastest growers first. */
export default function Weights() {
  const animals = useCollection('animals')
  const health = useCollection('health')
  const rows = animals.data
    .filter((a) => a.status !== 'sold' && a.status !== 'dead')
    .map((a) => {
      const pts = weightHistory(health.data, a.id)
      return { a, pts, avg: dailyGainGrams(pts), recent: recentGainGrams(pts) }
    })
  const ranked = rows.filter((r) => r.avg != null).sort((x, y) => (y.avg ?? 0) - (x.avg ?? 0))
  const once = rows.filter((r) => r.pts.length === 1)

  return (
    <Screen max={760} refreshing={health.loading} onRefresh={() => { animals.refresh(); health.refresh() }}>
      <Stack.Screen options={{ title: tr('Weight gain') }} />
      <T muted size={13.5} style={{ marginBottom: 14 }}>{tr('Average daily gain between the first and last weighing. Weigh every 2 to 4 weeks to see who is growing well.')}</T>
      {!health.loading && ranked.length === 0 ? (
        <Empty icon="trending-up-outline" title={tr('Not enough weighings yet')} detail={tr('Weigh an animal twice to see its daily gain. Open an animal and tap Add weight.')} />
      ) : null}
      {ranked.length ? (
        <Panel title={tr('Daily gain')} subtitle={tr('Grams a day')}>
          <List bare>
            {ranked.map(({ a, pts, avg, recent }) => {
              const slowing = recent != null && avg != null && recent < avg * 0.6
              return (
                <ListRow key={a.id} onPress={() => router.push(`/animal/${a.id}`)}>
                  <Row gap={10} wrap={false}>
                    <SpeciesIcon species={a.species} size={16} boxed={30} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <T weight={500} numberOfLines={1}>{a.name || a.tag || tr('Unnamed')}</T>
                      <T faint size={12} numberOfLines={1}>
                        {tr('{a} kg to {b} kg', { a: pts[0].kg, b: pts[pts.length - 1].kg })} · {niceDate(pts[pts.length - 1].date)}
                      </T>
                    </View>
                    {slowing ? <Badge label={tr('Slowing')} tone="warn" /> : (avg ?? 0) < 0 ? <Badge label={tr('Losing weight')} tone="danger" /> : null}
                    <View style={{ alignItems: 'flex-end', width: 84 }}>
                      <T num weight={600}>{(avg ?? 0) > 0 ? '+' : ''}{avg} g</T>
                      {recent != null && pts.length > 2 ? <T faint size={11.5} num>{tr('latest {n} g', { n: recent })}</T> : null}
                    </View>
                  </Row>
                </ListRow>
              )
            })}
          </List>
        </Panel>
      ) : null}
      {once.length ? (
        <Panel title={tr('Weighed once')} subtitle={tr('Weigh again to see the gain')}>
          <List bare>
            {once.map(({ a, pts }) => (
              <ListRow key={a.id} onPress={() => router.push({ pathname: '/weigh', params: { animalId: a.id } })}>
                <Row gap={10} wrap={false}>
                  <T style={{ flex: 1 }} numberOfLines={1}>{a.name || a.tag || tr('Unnamed')}</T>
                  <T muted num>{pts[0].kg} kg · {niceDate(pts[0].date)}</T>
                </Row>
              </ListRow>
            ))}
          </List>
        </Panel>
      ) : null}
    </Screen>
  )
}
