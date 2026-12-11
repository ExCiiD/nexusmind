/**
 * Drafter lot 10 (spec 6.7): the Journal's games gathered in series for the viewer and the exports. Pure.
 * A series is: the games of one Drafter series (`series_id`), or of one imported file (`import_ref`), or, without either,
 * the games against the same opponent the same day (a « journée », marked as such), or one game alone.
 */
import type { DraftLogEntry } from './analyst'
import { draftOrder, parseActions } from './draftOrderCore'
import type { DraftOrderView } from './draftOrderCore'
import type { ExportGameInput } from './draftFileCore'
import type { ExportGame, SeriesExport } from './draftExportCore'

export type SeriesKind = 'series' | 'import' | 'day' | 'single'

export interface JournalSeries {
  /** stable key: `series:<id>`, `import:<ref>`, `day:<opponentKey>:<yyyy-mm-dd>` or `game:<id>` */
  key: string
  kind: SeriesKind
  opponentName: string
  opponentKey: string | null
  /** games in play order */
  games: DraftLogEntry[]
  /** newest game's date */
  playedAt: string
  wins: number
  losses: number
}

const LANES = ['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT'] as const
const dayOf = (iso: string) => iso.slice(0, 10)

export function groupSeries(entries: DraftLogEntry[]): JournalSeries[] {
  const groups = new Map<string, { kind: SeriesKind; games: DraftLogEntry[] }>()
  const put = (key: string, kind: SeriesKind, e: DraftLogEntry) => { const g = groups.get(key) ?? { kind, games: [] }; g.games.push(e); groups.set(key, g) }
  for (const e of entries) {
    if (e.seriesId) put(`series:${e.seriesId}`, 'series', e)
    else if (e.importRef) put(`import:${e.importRef}`, 'import', e)
    else if (e.opponentKey) put(`day:${e.opponentKey}:${dayOf(e.playedAt)}`, 'day', e)
    else put(`game:${e.id}`, 'single', e)
  }
  const out: JournalSeries[] = []
  for (const [key, g] of groups) {
    const games = [...g.games].sort((a, b) => (a.gameNumber ?? 99) - (b.gameNumber ?? 99) || a.playedAt.localeCompare(b.playedAt))
    // a « journée » of one game is just that game
    const kind: SeriesKind = g.kind === 'day' && games.length === 1 ? 'single' : g.kind
    const last = games[games.length - 1]
    out.push({
      key, kind, opponentName: last.opponentName ?? '', opponentKey: last.opponentKey, games,
      playedAt: games.reduce((m, x) => (x.playedAt > m ? x.playedAt : m), games[0].playedAt),
      wins: games.filter((x) => x.win === true).length, losses: games.filter((x) => x.win === false).length,
    })
  }
  return out.sort((a, b) => b.playedAt.localeCompare(a.playedAt))
}

/** Our team's final lanes, top to support, from the picks' roles (null for a role that is missing). */
export function lanesOfPicks(picks: Array<{ champion: string; role: string | null }>): (string | null)[] {
  return LANES.map((l) => picks.find((p) => p.role === l)?.champion ?? null)
}

export interface GameView { entry: DraftLogEntry; view: DraftOrderView; lanes: { us: (string | null)[]; them: (string | null)[] } }

export function gameView(e: DraftLogEntry): GameView {
  return { entry: e, view: draftOrder(e), lanes: { us: lanesOfPicks(e.ourPicks), them: lanesOfPicks(e.theirPicks) } }
}

/** The data of the PDF and CSV exports of a series. Notes only when asked. */
export function seriesExportOf(s: JournalSeries, o: { lang: 'fr' | 'en'; usName: string; names: Record<string, string>; includeNotes: boolean; now: number; format: string | null; fearless: string | null }): SeriesExport {
  const games: ExportGame[] = s.games.map((e) => {
    const v = gameView(e)
    return { number: e.gameNumber ?? 0, matchId: e.matchId, playedAt: e.playedAt, patch: e.patch, side: e.side, win: e.win, view: v.view, lanes: v.lanes, notes: e.notes }
  })
  games.forEach((g, i) => { if (!g.number) g.number = i + 1 })
  return { lang: o.lang, seriesId: s.key, usName: o.usName, opponentName: s.opponentName, format: o.format, fearless: o.fearless, games, includeNotes: o.includeNotes, at: o.now, names: o.names }
}

/** The games of a series as the file takes them (the exact record only when the Drafter wrote it). */
export function fileGamesOf(s: JournalSeries): ExportGameInput[] {
  return s.games.map((e, i) => {
    const v = draftOrder(e)
    const raw = parseActions(e.actions)
    return {
      number: e.gameNumber ?? i + 1, matchId: e.matchId, playedAt: e.playedAt, patch: e.patch, side: e.side, win: e.win,
      ourPicks: e.ourPicks, theirPicks: e.theirPicks, ourBans: e.ourBans ?? [], theirBans: e.theirBans ?? [], pickOrder: e.pickOrder,
      actions: raw ? v.steps.map((st) => ({ step: st.n - 1, kind: st.kind, team: st.team, side: st.side, champion: st.champion, auto: st.auto })) : null,
      events: raw ? raw.events : null,
      orderQuality: v.quality, notes: e.notes,
    }
  })
}

// ── a file's games as entries, and what saving them would do ─────────────────────────────────────────────────

import type { DraftFile } from './draftFileCore'
import { opponentKeyOf } from './analyst'

/** The games of an opened file as journal entries (never written: a consultation), grouped as one imported series. */
export function fileToEntries(f: DraftFile): DraftLogEntry[] {
  return f.games.map((g) => ({
    id: `file:${f.sha256}:${g.number}`, groupId: '', matchId: g.match_id, source: 'manual', playedAt: g.played_at, patch: g.patch,
    opponentName: f.series.opponent_name, opponentKey: opponentKeyOf(f.series.opponent_name), side: g.our_side, win: g.win, durationSec: null,
    ourPicks: g.our_picks.map((p) => ({ champion: p.champion, role: p.lane })), theirPicks: g.their_picks.map((p) => ({ champion: p.champion, role: p.lane })),
    ourBans: g.our_bans, theirBans: g.their_bans, pickOrder: g.pick_order, notes: g.notes ?? null, createdBy: null, createdAt: f.exported_at, updatedAt: f.exported_at,
    gameNumber: g.number, importRef: f.sha256,
    actions: g.actions ? { actions: g.actions, events: g.events ?? [] } : null,
  }))
}

export type ImportStatus = 'new' | 'matchKnown' | 'fileKnown' | 'looksKnown'

const stepsKey = (e: Pick<DraftLogEntry, 'side' | 'ourPicks' | 'theirPicks' | 'ourBans' | 'theirBans' | 'pickOrder'> & { actions?: unknown }): string =>
  draftOrder(e).steps.map((s) => s.champion ?? '').join('|')

/**
 * What saving each game would do (spec 6.7, doubles): a Riot match id already in the journal is skipped; a game of the same
 * file already saved is skipped; a game with no match id that has the same date and the same draft order as a row of the
 * group is flagged « semble déjà dans le journal » (unticked, the staff may save it anyway).
 */
export function planImport(rows: Array<Pick<DraftLogEntry, 'matchId' | 'importRef' | 'gameNumber' | 'playedAt' | 'side' | 'ourPicks' | 'theirPicks' | 'ourBans' | 'theirBans' | 'pickOrder'> & { actions?: unknown }>, existing: DraftLogEntry[]): ImportStatus[] {
  const matches = new Set(existing.map((e) => e.matchId).filter(Boolean))
  const files = new Set(existing.filter((e) => e.importRef).map((e) => `${e.importRef}:${e.gameNumber}`))
  const sigs = new Set(existing.map((e) => `${e.playedAt.slice(0, 10)}|${stepsKey(e)}`))
  return rows.map((r) => {
    if (r.matchId && matches.has(r.matchId)) return 'matchKnown'
    if (r.importRef && files.has(`${r.importRef}:${r.gameNumber}`)) return 'fileKnown'
    if (!r.matchId && sigs.has(`${r.playedAt.slice(0, 10)}|${stepsKey(r)}`)) return 'looksKnown'
    return 'new'
  })
}
