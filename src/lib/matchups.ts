/**
 * « Fiches matchup » · the renderer's contract (electron/main/ipc/matchups.ipc.ts, electron/preload/index.ts).
 * Desktop only: the web app has none of these (the screens guard them).
 */
import type { Lane, MatchupContent, MatchupRow, RunePageInput, RunePageRow, Verdict } from './matchupBoardCore'
import type { MyShareCode, SharedBoard } from './matchupShareCore'
import type { MatchupReviewTimeline } from './matchupTimingCore'

export type RuneImportResult = 'ok' | 'client-closed' | 'busy' | 'too-soon' | 'no-slot' | 'refused' | 'not-found'

export interface MatchupAutoImported {
  result: Exclude<RuneImportResult, 'not-found'>
  champion: string
  page: string
  reason: 'matchup' | 'lane' | 'champion'
  opponent: string | null
}

/** autoRunes: rune import in champ select (off by default); liveWindow: the second-screen sheet (ask once by default). */
export interface MatchupsSettings { autoRunes: boolean; liveWindow: 'ask' | 'on' | 'off' }

export interface MatchupsApi {
  matchupsList: () => Promise<{ rows: MatchupRow[]; pages: RunePageRow[] }>
  matchupsSave: (input: { champion: string; lane: Lane; opponent: string; verdict: Verdict | null; runePageId: string | null; content: MatchupContent }) => Promise<MatchupRow | null>
  matchupsDelete: (id: string) => Promise<boolean>
  runePagesSave: (input: RunePageInput & { id?: string | null }) => Promise<RunePageRow>
  runePagesDelete: (id: string) => Promise<boolean>
  runePagesImport: (id: string) => Promise<RuneImportResult>
  /** « Appliquer à tous les matchups »: the base build takes the variant's runes, the variant goes. */
  runePagesApplyVariant: (variantId: string) => Promise<boolean>
  matchupsExport: (champion: string, lane: Lane, format: 'csv' | 'pdf', lang: 'fr' | 'en', names: Record<string, string>) => Promise<'ok' | 'canceled' | 'empty'>
  matchupsSettings: () => Promise<MatchupsSettings>
  matchupsSetSettings: (s: Partial<MatchupsSettings>) => Promise<MatchupsSettings>
  /** Opens (or shows) the second-screen window. */
  matchupsLiveOpen: () => Promise<boolean>
  /** The main window is asked, once, whether to open the sheet on the second screen. */
  onMatchupLiveAsk: (cb: (e: { champion: string | null; opponent: string | null }) => void) => () => void
  matchupsShare: (groupId: string, champion: string, lane: Lane) => Promise<'ok' | 'empty'>
  matchupsUnshare: (groupId: string, champion: string, lane: Lane) => Promise<boolean>
  matchupsShared: (groupId: string) => Promise<SharedBoard[]>
  /** Share one board with any Ascend player by a code (a copy). */
  matchupsCodeCreate: (champion: string, lane: Lane) => Promise<{ ok: true; code: string } | { ok: false; reason: 'empty' | 'limit' | 'failed' }>
  matchupsCodeRead: (code: string) => Promise<{ ok: true; board: SharedBoard | null } | { ok: false; reason: 'limit' | 'failed' }>
  matchupsCodes: () => Promise<MyShareCode[]>
  matchupsCodeRevoke: (code: string) => Promise<boolean>
  /** A Google Sheet shared by link, as CSV text (import). */
  matchupsFetchSheet: (url: string) => Promise<{ ok: true; text: string } | { ok: false; reason: 'bad-link' | 'private' | 'not-found' | 'failed' }>
  onMatchupAutoImported: (cb: (e: MatchupAutoImported) => void) => () => void
  /** A game's lane matchup and both sides' progression, with the card for it (review). */
  matchupsReviewContext: (gameId: string) => Promise<{ timeline: MatchupReviewTimeline; card: MatchupRow | null } | null>
}
