/**
 * Export des stats › Statistiques (the player's own pages: Ta semaine, the other Analyse sections, Progression). Built
 * from the history those pages read (useInsightGames: the player's latest games, nobody else's), so rule 1 holds by
 * construction. Tables: games, champions, weeks; charts: win rate, CS/min and KDA week by week; cards: « Ma semaine »,
 * « Progression » (CS/min, win rate) and « Record de la période ».
 */
import type { InsightGame } from '../../statsInsights'
import type { BarSeries, CardSpec, Dataset, ExportLang, ExportSource, Kpi } from '../types'
import { delta, num, pct, shortDate, weekStart } from '../fmt'
import type { Tr } from './collective'

export interface PersonalInput {
  games: InsightGame[]
  name: string
  role?: string | null
  rank?: string | null
  champName: (key: string) => string
  /** epoch ms of « now » (tests). */
  now?: number
}

const DAY = 86_400_000
const mins = (g: InsightGame) => Math.max(g.duration / 60, 1)
const kdaOf = (gs: InsightGame[]) => { const k = gs.reduce((s, g) => s + g.kills, 0); const d = gs.reduce((s, g) => s + g.deaths, 0); const a = gs.reduce((s, g) => s + g.assists, 0); return gs.length ? (d > 0 ? (k + a) / d : k + a) : null }
const mean = (gs: InsightGame[], f: (g: InsightGame) => number) => (gs.length ? gs.reduce((s, g) => s + f(g), 0) / gs.length : null)
const wr = (gs: InsightGame[]) => (gs.length ? (gs.filter((g) => g.win).length / gs.length) * 100 : null)
const at = (g: InsightGame) => new Date(g.gameEndAt).getTime()

export function buildPersonalSource(input: PersonalInput, tr: Tr, lang: ExportLang): ExportSource {
  const now = input.now ?? Date.now()
  const games = [...input.games].filter((g) => Number.isFinite(at(g))).sort((a, b) => at(b) - at(a))
  const L = (k: string) => tr(`statsExport.col.${k}`)
  const week = games.filter((g) => at(g) > now - 7 * DAY)
  const before = games.filter((g) => at(g) <= now - 7 * DAY && at(g) > now - 14 * DAY)
  const cur = week.length ? week : games
  const prevSet = week.length ? before : []

  const kpis: Kpi[] = [
    { label: tr('statsExport.kpi.winRate'), value: pct(wr(cur), lang), sub: `${cur.filter((g) => g.win).length} ${tr('statsExport.short.w')} – ${cur.filter((g) => !g.win).length} ${tr('statsExport.short.l')}`, delta: delta(wr(cur), wr(prevSet), 0, lang, ' pts') },
    { label: tr('statsExport.kpi.kda'), value: num(kdaOf(cur), 2, lang), delta: delta(kdaOf(cur), kdaOf(prevSet), 1, lang) },
    { label: tr('statsExport.short.csMin'), value: num(mean(cur, (g) => g.cs / mins(g)), 1, lang), delta: delta(mean(cur, (g) => g.cs / mins(g)), mean(prevSet, (g) => g.cs / mins(g)), 1, lang) },
    { label: tr('statsExport.short.visionMin'), value: num(mean(cur, (g) => g.visionScore / mins(g)), 1, lang), delta: delta(mean(cur, (g) => g.visionScore / mins(g)), mean(prevSet, (g) => g.visionScore / mins(g)), 1, lang) },
    { label: tr('statsExport.kpi.games'), value: num(cur.length, 0, lang) },
  ]

  const gamesSet: Dataset = {
    id: 'games', label: tr('statsExport.set.myGames'), grain: tr('statsExport.grain.game'),
    columns: [
      { key: 'date', label: L('date'), kind: 'date' }, { key: 'champion', label: L('champion'), kind: 'text' }, { key: 'win', label: L('win'), kind: 'bool' },
      { key: 'kills', label: L('kills'), kind: 'int' }, { key: 'deaths', label: L('deaths'), kind: 'int' }, { key: 'assists', label: L('assists'), kind: 'int' }, { key: 'kda', label: L('kda'), kind: 'num2' },
      { key: 'cs', label: L('cs'), kind: 'int' }, { key: 'csPerMin', label: L('csPerMin'), kind: 'num1' }, { key: 'visionScore', label: L('visionScore'), kind: 'int' }, { key: 'visionPerMin', label: L('visionPerMin'), kind: 'num2' },
      { key: 'duration', label: L('durationSec'), kind: 'duration' },
    ],
    rows: games.map((g) => ({
      date: g.gameEndAt, champion: input.champName(g.champion), win: g.win, kills: g.kills, deaths: g.deaths, assists: g.assists,
      kda: g.deaths > 0 ? (g.kills + g.assists) / g.deaths : g.kills + g.assists, cs: g.cs, csPerMin: g.cs / mins(g), visionScore: g.visionScore, visionPerMin: g.visionScore / mins(g), duration: g.duration,
    })),
  }

  const byChamp = new Map<string, InsightGame[]>()
  for (const g of games) if (g.champion) byChamp.set(g.champion, [...(byChamp.get(g.champion) ?? []), g])
  const champRows = [...byChamp.entries()].sort((a, b) => b[1].length - a[1].length)
  const champSet: Dataset = {
    id: 'champions', label: tr('statsExport.set.champions'), grain: tr('statsExport.grain.champion'),
    columns: [{ key: 'champion', label: L('champion'), kind: 'text' }, { key: 'games', label: L('games'), kind: 'int' }, { key: 'wins', label: L('wins'), kind: 'int' }, { key: 'winRate', label: L('winRate'), kind: 'pct' }, { key: 'kda', label: L('kda'), kind: 'num2' }, { key: 'csPerMin', label: L('csPerMin'), kind: 'num1' }, { key: 'deaths', label: L('deaths'), kind: 'num1' }],
    rows: champRows.map(([k, gs]) => ({ champion: input.champName(k), games: gs.length, wins: gs.filter((g) => g.win).length, winRate: wr(gs), kda: kdaOf(gs), csPerMin: mean(gs, (g) => g.cs / mins(g)), deaths: mean(gs, (g) => g.deaths) })),
  }

  const byWeek = new Map<number, InsightGame[]>()
  for (const g of games) { const k = weekStart(at(g)); byWeek.set(k, [...(byWeek.get(k) ?? []), g]) }
  const weekList = [...byWeek.entries()].sort(([a], [b]) => a - b)
  const weekSet: Dataset = {
    id: 'weeks', label: tr('statsExport.set.weeks'), grain: tr('statsExport.grain.week'),
    columns: [{ key: 'week', label: L('week'), kind: 'date' }, { key: 'games', label: L('games'), kind: 'int' }, { key: 'wins', label: L('wins'), kind: 'int' }, { key: 'winRate', label: L('winRate'), kind: 'pct' }, { key: 'kda', label: L('kda'), kind: 'num2' }, { key: 'csPerMin', label: L('csPerMin'), kind: 'num1' }, { key: 'visionPerMin', label: L('visionPerMin'), kind: 'num2' }, { key: 'deaths', label: L('deaths'), kind: 'num1' }],
    rows: weekList.map(([k, gs]) => ({ week: new Date(k).toISOString(), games: gs.length, wins: gs.filter((g) => g.win).length, winRate: wr(gs), kda: kdaOf(gs), csPerMin: mean(gs, (g) => g.cs / mins(g)), visionPerMin: mean(gs, (g) => g.visionScore / mins(g)), deaths: mean(gs, (g) => g.deaths) })),
  }

  const last = weekList.slice(-6)
  const series = (id: string, title: string, f: (gs: InsightGame[]) => number | null, digits: number, isPct: boolean, min?: number): BarSeries => {
    const vals = last.map(([, gs]) => f(gs)).filter((v): v is number => v != null)
    const lo = min ?? (vals.length ? Math.max(0, Math.floor(Math.min(...vals) * 0.7)) : 0)
    return {
      id, title, min: lo, max: isPct ? 100 : undefined, highlightLast: true,
      caption: isPct ? tr('statsExport.chart.scale100') : tr('statsExport.chart.axisFrom', { v: num(lo, 1, lang), count: last.reduce((s, [, gs]) => s + gs.length, 0) }),
      points: last.map(([k, gs]) => { const v = f(gs); return { label: shortDate(k, lang), value: v, text: v == null ? '—' : isPct ? pct(v, lang) : num(v, digits, lang), note: `(${gs.length})` } }),
    }
  }
  const charts = last.length ? [
    series('wr-weeks', tr('statsExport.chart.wrWeeks'), wr, 0, true, 0),
    series('cs-weeks', tr('statsExport.chart.csWeeks'), (gs) => mean(gs, (g) => g.cs / mins(g)), 1, false),
    series('kda-weeks', tr('statsExport.chart.kdaWeeks'), kdaOf, 1, false, 0),
  ] : []

  const role = input.role ?? undefined
  const sub = [role, input.rank].filter(Boolean).join(' · ')
  const topChamps = [...new Map(cur.map((g) => [g.champion, cur.filter((x) => x.champion === g.champion)])).entries()].sort((a, b) => b[1].length - a[1].length).slice(0, 3)
  const kicker = week.length ? tr('statsExport.card.weekKicker', { from: shortDate(now - 6 * DAY, lang), to: shortDate(now, lang) }) : tr('statsExport.card.lastGames', { count: cur.length })
  const cards: CardSpec[] = []
  if (cur.length) {
    cards.push({
      id: 'week', label: tr('statsExport.card.myWeek'), kicker, title: input.name, titleSub: sub || undefined, role,
      hero: { value: pct(wr(cur), lang), label: tr('statsExport.kpi.winRate'), sub: `${tr('statsExport.card.games', { count: cur.length })} · ${kpis[0].sub}`, delta: kpis[0].delta ? { ...kpis[0].delta, text: tr('statsExport.card.vsBefore', { d: kpis[0].delta.text }) } : null },
      kpis: kpis.slice(1, 4),
      champions: topChamps.map(([k, gs]) => ({ key: k, name: input.champName(k), line: `${tr('statsExport.card.games', { count: gs.length })} · ${pct(wr(gs), lang)}` })),
      strip: [...cur].reverse().map((g) => g.win).slice(-15),
      foot: '',
    })
  }
  for (const ch of charts) {
    const pts = ch.points.filter((p) => p.value != null)
    if (pts.length < 2) continue
    const unit = ch.id === 'wr-weeks' ? ' pts' : ''
    const digits = ch.id === 'wr-weeks' ? 0 : 1
    cards.push({
      id: `progress-${ch.id}`, label: `${tr('statsExport.card.progress')} · ${ch.title}`, kicker: `${tr('statsExport.card.progressKicker')} · ${input.name}`, title: ch.title,
      hero: { value: pts[pts.length - 1].text ?? '', label: '', sub: pts[0].text, delta: delta(pts[pts.length - 1].value, pts[0].value, digits, lang, unit) },
      bars: ch, foot: topChamps.map(([k]) => input.champName(k)).join(', '),
    })
  }
  const record = [...games].sort((a, b) => (b.deaths > 0 ? (b.kills + b.assists) / b.deaths : b.kills + b.assists + 1) - (a.deaths > 0 ? (a.kills + a.assists) / a.deaths : a.kills + a.assists + 1))[0]
  if (record) {
    cards.push({
      id: 'record', label: tr('statsExport.card.record'), kicker: tr('statsExport.card.recordKicker', { count: games.length }), title: input.name, titleSub: input.champName(record.champion), role,
      hero: { value: `${record.kills}/${record.deaths}/${record.assists}`, label: tr('statsExport.kpi.kda'), sub: `${input.champName(record.champion)} · ${shortDate(record.gameEndAt, lang)}` },
      kpis: [
        { label: tr('statsExport.kpi.kda'), value: num(record.deaths > 0 ? (record.kills + record.assists) / record.deaths : record.kills + record.assists, 1, lang) },
        { label: tr('statsExport.short.csMin'), value: num(record.cs / mins(record), 1, lang) },
        { label: tr('statsExport.short.visionMin'), value: num(record.visionScore / mins(record), 1, lang) },
        { label: tr('statsExport.col.durationSec'), value: `${Math.floor(record.duration / 60)}:${String(Math.round(record.duration % 60)).padStart(2, '0')}` },
      ],
      champions: [{ key: record.champion, name: input.champName(record.champion), line: record.win ? tr('statsExport.card.win') : tr('statsExport.card.loss') }],
      foot: '',
    })
  }

  return {
    screen: 'personal', title: tr('statsExport.title.personal'), subtitle: tr('statsExport.card.lastGames', { count: games.length }),
    subject: { kind: 'player', name: input.name }, period: tr('statsExport.card.lastGames', { count: games.length }),
    filters: [{ label: tr('statsExport.filter.games'), value: tr('statsExport.filter.latest', { count: games.length }) }],
    kpis, datasets: [gamesSet, champSet, weekSet], charts, cards,
    captionFacts: [
      cur.length ? tr('statsExport.caption.myWr', { wr: pct(wr(cur), lang), count: cur.length }) : '',
      kpis[2].delta?.up ? tr('statsExport.caption.csUp', { v: kpis[2].value }) : '',
    ],
  }
}
