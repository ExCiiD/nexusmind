/**
 * Drafter lot 4 (front): « Lancer la draft » from a Scrim / Officiel event. Server-side only: the desktop (IPC) and the
 * web call it the same way, with their own Supabase client (spec 3, steps 1 and 2).
 *   1. the RPC `create_draft_series(event, options)` (lot 2) checks that the caller is a confirmed member of the
 *      event's group, takes the id and records the caller as holder;
 *   2. the draft worker opens the room (`POST /v1/series`, Bearer = the caller's JWT) and returns the two link tokens,
 *      once and never again.
 * The shape of step 2 lives in `openRoom` only: it is the single place to change if the worker's contract moves.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import type { BoFormat } from './matchEvent'

export type DraftFormat = BoFormat | 'libre'
export type DraftFearless = 'complet' | 'souple' | 'aucun'

/** The options of the RPC (keys fixed by supabase/migrations/20261212110000_draft_series.sql). */
export interface DraftLaunchOptions {
  format: DraftFormat
  /** only for the free format: 1 to 7 */
  games?: number
  fearless: DraftFearless
  /** 20 to 60, null for no timer */
  timerSec: number | null
  penaltiesProposed: boolean
  sideAGame1: 'blue' | 'red'
  teamBName: string
}

export interface DraftLaunchInput {
  eventId: string
  options: DraftLaunchOptions
  /** the frozen champion list of the series (Data Dragon keys), 150 to 250 */
  champions: string[]
  ddragonVersion: string
}

export interface DraftLaunchResult {
  id: string
  teamAName: string
  teamBName: string
  adverseToken: string
  spectatorToken: string
}

export const DRAFT_TIMER_MIN = 20
export const DRAFT_TIMER_MAX = 60
// eslint-disable-next-line no-control-regex -- control characters are exactly what the name must not contain
export const DRAFT_TEAM_NAME = /^[^<>&"\u0000-\u001f\u007f]{1,40}$/u

/** An event without a known opponent (a scrim with only a link, no scouting) must still launch: same fallback as the auto series of the database (private.draft_team_b_name). */
export const DEFAULT_TEAM_B_NAME = 'Adversaire'

/** Defaults of the launch panel: the event's Bo, full fearless, 30 s, penalties proposed, the opponent's name. */
export function defaultLaunchOptions(boFormat: BoFormat | null, opponentName: string | null): DraftLaunchOptions {
  return {
    format: boFormat ?? 'bo1',
    fearless: 'complet',
    timerSec: 30,
    penaltiesProposed: true,
    sideAGame1: 'blue',
    // eslint-disable-next-line no-control-regex -- same set as DRAFT_TEAM_NAME
    teamBName: (opponentName ?? '').replace(/[<>&"\u0000-\u001f\u007f]/gu, '').trim().slice(0, 40) || DEFAULT_TEAM_B_NAME,
  }
}

/** The first problem of the options, as a field name, or null. Mirrors the RPC so the form answers before the call. */
export function launchOptionsProblem(o: DraftLaunchOptions): 'teamBName' | 'timerSec' | 'games' | null {
  // a blank name is not a problem: it falls back to DEFAULT_TEAM_B_NAME when the room is launched
  if (o.teamBName.trim() !== '' && !DRAFT_TEAM_NAME.test(o.teamBName)) return 'teamBName'
  if (o.timerSec !== null && (!Number.isInteger(o.timerSec) || o.timerSec < DRAFT_TIMER_MIN || o.timerSec > DRAFT_TIMER_MAX)) return 'timerSec'
  if (o.format === 'libre' && (!Number.isInteger(o.games) || (o.games as number) < 1 || (o.games as number) > 7)) return 'games'
  return null
}

/** The room's links panel reads them in the same tab family (web): the tokens are never returned by the server again. */
export const draftLinksKey = (id: string) => `ascend-draft-links:${id}`

export const DRAFT_WORKER_URL = 'https://draft.asc3nd.app'
/** The worker's address: fixed in a packaged app; an override (local wrangler dev) is read only outside it. */
export function draftWorkerUrl(packaged: boolean, override: string | undefined): string {
  const o = (override ?? '').trim()
  return !packaged && /^https?:\/\/(localhost|127\.0\.0\.1)(:[0-9]{2,5})?$/.test(o) ? o : DRAFT_WORKER_URL
}

const SHORT_BASE = 'https://asc3nd.app/d'
/** The link to send: the short address, the token in the fragment (never sent to a server). */
export const draftShortLink = (id: string, token: string): string => `${SHORT_BASE}/${id}#${token}`

export type DraftLaunchErrorCode = 'FORBIDDEN' | 'INVALID_OPTIONS' | 'INVALID_EVENT' | 'DAILY_LIMIT' | 'ROOM_FAILED' | 'NO_SESSION' | 'UNREACHABLE'
const RPC_CODES: DraftLaunchErrorCode[] = ['FORBIDDEN', 'INVALID_OPTIONS', 'INVALID_EVENT', 'DAILY_LIMIT']

/** Screens translate the code (`draftLaunch.errors.<CODE>`). */
export function launchErrorCode(err: unknown): DraftLaunchErrorCode {
  const msg = err instanceof Error ? err.message : String((err as { message?: string })?.message ?? '')
  for (const c of RPC_CODES) if (msg.includes(c)) return c
  if (msg === 'ROOM_FAILED' || msg === 'NO_SESSION' || msg === 'UNREACHABLE') return msg
  return 'UNREACHABLE'
}

/** Step 2. The only place that knows the worker's creation route. */
export async function openRoom(workerBase: string, jwt: string, seriesId: string, champions: string[], ddragonVersion: string): Promise<{ adverseToken: string; spectatorToken: string }> {
  let res: Response
  try {
    res = await fetch(`${workerBase.replace(/\/+$/, '')}/v1/series`, {
      method: 'POST',
      headers: { authorization: `Bearer ${jwt}`, 'content-type': 'application/json' },
      body: JSON.stringify({ seriesId, champions, ddragonVersion }),
    })
  } catch {
    throw new Error('UNREACHABLE')
  }
  if (res.status === 429) throw new Error('DAILY_LIMIT')
  if (!res.ok) throw new Error('ROOM_FAILED')
  const j = (await res.json().catch(() => null)) as { adverseToken?: unknown; spectatorToken?: unknown } | null
  if (!j || typeof j.adverseToken !== 'string' || typeof j.spectatorToken !== 'string') throw new Error('ROOM_FAILED')
  return { adverseToken: j.adverseToken, spectatorToken: j.spectatorToken }
}

export async function launchDraft(sb: SupabaseClient, workerBase: string, input: DraftLaunchInput): Promise<DraftLaunchResult> {
  const { data: sess } = await sb.auth.getSession()
  const jwt = sess.session?.access_token
  if (!jwt) throw new Error('NO_SESSION')
  const options = { ...input.options, teamBName: input.options.teamBName.trim() || DEFAULT_TEAM_B_NAME }
  const { data, error } = await sb.rpc('create_draft_series', { p_event: input.eventId, p_options: options })
  if (error) throw new Error(launchErrorCode(error))
  const s = data as { id?: string; teamAName?: string; teamBName?: string } | null
  if (!s?.id) throw new Error('ROOM_FAILED')
  const tokens = await openRoom(workerBase, jwt, s.id, input.champions, input.ddragonVersion)
  return { id: s.id, teamAName: s.teamAName ?? '', teamBName: s.teamBName ?? input.options.teamBName, ...tokens }
}
