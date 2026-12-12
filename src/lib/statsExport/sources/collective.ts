/**
 * Export des stats › Stats collectives. Built ONLY from the view the page already computed (ViewStats: the players'
 * rows, the weeks, the games the shared filters keep), so the export carries exactly what the person may see there
 * (rule 1). Four tables for the analysts (players, games, champions, weeks), three charts, and the cards « Équipe »,
 * « Progression » and one per player.
 * Transformative only: per-game rows hold what Ascend computed (result, side, objectives taken, gold gap at 10 / 15),
 * never the match itself; no Riot ID of an opponent (the opponent column is the team name the staff typed or imported).
 */
import type { SynergyPlayerStats } from '../../synergyStats'
import { teamTotals, type ViewStats } from '../../collectiveStatsView'
import type { TeamGameRecord } from '../../teamRecapCore'
import type { BarSeries, CardSpec, Column, Dataset, ExportLang, ExportSource, Kpi } from '../types'
import { delta, num, pct, roleWord, shortDate, weekStart } from '../fmt'

export type Tr = (key: string, opts?: Record<string, unknown>) => string

export interface CollectiveInput {
  stats: ViewStats
  teamName: string
  teamTag?: string
  /** The filter bar as words (source, period, threshold, players). */
  filters: Array<{ label: string; value: string }>
  period: string
  exportedBy?: string
  champName: (key: string) => string
}

type Player = SynergyPlayerStats & { visionPerMin?: number | null; guestId?: string | null }

const c = (key: string, label: string, kind: Column['kind'], opponent = false): Column => ({ key, label, kind, ...(opponent ? { opponent } : {}) })

function playersSet(players: Player[], tr: Tr): Dataset {
  const L = (k: string) => tr(`statsExport.col.${k}`)
  return {
    id: 'players', label: tr('statsExport.set.players'), grain: tr('statsExport.grain.player'),
    columns: [
      c('player', L('player'), 'text'), c('role', L('role'), 'text'), c('games', L('games'), 'int'), c('wins', L('wins'), 'int'), c('winRate', L('winRate'), 'pct'),
      c('kills', L('kills'), 'num1'), c('deaths', L('deaths'), 'num1'), c('assists', L('assists'), 'num1'), c('kda', L('kda'), 'num2'),
      c('cs', L('cs'), 'num1'), c('csPerMin', L('csPerMin'), 'num1'), c('gold', L('gold'), 'int'), c('goldPerMin', L('goldPerMin'), 'int'), c('xpPerMin', L('xpPerMin'), 'int'),
      c('damage', L('damage'), 'int'), c('damagePerMin', L('damagePerMin'), 'int'), c('damageTaken', L('damageTaken'), 'int'), c('damagePerGold', L('damagePerGold'), 'num2'),
      c('kpPct', L('kpPct'), 'pct'), c('goldPct', L('goldPct'), 'pct'), c('damagePct', L('damagePct'), 'pct'), c('damageTakenPct', L('damageTakenPct'), 'pct'), c('visionPct', L('visionPct'), 'pct'), c('ccPct', L('ccPct'), 'pct'),
      c('visionScore', L('visionScore'), 'num1'), c('wardsPlaced', L('wardsPlaced'), 'num1'), c('wardsKilled', L('wardsKilled'), 'num1'), c('controlWards', L('controlWards'), 'num1'), c('ccTime', L('ccTime'), 'num1'),
    ],
    rows: players.map((p) => ({
      player: p.displayName, role: roleWord(p.role), games: p.gamesPlayed, wins: p.wins, winRate: p.winRate,
      kills: p.averages.kills, deaths: p.averages.deaths, assists: p.averages.assists, kda: p.averages.kda,
      cs: p.averages.cs, csPerMin: p.averages.csPerMin, gold: p.averages.gold, goldPerMin: p.averages.goldPerMin, xpPerMin: p.averages.xpPerMin,
      damage: p.averages.damage, damagePerMin: p.averages.damagePerMin, damageTaken: p.averages.damageTaken, damagePerGold: p.averages.damagePerGold,
      kpPct: p.shares.kpPct, goldPct: p.shares.goldPct, damagePct: p.shares.damagePct, damageTakenPct: p.shares.damageTakenPct, visionPct: p.shares.visionPct, ccPct: p.shares.ccPct,
      visionScore: p.averages.visionScore, wardsPlaced: p.averages.wardsPlaced, wardsKilled: p.averages.wardsKilled, controlWards: p.averages.controlWards, ccTime: p.averages.ccTime,
    })),
  }
}

const countOf = (g: TeamGameRecord, kind: string, ours: boolean) => g.events.filter((e) => e.kind === kind && e.ours === ours).reduce((s, e) => s + (kind === 'grubs' ? e.count ?? 1 : 1), 0)

function gamesSet(games: TeamGameRecord[], nameOf: (id: string) => string, tr: Tr): Dataset {
  const L = (k: string) => tr(`statsExport.col.${k}`)
  return {
    id: 'games', label: tr('statsExport.set.games'), grain: tr('statsExport.grain.game'),
    columns: [
      c('date', L('date'), 'date'), c('source', L('source'), 'text'), c('opponent', L('opponent'), 'text', true), c('side', L('side'), 'text'), c('win', L('win'), 'bool'),
      c('duration', L('durationSec'), 'duration'), c('players', L('players'), 'text'),
      c('firstBlood', L('firstBlood'), 'bool'), c('dragons', L('dragons'), 'int'), c('dragonsThem', L('dragonsThem'), 'int'), c('grubs', L('grubs'), 'int'), c('heralds', L('heralds'), 'int'),
      c('barons', L('barons'), 'int'), c('towers', L('towers'), 'int'), c('towersThem', L('towersThem'), 'int'), c('goldDiff10', L('goldDiff10'), 'int'), c('goldDiff15', L('goldDiff15'), 'int'),
    ],
    rows: games.map((g) => {
      const tl = g.hasTimeline
      return {
        date: g.playedAt ? new Date(g.playedAt).toISOString() : null, source: tr(`statsExport.source.${g.source}`), opponent: g.opponentName, side: tr(`statsExport.side.${g.side}`), win: g.win,
        duration: g.durationSec, players: g.roster.map((r) => `${nameOf(r.memberId)} (${roleWord(r.role)})`).join(', '),
        firstBlood: tl ? g.events.some((e) => e.kind === 'firstBlood' && e.ours) : null,
        dragons: tl ? countOf(g, 'dragon', true) : null, dragonsThem: tl ? countOf(g, 'dragon', false) : null, grubs: tl ? countOf(g, 'grubs', true) : null,
        heralds: tl ? countOf(g, 'herald', true) : null, barons: tl ? countOf(g, 'baron', true) : null,
        towers: tl ? countOf(g, 'tower', true) : null, towersThem: tl ? countOf(g, 'tower', false) : null,
        goldDiff10: tl && g.goldDiff.length > 10 ? g.goldDiff[10] : null, goldDiff15: tl && g.goldDiff.length > 15 ? g.goldDiff[15] : null,
      }
    }),
  }
}

function championsSet(players: Player[], champName: (k: string) => string, tr: Tr): Dataset {
  const L = (k: string) => tr(`statsExport.col.${k}`)
  return {
    id: 'champions', label: tr('statsExport.set.champions'), grain: tr('statsExport.grain.playerChampion'),
    columns: [c('player', L('player'), 'text'), c('role', L('role'), 'text'), c('champion', L('champion'), 'text'), c('games', L('games'), 'int'), c('wins', L('wins'), 'int'), c('winRate', L('winRate'), 'pct')],
    rows: players.flatMap((p) => p.byChampion.map((b) => ({ player: p.displayName, role: roleWord(p.role), champion: champName(b.championKey), games: b.games, wins: b.wins, winRate: b.winRate }))),
  }
}

function weeksSet(stats: ViewStats, tr: Tr): Dataset {
  const L = (k: string) => tr(`statsExport.col.${k}`)
  const team = stats.weekly?.team ?? []
  const rows = [
    ...team.map((w) => ({ week: w.weekStart, player: tr('statsExport.teamRow'), games: w.games, wins: w.wins, winRate: w.games ? (w.wins / w.games) * 100 : null, kda: w.kda ?? null, goldPerMin: w.goldPerMin ?? null, visionScore: w.visionScore ?? null })),
    ...stats.players.flatMap((p) => (stats.weekly?.players?.[p.memberId] ?? []).map((w) => ({ week: w.weekStart, player: p.displayName, games: w.games, wins: w.wins, winRate: w.games ? (w.wins / w.games) * 100 : null, kda: w.kda ?? null, goldPerMin: w.goldPerMin ?? null, visionScore: w.visionScore ?? null }))),
  ]
  return {
    id: 'weeks', label: tr('statsExport.set.weeks'), grain: tr('statsExport.grain.week'),
    columns: [c('week', L('week'), 'date'), c('player', L('player'), 'text'), c('games', L('games'), 'int'), c('wins', L('wins'), 'int'), c('winRate', L('winRate'), 'pct'), c('kda', L('kda'), 'num2'), c('goldPerMin', L('goldPerMin'), 'int'), c('visionScore', L('visionScore'), 'num1')],
    rows,
  }
}

/** Win rate per bucket of games (source, side), with the count as a note. */
function wrBars(id: string, title: string, groups: Array<{ label: string; games: TeamGameRecord[] }>, lang: ExportLang, caption: string): BarSeries {
  return {
    id, title, min: 0, max: 100, highlightLast: false, caption,
    points: groups.filter((g) => g.games.length > 0).map((g) => { const v = (g.games.filter((x) => x.win).length / g.games.length) * 100; return { label: g.label, value: v, text: pct(v, lang), note: `(${g.games.length})` } }),
  }
}

export function buildCollectiveSource(input: CollectiveInput, tr: Tr, lang: ExportLang): ExportSource {
  const { stats } = input
  const players = [...stats.players].sort((a, b) => b.gamesPlayed - a.gamesPlayed)
  const members = players.filter((p) => !p.guestId)
  const games = stats.games ?? []
  const names = new Map(players.map((p) => [p.memberId, p.displayName]))
  const nameOf = (id: string) => names.get(id) ?? '?'
  const tk = stats.teamKpis ?? null
  const prev = stats.previousKpis ?? null
  const matchCount = stats.matchCount
  // The page's own fallback when the backend sent no team KPIs: the team row of the counted players (collectiveStatsView).
  const totals = members.length ? teamTotals(members, matchCount, stats.team?.wins ?? null) : null
  const winRate = tk?.winRate ?? totals?.winRate ?? null
  const kda = tk?.kda ?? totals?.kda ?? null
  const gpm = tk?.goldPerMin ?? totals?.goldPerMin ?? null
  const vision = tk?.visionPerGame ?? totals?.visionScore ?? null

  const kpis: Kpi[] = [
    { label: tr('statsExport.kpi.winRate'), value: pct(winRate, lang), sub: tk ? `${tk.wins} ${tr('statsExport.short.w')} – ${tk.losses} ${tr('statsExport.short.l')}` : undefined, delta: delta(winRate, prev?.winRate, 0, lang, ' pts') },
    { label: tr('statsExport.kpi.games'), value: num(matchCount, 0, lang) },
    { label: tr('statsExport.kpi.kda'), value: num(kda, 1, lang), delta: delta(kda, prev?.kda, 1, lang) },
    { label: tr('statsExport.kpi.goldPerMin'), value: num(gpm, 0, lang), delta: delta(gpm, prev?.goldPerMin, 0, lang) },
    { label: tr('statsExport.kpi.vision'), value: num(vision, 1, lang), delta: delta(vision, prev?.visionPerGame, 1, lang) },
  ]

  // Charts: week by week, by source, by side (the games the filters keep).
  const weeks = (stats.weekly?.team ?? []).filter((w) => w.games > 0).slice(-8)
  const charts: BarSeries[] = []
  if (weeks.length) charts.push({ id: 'wr-weeks', title: tr('statsExport.chart.wrWeeks'), min: 0, max: 100, highlightLast: true, caption: tr('statsExport.chart.scale100'), points: weeks.map((w) => { const v = (w.wins / w.games) * 100; return { label: shortDate(w.weekStart, lang), value: v, text: pct(v, lang), note: `(${w.games})` } }) })
  if (games.length) {
    charts.push(wrBars('wr-source', tr('statsExport.chart.wrSource'), (['flex', 'scrim', 'tournament'] as const).map((s) => ({ label: tr(`statsExport.source.${s}`), games: games.filter((g) => g.source === s) })), lang, tr('statsExport.chart.scale100')))
    charts.push(wrBars('wr-side', tr('statsExport.chart.wrSide'), (['blue', 'red'] as const).map((s) => ({ label: tr(`statsExport.side.${s}`), games: games.filter((g) => g.side === s) })), lang, tr('statsExport.chart.scale100')))
    // Week by week from the games themselves when the backend sent no weekly series.
    if (!weeks.length) {
      const by = new Map<number, TeamGameRecord[]>()
      for (const g of games) if (g.playedAt) { const k = weekStart(g.playedAt); by.set(k, [...(by.get(k) ?? []), g]) }
      const list = [...by.entries()].sort(([a], [b]) => a - b).slice(-8)
      if (list.length) charts.unshift({ id: 'wr-weeks', title: tr('statsExport.chart.wrWeeks'), min: 0, max: 100, highlightLast: true, caption: tr('statsExport.chart.scale100'), points: list.map(([k, gs]) => { const v = (gs.filter((g) => g.win).length / gs.length) * 100; return { label: shortDate(k, lang), value: v, text: pct(v, lang), note: `(${gs.length})` } }) })
    }
  }

  // Cards.
  const five = members.slice(0, 5)
  const colBest = (vals: number[], higher = true) => { const v = higher ? Math.max(...vals) : Math.min(...vals); return vals.indexOf(v) }
  const tableRows = five.map((p) => ({ name: p.displayName, sub: roleWord(p.role), role: p.role, cells: [num(p.averages.kda, 2, lang), pct(p.shares.kpPct, lang), num(p.averages.damagePerMin, 0, lang), num(p.averages.csPerMin, 1, lang)], best: [] as number[] }))
  if (five.length > 1) {
    const cols = [five.map((p) => p.averages.kda), five.map((p) => p.shares.kpPct), five.map((p) => p.averages.damagePerMin), five.map((p) => p.averages.csPerMin)]
    cols.forEach((vals, ci) => { const i = colBest(vals); if (i >= 0) tableRows[i].best.push(ci) })
  }
  const bySource = games.length ? (['flex', 'scrim', 'tournament'] as const).filter((s) => games.some((g) => g.source === s)).map((s) => tr(`statsExport.source.${s}`)).join(', ') : ''
  const cards: CardSpec[] = [{
    id: 'team', label: tr('statsExport.card.team'), kicker: `${tr('statsExport.card.teamKicker')} · ${input.period}`, title: input.teamName.toLocaleUpperCase(), tag: input.teamTag,
    hero: { value: pct(winRate, lang), label: tr('statsExport.kpi.winRate'), sub: tr('statsExport.card.gamesTogether', { count: matchCount }), delta: kpis[0].delta },
    kpis: [kpis[2], kpis[3], kpis[4], kpis[1]],
    table: five.length ? { columns: [tr('statsExport.col.player'), tr('statsExport.col.kda'), tr('statsExport.short.kp'), tr('statsExport.short.dmgMin'), tr('statsExport.short.csMin')], rows: tableRows } : undefined,
    foot: five.length > 1 ? tr('statsExport.card.bestFoot') : bySource,
  }]
  const wr = charts.find((x) => x.id === 'wr-weeks')
  if (wr && wr.points.length >= 2) {
    const a = wr.points[0].value
    const b = wr.points[wr.points.length - 1].value
    cards.push({ id: 'weeks', label: tr('statsExport.card.progress'), kicker: `${tr('statsExport.card.progressKicker')} · ${input.teamName}`, title: tr('statsExport.chart.wrWeeks'), hero: { value: pct(b, lang), label: '', sub: pct(a, lang), delta: delta(b, a, 0, lang, ' pts') }, bars: wr, foot: bySource })
  }
  for (const p of five) {
    const champs = [...p.byChampion].sort((x, y) => y.games - x.games).slice(0, 3)
    cards.push({
      id: `player-${p.memberId}`, label: `${tr('statsExport.card.player')} · ${p.displayName}`, kicker: `${input.teamName} · ${input.period}`, title: p.displayName, titleSub: roleWord(p.role), role: p.role,
      hero: { value: pct(p.winRate, lang), label: tr('statsExport.kpi.winRate'), sub: tr('statsExport.card.games', { count: p.gamesPlayed }) },
      kpis: [
        { label: tr('statsExport.kpi.kda'), value: num(p.averages.kda, 2, lang) }, { label: tr('statsExport.short.csMin'), value: num(p.averages.csPerMin, 1, lang) },
        { label: tr('statsExport.short.kp'), value: pct(p.shares.kpPct, lang) }, { label: tr('statsExport.short.dmgMin'), value: num(p.averages.damagePerMin, 0, lang) },
        { label: tr('statsExport.kpi.vision'), value: num(p.averages.visionScore, 1, lang) }, { label: tr('statsExport.col.goldPerMin'), value: num(p.averages.goldPerMin, 0, lang) },
      ],
      champions: champs.map((b) => ({ key: b.championKey, name: input.champName(b.championKey), line: `${tr('statsExport.card.games', { count: b.games })} · ${pct(b.winRate, lang)}` })),
      foot: input.teamName,
    })
  }

  const best = five.length ? [...five].sort((a, b) => b.averages.kda - a.averages.kda)[0] : null
  return {
    screen: 'collective', title: tr('statsExport.title.collective'),
    subject: { kind: 'team', name: input.teamName, tag: input.teamTag }, period: input.period, filters: input.filters, kpis,
    datasets: [playersSet(players, tr), gamesSet(games, nameOf, tr), championsSet(players, input.champName, tr), weeksSet(stats, tr)].filter((d) => d.id !== 'games' || games.length > 0),
    charts, cards, exportedBy: input.exportedBy,
    captionFacts: [
      winRate != null ? tr('statsExport.caption.teamWr', { wr: pct(winRate, lang), count: matchCount }) : '',
      best ? tr('statsExport.caption.bestKda', { name: best.displayName, kda: num(best.averages.kda, 2, lang) }) : '',
    ],
  }
}
