/**
 * Export des stats › the other screens (inventory, notes/export-stats/README.md § 1). Each builder reads ONLY what its
 * screen already loaded (rule 1) and returns an ExportSource for the one shared menu. Pure: labels come from `tr`.
 *  - Profil (the player's own counters), fiche de partie (one game, Ascend's measures), fiche de session (the session's
 *    games), Rapport hebdo (per player), Suivi équipe (per player and KPI), Sessions d'équipe (one row per session),
 *  - Draft Sim › Stats: PLAYED games only (the journal's results); no preparation, no answers, no dossier (rule 2).
 */
import type { DetailedGameStats } from '../../ipc'
import type { ProfileStats } from '../../profile'
import type { TeamWeeklyReport } from '../../report'
import type { DraftStats } from '../../draftStatsCore'
import type { InsightGame } from '../../statsInsights'
import type { CardSpec, Cell, Column, Dataset, ExportLang, ExportSource, Kpi } from '../types'
import { num, pct, roleWord } from '../fmt'
import type { Tr } from './collective'
import { buildPersonalSource } from './personal'

const col = (key: string, label: string, kind: Column['kind'], opponent = false): Column => ({ key, label, kind, ...(opponent ? { opponent } : {}) })

/** A card from the screen's KPIs: the first one big, the next four in the strip. */
export function overviewCard(id: string, label: string, kicker: string, title: string, kpis: Kpi[], extra: Partial<CardSpec> = {}): CardSpec {
  const [first, ...rest] = kpis
  return { id, label, kicker, title, hero: first ? { value: first.value, label: first.label, sub: first.sub, delta: first.delta } : undefined, kpis: rest.slice(0, 4), ...extra }
}

// ── Profil ───────────────────────────────────────────────────────────────────────────────────────────────────────

export function buildProfileSource(s: ProfileStats, name: string, tr: Tr, lang: ExportLang): ExportSource {
  const P = (k: string) => tr(`statsExport.profile.${k}`)
  const keys = ['games', 'reviews', 'sessions', 'recordings', 'clips', 'mistakes', 'assessments', 'externalReviews', 'xp', 'streakDays'] as const
  const kpis: Kpi[] = keys.map((k) => ({ label: P(k), value: num(s[k], 0, lang) }))
  const since = s.memberSince ? new Date(s.memberSince).toLocaleDateString(lang === 'fr' ? 'fr-FR' : 'en-US', { month: 'short', year: 'numeric' }) : ''
  return {
    screen: 'personal', title: tr('statsExport.title.profile'), subject: { kind: 'player', name }, period: since ? tr('statsExport.profile.since', { d: since }) : '—',
    filters: [], kpis,
    datasets: [{ id: 'counters', label: tr('statsExport.set.counters'), grain: tr('statsExport.grain.counter'), columns: [col('measure', tr('statsExport.col.measure'), 'text'), col('value', tr('statsExport.col.value'), 'int')], rows: keys.map((k) => ({ measure: P(k), value: s[k] })) }],
    charts: [],
    cards: [overviewCard('profile', tr('statsExport.card.profile'), since ? tr('statsExport.profile.since', { d: since }) : 'Ascend', name, [kpis[0], kpis[1], kpis[2], kpis[4], kpis[9]], { foot: tr('statsExport.profile.foot') })],
    captionFacts: [tr('statsExport.caption.profile', { games: s.games, reviews: s.reviews })],
  }
}

// ── Fiche de partie ─────────────────────────────────────────────────────────────────────────────────────────────

/** « goldDiff15 » → « gold diff 15 »: the measure's key made readable (the analyst also gets the key in the JSON). */
const humanize = (k: string) => k.replace(/([a-z])([A-Z0-9])/g, '$1 $2').replace(/([0-9])([A-Za-z])/g, '$1 $2').toLowerCase()

export function buildMatchSource(d: DetailedGameStats, name: string, tr: Tr, lang: ExportLang, champName: (k: string) => string): ExportSource {
  const m = d.meta
  const mins = Math.max(m.duration / 60, 1)
  const groups = ['laning', 'economy', 'combat', 'objectives', 'vision', 'behavioral'] as const
  const rows: Array<Record<string, Cell>> = []
  for (const g of groups) {
    const obj = (d as unknown as Record<string, Record<string, unknown>>)[g] ?? {}
    for (const [k, v] of Object.entries(obj)) {
      if (v == null || typeof v === 'object') continue
      const n = typeof v === 'string' ? Number(v) : v
      rows.push({ group: tr(`statsExport.match.groups.${g}`), measure: humanize(k), key: `${g}.${k}`, value: typeof n === 'boolean' ? (n ? 1 : 0) : Number.isFinite(n as number) ? (n as number) : String(v) })
    }
  }
  const opp = d.opponent
  const vs: Array<Record<string, Cell>> = opp ? [
    ['kills', m.kills, opp.kills], ['deaths', m.deaths, opp.deaths], ['assists', m.assists, opp.assists], ['cs', m.cs, opp.cs],
    ['csPerMin', Number(d.economy.csPerMin), opp.csPerMin], ['goldPerMin', d.economy.goldPerMin, opp.goldPerMin], ['damagePerMin', d.combat.damagePerMin, opp.damagePerMin],
    ['visionScore', m.visionScore, opp.visionScore], ['kpPct', d.combat.killParticipation, opp.killParticipation],
  ].map(([k, a, b]) => ({ measure: tr(`statsExport.col.${k}`), me: a as number, opponent: b as number, diff: (a as number) - (b as number) })) : []
  const kda = m.deaths > 0 ? (m.kills + m.assists) / m.deaths : m.kills + m.assists
  const kpis: Kpi[] = [
    { label: tr('statsExport.kpi.kda'), value: `${m.kills}/${m.deaths}/${m.assists}`, sub: num(kda, 2, lang) },
    { label: tr('statsExport.short.csMin'), value: num(Number(d.economy.csPerMin), 1, lang) },
    { label: tr('statsExport.short.dmgMin'), value: num(d.combat.damagePerMin, 0, lang) },
    { label: tr('statsExport.short.kp'), value: pct(d.combat.killParticipation, lang) },
    { label: tr('statsExport.short.visionMin'), value: num(m.visionScore / mins, 1, lang) },
  ]
  const when = new Date(m.gameEndAt).toLocaleDateString(lang === 'fr' ? 'fr-FR' : 'en-US', { day: 'numeric', month: 'short' })
  return {
    screen: 'history', title: tr('statsExport.title.match'), subtitle: `${champName(m.champion)} · ${when}`, subject: { kind: 'player', name }, period: when,
    filters: [{ label: tr('statsExport.col.champion'), value: champName(m.champion) }, { label: tr('statsExport.col.role'), value: roleWord(m.role) }, { label: tr('statsExport.col.win'), value: m.win ? tr('statsExport.card.win') : tr('statsExport.card.loss') }],
    kpis,
    datasets: [
      { id: 'measures', label: tr('statsExport.set.measures'), grain: tr('statsExport.grain.measure'), columns: [col('group', tr('statsExport.col.group'), 'text'), col('measure', tr('statsExport.col.measure'), 'text'), col('key', tr('statsExport.col.key'), 'text'), col('value', tr('statsExport.col.value'), 'num2')], rows },
      ...(opp && vs.length ? [{ id: 'vsLane', label: tr('statsExport.set.vsLane', { champ: champName(opp.champion) }), grain: tr('statsExport.grain.measure'), columns: [col('measure', tr('statsExport.col.measure'), 'text'), col('me', name, 'num2'), col('opponent', champName(opp.champion), 'num2'), col('diff', tr('statsExport.col.diff'), 'num2')], rows: vs }] : []),
    ],
    charts: [],
    cards: [overviewCard('match', tr('statsExport.card.match'), `${m.win ? tr('statsExport.card.win') : tr('statsExport.card.loss')} · ${when}`, name, kpis, {
      titleSub: champName(m.champion), role: m.role, champions: [{ key: m.champion, name: champName(m.champion), line: `${roleWord(m.role)} · ${Math.floor(m.duration / 60)}:${String(Math.round(m.duration % 60)).padStart(2, '0')}` }], foot: '',
    })],
    captionFacts: [tr('statsExport.caption.match', { kda: `${m.kills}/${m.deaths}/${m.assists}`, champ: champName(m.champion) })],
  }
}

// ── Fiche de session (solo): the session's games, the same builder as Statistiques ─────────────────────────────

export function buildSessionSource(games: InsightGame[], name: string, sessionLabel: string, tr: Tr, lang: ExportLang, champName: (k: string) => string): ExportSource {
  const base = buildPersonalSource({ games, name, champName }, tr, lang)
  return { ...base, screen: 'sessionSheet', title: tr('statsExport.title.session'), subtitle: sessionLabel, period: sessionLabel, filters: [{ label: tr('statsExport.title.session'), value: sessionLabel }] }
}

// ── Rapport hebdo ───────────────────────────────────────────────────────────────────────────────────────────────

export function buildWeeklyReportSource(r: TeamWeeklyReport, groupName: string, periodLabel: string, mode: string, tr: Tr, lang: ExportLang): ExportSource {
  const C = (k: string) => tr(`statsExport.col.${k}`)
  const reviewed = r.players.reduce((s, p) => s + p.reviewsDone, 0)
  const games = r.players.reduce((s, p) => s + p.gamesPlayed, 0)
  const kpis: Kpi[] = [
    { label: tr('statsExport.kpi.winRate'), value: pct(r.avgWinrate, lang), sub: `${tr('statsExport.card.games', { count: r.totalGames })} · ${tr('statsExport.card.playersCount', { count: r.players.length })}` },
    { label: tr('statsExport.kpi.games'), value: num(r.totalGames, 0, lang) },
    { label: tr('statsExport.kpi.reviews'), value: `${reviewed}/${games}` },
    { label: tr('statsExport.kpi.objectives'), value: `${r.players.reduce((s, p) => s + p.objectivesCompleted, 0)}/${r.players.reduce((s, p) => s + p.objectivesAssigned, 0)}` },
  ]
  const players: Dataset = {
    id: 'players', label: tr('statsExport.set.players'), grain: tr('statsExport.grain.playerPeriod'),
    columns: [col('player', C('player'), 'text'), col('games', C('games'), 'int'), col('winRate', C('winRate'), 'pct'), col('reviewsDone', C('reviewsDone'), 'int'), col('reviewsPending', C('reviewsPending'), 'int'), col('mainMistake', C('mainMistake'), 'text'), col('mistakeNow', C('mistakeNow'), 'int'), col('mistakeBefore', C('mistakeBefore'), 'int'), col('objectivesDone', C('objectivesDone'), 'int'), col('objectivesSet', C('objectivesSet'), 'int')],
    rows: r.players.map((p) => { const top = p.mistakeTrends[0]; return { player: p.displayName, games: p.gamesPlayed, winRate: p.winrate, reviewsDone: p.reviewsDone, reviewsPending: p.reviewsPending, mainMistake: top?.label ?? null, mistakeNow: top?.thisWeek ?? null, mistakeBefore: top?.lastWeek ?? null, objectivesDone: p.objectivesCompleted, objectivesSet: p.objectivesAssigned } }),
  }
  const mistakes: Dataset = {
    id: 'mistakes', label: tr('statsExport.set.mistakes'), grain: tr('statsExport.grain.playerMistake'),
    columns: [col('player', C('player'), 'text'), col('mistake', C('mistake'), 'text'), col('now', C('mistakeNow'), 'int'), col('before', C('mistakeBefore'), 'int'), col('trend', C('trend'), 'text')],
    rows: r.players.flatMap((p) => p.mistakeTrends.map((m) => ({ player: p.displayName, mistake: m.label, now: m.thisWeek, before: m.lastWeek, trend: tr(`statsExport.trend.${m.direction}`) }))),
  }
  const recurring: Dataset[] = r.recurringMistakes?.length ? [{
    id: 'recurring', label: tr('statsExport.set.recurring'), grain: tr('statsExport.grain.mistake'),
    columns: [col('mistake', C('mistake'), 'text'), col('count', C('mistakeNow'), 'int'), col('before', C('mistakeBefore'), 'int'), col('players', C('playersCount'), 'int')],
    rows: r.recurringMistakes.map((m) => ({ mistake: m.label, count: m.count, before: m.previousCount, players: m.players })),
  }] : []
  const sorted = [...r.players].sort((a, b) => b.gamesPlayed - a.gamesPlayed).slice(0, 5)
  return {
    screen: 'weeklyReport', title: tr('statsExport.title.weekly'), subject: { kind: 'team', name: groupName }, period: periodLabel,
    filters: [{ label: tr('statsExport.filter.mode'), value: mode }, { label: tr('statsExport.filter.period'), value: periodLabel }],
    kpis, datasets: [players, mistakes, ...recurring],
    charts: sorted.length ? [{ id: 'games-player', title: tr('statsExport.chart.gamesPlayer'), min: 0, highlightLast: false, points: sorted.map((p) => ({ label: p.displayName, value: p.gamesPlayed, text: String(p.gamesPlayed) })) }] : [],
    cards: [overviewCard('weekly', tr('statsExport.card.weekly'), `${tr('statsExport.title.weekly')} · ${periodLabel}`, groupName.toLocaleUpperCase(), kpis, {
      table: { columns: [C('player'), C('games'), C('winRate'), tr('statsExport.kpi.reviews')], rows: sorted.map((p) => ({ name: p.displayName, cells: [String(p.gamesPlayed), pct(p.winrate, lang), `${p.reviewsDone}/${p.gamesPlayed}`] })) },
      foot: '',
    })],
    captionFacts: [tr('statsExport.caption.weekly', { games: r.totalGames, wr: pct(r.avgWinrate, lang) })],
  }
}

// ── Suivi équipe / Sessions d'équipe: a table the screen holds, with its KPIs ───────────────────────────────────

export interface TableInput {
  screen: ExportSource['screen']
  title: string
  subject: ExportSource['subject']
  period: string
  filters?: ExportSource['filters']
  kpis: Kpi[]
  datasets: Dataset[]
  cardLabel: string
}

export function buildTableSource(i: TableInput): ExportSource {
  return {
    screen: i.screen, title: i.title, subject: i.subject, period: i.period, filters: i.filters ?? [], kpis: i.kpis, datasets: i.datasets, charts: [],
    cards: i.kpis.length ? [overviewCard(`${i.screen}-card`, i.cardLabel, `${i.title} · ${i.period}`, i.subject.name.toLocaleUpperCase(), i.kpis, { tag: i.subject.tag })] : [],
  }
}

// ── Draft Sim › Stats (played games only) ───────────────────────────────────────────────────────────────────────

export function buildDraftStatsSource(s: DraftStats, groupName: string, filters: ExportSource['filters'], period: string, tr: Tr, lang: ExportLang, champName: (k: string) => string): ExportSource {
  const C = (k: string) => tr(`statsExport.col.${k}`)
  const p01 = (v: number | null | undefined) => (v == null ? null : v * 100)
  const sets: Dataset[] = [
    { id: 'ourPicks', label: tr('statsExport.draft.ourPicks'), grain: tr('statsExport.grain.champion'), columns: [col('champion', C('champion'), 'text'), col('games', C('games'), 'int'), col('pickRate', C('pickRate'), 'pct'), col('wins', C('wins'), 'int'), col('winRate', C('winRate'), 'pct')], rows: s.ourMostPlayed.rows.map((r) => ({ champion: champName(r.champion), games: r.games, pickRate: p01(r.rate.pct), wins: r.cell.wins, winRate: p01(r.cell.winRate) })) },
    { id: 'bansAgainst', label: tr('statsExport.draft.bansAgainst'), grain: tr('statsExport.grain.champion'), columns: [col('champion', C('champion'), 'text'), col('count', C('count'), 'int'), col('rate', C('banRate'), 'pct')], rows: s.bansAgainstUs.rows.map((r) => ({ champion: champName(r.champion), count: r.count, rate: p01(r.rate.pct) })) },
    { id: 'ourBans', label: tr('statsExport.draft.ourBans'), grain: tr('statsExport.grain.champion'), columns: [col('champion', C('champion'), 'text'), col('count', C('count'), 'int'), col('rate', C('banRate'), 'pct')], rows: s.ourMostBanned.rows.map((r) => ({ champion: champName(r.champion), count: r.count, rate: p01(r.rate.pct) })) },
    { id: 'pickedAgainst', label: tr('statsExport.draft.pickedAgainst'), grain: tr('statsExport.grain.champion'), columns: [col('champion', C('champion'), 'text'), col('count', C('count'), 'int'), col('rate', C('pickRate'), 'pct'), col('winRate', C('winRate'), 'pct')], rows: s.mostPickedAgainst.rows.map((r) => ({ champion: champName(r.champion), count: r.count, rate: p01(r.rate.pct), winRate: p01(r.cell.winRate) })) },
    { id: 'hurtful', label: tr('statsExport.draft.hurtful'), grain: tr('statsExport.grain.champion'), columns: [col('champion', C('champion'), 'text'), col('games', C('games'), 'int'), col('winRate', C('winRate'), 'pct'), col('delta', C('deltaPts'), 'num1')], rows: [...s.hurtfulPicks.table, ...s.hurtfulPicks.fold].map((r) => ({ champion: champName(r.champion), games: r.games, winRate: p01(r.cell.winRate), delta: r.delta == null ? null : r.delta * 100 })) },
  ]
  const kpis: Kpi[] = [
    { label: tr('statsExport.kpi.winRate'), value: pct(p01(s.global.winRate), lang), sub: `${s.global.wins} ${tr('statsExport.short.w')} – ${s.global.decided - s.global.wins} ${tr('statsExport.short.l')}` },
    { label: tr('statsExport.kpi.games'), value: num(s.games, 0, lang) },
    { label: tr('statsExport.side.blue'), value: pct(p01(s.bySide.blue.winRate), lang), sub: tr('statsExport.card.games', { count: s.bySide.blue.games }) },
    { label: tr('statsExport.side.red'), value: pct(p01(s.bySide.red.winRate), lang), sub: tr('statsExport.card.games', { count: s.bySide.red.games }) },
  ]
  const top = s.ourMostPlayed.rows.slice(0, 3)
  return {
    screen: 'draftStats', title: tr('statsExport.title.draft'), subject: { kind: 'team', name: groupName }, period, filters, kpis, datasets: sets,
    charts: top.length ? [{ id: 'side', title: tr('statsExport.chart.wrSide'), min: 0, max: 100, highlightLast: false, caption: tr('statsExport.chart.scale100'), points: (['blue', 'red'] as const).map((k) => ({ label: tr(`statsExport.side.${k}`), value: p01(s.bySide[k].winRate), text: pct(p01(s.bySide[k].winRate), lang), note: `(${s.bySide[k].games})` })) }] : [],
    cards: [overviewCard('draft', tr('statsExport.card.draft'), `${tr('statsExport.title.draft')} · ${period}`, groupName.toLocaleUpperCase(), kpis, {
      champions: top.map((r) => ({ key: r.champion, name: champName(r.champion), line: `${tr('statsExport.card.games', { count: r.games })} · ${pct(p01(r.cell.winRate), lang)}` })), foot: tr('statsExport.draft.foot'),
    })],
    captionFacts: [tr('statsExport.caption.draft', { games: s.games, wr: pct(p01(s.global.winRate), lang) })],
  }
}

// ── Suivi équipe: the tracked KPIs week by week, and the points ─────────────────────────────────────────────────

export interface FollowupKpiInput { key: string; label: string; format: 'pct' | 'num' | 'signed'; decimals: number; better: 'up' | 'down'; target: number | null; weekly: Array<number | null> }
export interface FollowupPointInput { title: string; status: string; dueDate: string | null; kpiLabel: string | null; createdAt: string; staleDays: number | null }

export function buildFollowupSource(kpis: FollowupKpiInput[], points: FollowupPointInput[], groupName: string, weekLabels: string[], tr: Tr, lang: ExportLang): ExportSource {
  const C = (k: string) => tr(`statsExport.col.${k}`)
  const show = (k: FollowupKpiInput, v: number | null) => (v == null ? '—' : k.format === 'pct' ? pct(v, lang) : `${k.format === 'signed' && v > 0 ? '+' : ''}${num(v, k.decimals, lang)}`)
  const last = (k: FollowupKpiInput) => [...k.weekly].reverse().find((v) => v != null) ?? null
  const first = (k: FollowupKpiInput) => k.weekly.find((v) => v != null) ?? null
  const kpiSet: Dataset = {
    id: 'kpis', label: tr('statsExport.set.trackedKpis'), grain: tr('statsExport.grain.kpiWeek'),
    columns: [col('kpi', C('kpi'), 'text'), col('week', C('weekShort'), 'text'), col('value', C('value'), 'num2'), col('target', C('target'), 'num2'), col('better', C('better'), 'text')],
    rows: kpis.flatMap((k) => k.weekly.map((v, i) => ({ kpi: k.label, week: weekLabels[i] ?? `S${i - k.weekly.length + 1}`, value: v, target: k.target, better: tr(`statsExport.better.${k.better}`) }))),
  }
  const pointSet: Dataset = {
    id: 'points', label: tr('statsExport.set.points'), grain: tr('statsExport.grain.point'),
    columns: [col('title', C('point'), 'text'), col('status', C('status'), 'text'), col('due', C('due'), 'date'), col('kpi', C('kpi'), 'text'), col('created', C('created'), 'date'), col('stale', C('staleDays'), 'int')],
    rows: points.map((p) => ({ title: p.title, status: tr(`followup.status.${p.status}`), due: p.dueDate, kpi: p.kpiLabel, created: p.createdAt, stale: p.staleDays })),
  }
  const cardKpis: Kpi[] = kpis.slice(0, 5).map((k) => { const a = first(k); const b = last(k); const d = a != null && b != null ? b - a : null; return { label: k.label, value: show(k, b), delta: d == null ? null : { text: `${d >= 0 ? '+' : '−'}${num(Math.abs(d), k.decimals, lang)}${k.format === 'pct' ? ' pts' : ''}`, up: k.better === 'up' ? d >= 0 : d <= 0 } } })
  const charts = kpis.slice(0, 6).map((k) => {
    const vals = k.weekly.filter((v): v is number => v != null)
    const lo = k.format === 'pct' ? 0 : vals.length ? Math.min(0, Math.floor(Math.min(...vals))) : 0
    return { id: `kpi-${k.key}`, title: k.label, min: lo, max: k.format === 'pct' ? 100 : undefined, highlightLast: true, caption: k.target != null ? tr('statsExport.chart.target', { v: show(k, k.target) }) : undefined, points: k.weekly.map((v, i) => ({ label: weekLabels[i] ?? '', value: v, text: show(k, v) })) }
  })
  const cards: CardSpec[] = []
  if (cardKpis.length) cards.push({ id: 'followup', label: tr('statsExport.card.followup'), kicker: `${tr('statsExport.title.followup')} · ${weekLabels[weekLabels.length - 1] ?? ''}`, title: groupName.toLocaleUpperCase(), kpis: cardKpis.slice(0, 4), hero: cardKpis[0] ? { value: cardKpis[0].value, label: cardKpis[0].label, sub: tr('statsExport.card.thisWeek'), delta: cardKpis[0].delta } : undefined, foot: '' })
  for (const ch of charts) if (ch.points.filter((p) => p.value != null).length >= 2) {
    const pts = ch.points.filter((p) => p.value != null)
    cards.push({ id: `progress-${ch.id}`, label: `${tr('statsExport.card.progress')} · ${ch.title}`, kicker: `${tr('statsExport.card.progressKicker')} · ${groupName}`, title: ch.title, hero: { value: pts[pts.length - 1].text ?? '', label: '', sub: pts[0].text }, bars: ch, foot: '' })
  }
  return {
    screen: 'followup', title: tr('statsExport.title.followup'), subject: { kind: 'team', name: groupName }, period: weekLabels.length ? `${weekLabels[0]} – ${weekLabels[weekLabels.length - 1]}` : '—',
    filters: [], kpis: cardKpis, datasets: [kpiSet, pointSet], charts, cards,
    captionFacts: cardKpis[0] ? [`${cardKpis[0].label} : ${cardKpis[0].value}`] : [],
  }
}

// ── Sessions d'équipe: one row per session of the period ──────────────────────────────────────────────────────

export interface SessionRowInput { title: string; kind: string; opponent: string | null; startsAt: string; games: number; wins: number; losses: number; playedSec: number; objectivesHeld: number; objectivesTotal: number; review: string }
export interface SessionSummaryInput { sessions: number; games: number; wins: number; losses: number; winRate: number | null; objectivesHeld: number; objectivesTotal: number; reviewed: number }

export function buildTeamSessionsSource(rows: SessionRowInput[], s: SessionSummaryInput | null, groupName: string, filters: ExportSource['filters'], period: string, tr: Tr, lang: ExportLang): ExportSource {
  const C = (k: string) => tr(`statsExport.col.${k}`)
  const kpis: Kpi[] = s ? [
    { label: tr('statsExport.kpi.winRate'), value: pct(s.winRate, lang), sub: `${s.wins} ${tr('statsExport.short.w')} – ${s.losses} ${tr('statsExport.short.l')}` },
    { label: tr('statsExport.kpi.sessions'), value: num(s.sessions, 0, lang) },
    { label: tr('statsExport.kpi.games'), value: num(s.games, 0, lang) },
    { label: tr('statsExport.kpi.objectives'), value: `${s.objectivesHeld}/${s.objectivesTotal}` },
    { label: tr('statsExport.kpi.reviewedSessions'), value: num(s.reviewed, 0, lang) },
  ] : []
  return buildTableSource({
    screen: 'teamSessions', title: tr('statsExport.title.teamSessions'), subject: { kind: 'team', name: groupName }, period, filters, kpis, cardLabel: tr('statsExport.card.sessions'),
    datasets: [{
      id: 'sessions', label: tr('statsExport.set.sessions'), grain: tr('statsExport.grain.session'),
      columns: [col('date', C('date'), 'date'), col('title', C('session'), 'text'), col('kind', C('kind'), 'text'), col('opponent', C('opponent'), 'text', true), col('games', C('games'), 'int'), col('wins', C('wins'), 'int'), col('losses', C('losses'), 'int'), col('played', C('durationSec'), 'duration'), col('objectivesHeld', C('objectivesDone'), 'int'), col('objectivesTotal', C('objectivesSet'), 'int'), col('review', C('review'), 'text')],
      rows: rows.map((r) => ({ date: r.startsAt, title: r.title, kind: r.kind, opponent: r.opponent, games: r.games, wins: r.wins, losses: r.losses, played: r.playedSec, objectivesHeld: r.objectivesHeld, objectivesTotal: r.objectivesTotal, review: r.review })),
    }],
  })
}

// ── Essais › Comparer: the players side by side. The staff grid goes to the data and the PDF only, never into an
//    image (staff-only notes, Essais session 12/12); a roster player's rounds are the visible ones only. ─────────

export interface CompareInput {
  roleLabel: string
  windowLabel: string
  players: Array<{ name: string; kind: string }>
  /** One row per stat, one value per player (null = no value or under the games threshold). */
  stats: Array<{ key: string; label: string; format: 'int' | 'dec1' | 'dec2' | 'pct'; values: Array<number | null> }>
  /** The grid rows (overall, families, criteria), one value per player (null = not rated). */
  grid: Array<{ label: string; level: 'overall' | 'family' | 'criterion'; values: Array<number | null> }>
}

export function buildCompareSource(c: CompareInput, groupName: string, tr: Tr, lang: ExportLang): ExportSource {
  const C = (k: string) => tr(`statsExport.col.${k}`)
  const pcols = c.players.map((p, i) => col(`p${i}`, p.name, 'num2'))
  const show = (format: CompareInput['stats'][number]['format'], v: number | null) => (v == null ? '—' : format === 'pct' ? pct(v, lang) : num(v, format === 'int' ? 0 : format === 'dec1' ? 1 : 2, lang))
  const statsSet: Dataset = {
    id: 'stats', label: tr('statsExport.set.compareStats'), grain: tr('statsExport.grain.stat'),
    columns: [col('stat', C('measure'), 'text'), ...pcols],
    rows: c.stats.map((s) => ({ stat: s.label, ...Object.fromEntries(s.values.map((v, i) => [`p${i}`, v])) })),
  }
  const longSet: Dataset = {
    id: 'statsLong', label: tr('statsExport.set.compareLong'), grain: tr('statsExport.grain.playerStat'),
    columns: [col('player', C('player'), 'text'), col('kind', C('kind'), 'text'), col('stat', C('measure'), 'text'), col('value', C('value'), 'num2')],
    rows: c.players.flatMap((p, i) => c.stats.map((s) => ({ player: p.name, kind: p.kind, stat: s.label, value: s.values[i] }))),
  }
  const gridSet: Dataset[] = c.grid.some((r) => r.values.some((v) => v != null)) ? [{
    id: 'grid', label: tr('statsExport.set.compareGrid'), grain: tr('statsExport.grain.criterion'),
    columns: [col('criterion', C('criterion'), 'text'), col('level', C('level'), 'text'), ...pcols],
    rows: c.grid.map((r) => ({ criterion: r.label, level: tr(`statsExport.gridLevel.${r.level}`), ...Object.fromEntries(r.values.map((v, i) => [`p${i}`, v])) })),
  }] : []
  const pick = (k: string) => c.stats.find((s) => s.key === k)
  const cols = ['wr', 'kda', 'kp', 'csMin'].map(pick).filter((s): s is CompareInput['stats'][number] => !!s)
  const rows = c.players.map((p, i) => ({ name: p.name, sub: p.kind, cells: cols.map((s) => show(s.format, s.values[i])), best: [] as number[] }))
  cols.forEach((s, ci) => {
    const vals = s.values.map((v) => v ?? -Infinity)
    const max = Math.max(...vals)
    if (Number.isFinite(max) && vals.filter((v) => v === max).length === 1) rows[vals.indexOf(max)].best.push(ci)
  })
  return {
    screen: 'trials', title: tr('statsExport.title.compare'), subtitle: c.roleLabel, subject: { kind: 'team', name: groupName }, period: c.windowLabel,
    filters: [{ label: tr('statsExport.filter.role'), value: c.roleLabel }, { label: tr('statsExport.filter.period'), value: c.windowLabel }],
    kpis: [], datasets: [statsSet, longSet, ...gridSet],
    charts: cols.map((s) => ({ id: `cmp-${s.key}`, title: s.label, min: 0, max: s.format === 'pct' ? 100 : undefined, highlightLast: false, points: c.players.map((p, i) => ({ label: p.name, value: s.values[i], text: show(s.format, s.values[i]) })) })),
    cards: rows.length ? [{ id: 'compare', label: tr('statsExport.card.compare'), kicker: `${tr('statsExport.title.compare')} · ${c.windowLabel}`, title: `${c.roleLabel.toLocaleUpperCase()} · ${groupName}`, table: { columns: [C('player'), ...cols.map((s) => s.label)], rows }, bars: (() => { const k = pick('kda') ?? cols[0]; return k ? { id: 'cmp-card', title: k.label, min: 0, max: k.format === 'pct' ? 100 : undefined, points: c.players.map((p, i) => ({ label: p.name, value: k.values[i], text: show(k.format, k.values[i]) })) } : undefined })(), foot: tr('statsExport.card.compareFoot') }] : [],
  }
}

// ── Fiche joueur (essai, session d'équipe): the shared player sheet, every game and the averages ────────────────

export interface SheetInput {
  series: Array<{ index: number; played: boolean; win: boolean | null; championKey: string | null; kda: number | null; kills: number | null; deaths: number | null; assists: number | null; cs: number | null; csPerMin: number | null; damagePerMin: number | null; goldPerMin: number | null; visionScore: number | null; kpPct: number | null; damagePct: number | null; durationSec: number | null }>
  line: { gamesPlayed: number; winRate: number; averages: Record<string, number>; shares: Record<string, number> } | null
  partial: boolean
}

export function buildSheetSource(s: SheetInput, name: string, role: string | null, title: string, context: string, screen: ExportSource['screen'], tr: Tr, lang: ExportLang, champName: (k: string) => string): ExportSource {
  const C = (k: string) => tr(`statsExport.col.${k}`)
  const played = s.series.filter((g) => g.played)
  const games: Dataset = {
    id: 'games', label: tr('statsExport.set.games'), grain: tr('statsExport.grain.game'),
    columns: [col('game', C('gameNo'), 'int'), col('champion', C('champion'), 'text'), col('win', C('win'), 'bool'), col('kills', C('kills'), 'int'), col('deaths', C('deaths'), 'int'), col('assists', C('assists'), 'int'), col('kda', C('kda'), 'num2'), col('cs', C('cs'), 'int'), col('csPerMin', C('csPerMin'), 'num1'), col('damagePerMin', C('damagePerMin'), 'int'), col('goldPerMin', C('goldPerMin'), 'int'), col('visionScore', C('visionScore'), 'int'), col('kpPct', C('kpPct'), 'pct'), col('damagePct', C('damagePct'), 'pct'), col('duration', C('durationSec'), 'duration')],
    rows: played.map((g) => ({ game: g.index, champion: g.championKey ? champName(g.championKey) : null, win: g.win, kills: g.kills, deaths: g.deaths, assists: g.assists, kda: g.kda, cs: g.cs, csPerMin: g.csPerMin, damagePerMin: s.partial ? null : g.damagePerMin, goldPerMin: s.partial ? null : g.goldPerMin, visionScore: g.visionScore, kpPct: s.partial ? null : g.kpPct, damagePct: s.partial ? null : g.damagePct, duration: g.durationSec })),
  }
  const avg = s.line ? Object.entries({ ...s.line.averages, ...Object.fromEntries(Object.entries(s.line.shares).map(([k, v]) => [`${k}`, v])) }).map(([k, v]) => ({ measure: tr(`statsExport.col.${k}`, { defaultValue: k }), key: k, value: v })) : []
  const averages: Dataset = { id: 'averages', label: tr('statsExport.set.averages'), grain: tr('statsExport.grain.measure'), columns: [col('measure', C('measure'), 'text'), col('key', C('key'), 'text'), col('value', C('value'), 'num2')], rows: avg }
  const wins = played.filter((g) => g.win === true).length
  const decided = played.filter((g) => g.win != null).length
  const a = s.line?.averages ?? {}
  const kpis: Kpi[] = [
    { label: tr('statsExport.kpi.winRate'), value: pct(decided ? (wins / decided) * 100 : null, lang), sub: `${tr('statsExport.card.games', { count: played.length })} · ${wins} ${tr('statsExport.short.w')} – ${decided - wins} ${tr('statsExport.short.l')}` },
    { label: tr('statsExport.kpi.kda'), value: num(a.kda ?? null, 2, lang) },
    { label: tr('statsExport.short.csMin'), value: num(a.csPerMin ?? null, 1, lang) },
    ...(s.partial ? [] : [{ label: tr('statsExport.short.dmgMin'), value: num(a.damagePerMin ?? null, 0, lang) }, { label: tr('statsExport.short.kp'), value: pct(s.line?.shares.kpPct ?? null, lang) }]),
  ]
  const byChamp = new Map<string, number>()
  for (const g of played) if (g.championKey) byChamp.set(g.championKey, (byChamp.get(g.championKey) ?? 0) + 1)
  const csBars = played.filter((g) => g.csPerMin != null)
  return {
    screen, title, subtitle: context, subject: { kind: 'player', name }, period: context, filters: [], kpis, datasets: [games, averages],
    charts: csBars.length >= 2 ? [{ id: 'cs-game', title: tr('statsExport.chart.csGame'), min: 0, highlightLast: true, points: csBars.map((g) => ({ label: `G${g.index}`, value: g.csPerMin, text: num(g.csPerMin, 1, lang) })) }] : [],
    cards: [overviewCard('sheet', tr('statsExport.card.sheet'), title, name, kpis, {
      titleSub: role ?? undefined, role: role ?? undefined, strip: played.filter((g) => g.win != null).map((g) => !!g.win).slice(-15),
      champions: [...byChamp.entries()].sort((x, y) => y[1] - x[1]).slice(0, 3).map(([k, n]) => ({ key: k, name: champName(k), line: tr('statsExport.card.games', { count: n }) })), foot: '',
    })],
    captionFacts: [],
  }
}

// ── Évaluation (Coaching › Joueurs › Évaluation, Mon évaluation): VISIBLE rounds only, never the author ──────────

export interface EvalInput {
  playerName: string
  laneLabel: string
  /** The grid's rows for the lane: overall, families, criteria, with the current value over the visible rounds. */
  current: Array<{ label: string; level: 'overall' | 'family' | 'criterion'; value: number | null }>
  /** Visible rounds only (the caller filters): date, and each score with the staff's word. */
  rounds: Array<{ date: string; scores: Array<{ criterion: string; score: number; note: string | null }>; note: string | null }>
  /** The lowest criteria (« à travailler »). */
  work: Array<{ label: string; value: number }>
  /** A card only for the player's own view (Mon évaluation): a staff export stays data and PDF. */
  withCard: boolean
}

export function buildEvalSource(e: EvalInput, tr: Tr, lang: ExportLang): ExportSource {
  const C = (k: string) => tr(`statsExport.col.${k}`)
  const overall = e.current.find((r) => r.level === 'overall')?.value ?? null
  const families = e.current.filter((r) => r.level === 'family')
  const kpis: Kpi[] = [{ label: tr('statsExport.eval.overall'), value: num(overall, 1, lang), sub: e.laneLabel }, ...families.slice(0, 4).map((f) => ({ label: f.label, value: num(f.value, 1, lang) }))]
  return {
    screen: 'trials', title: tr('statsExport.title.eval'), subtitle: e.laneLabel, subject: { kind: 'player', name: e.playerName }, period: e.rounds.length ? `${e.rounds[e.rounds.length - 1].date.slice(0, 10)} → ${e.rounds[0].date.slice(0, 10)}` : '—',
    filters: [{ label: tr('statsExport.filter.role'), value: e.laneLabel }, { label: tr('statsExport.filter.visibility'), value: tr('statsExport.eval.visibleOnly') }], kpis,
    datasets: [
      { id: 'grid', label: tr('statsExport.set.evalGrid'), grain: tr('statsExport.grain.criterion'), columns: [col('criterion', C('criterion'), 'text'), col('level', C('level'), 'text'), col('value', C('value'), 'num1')], rows: e.current.map((r) => ({ criterion: r.label, level: tr(`statsExport.gridLevel.${r.level}`), value: r.value })) },
      { id: 'rounds', label: tr('statsExport.set.evalRounds'), grain: tr('statsExport.grain.roundScore'), columns: [col('date', C('date'), 'date'), col('criterion', C('criterion'), 'text'), col('score', C('value'), 'num1'), col('note', C('note'), 'text')], rows: e.rounds.flatMap((r) => r.scores.map((s) => ({ date: r.date, criterion: s.criterion, score: s.score, note: s.note }))) },
    ],
    charts: families.length ? [{ id: 'families', title: tr('statsExport.eval.families'), min: 0, highlightLast: false, points: families.map((f) => ({ label: f.label, value: f.value, text: num(f.value, 1, lang) })) }] : [],
    cards: e.withCard && overall != null ? [overviewCard('eval', tr('statsExport.card.eval'), `${tr('statsExport.title.eval')} · ${e.laneLabel}`, e.playerName, kpis, {
      table: e.work.length ? { columns: [tr('statsExport.eval.workOn'), C('value')], rows: e.work.map((w) => ({ name: w.label, cells: [num(w.value, 1, lang)] })) } : undefined, foot: tr('statsExport.eval.foot'),
    })] : [],
  }
}
