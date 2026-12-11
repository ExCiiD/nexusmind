// Strict validation of the incoming WebSocket messages (spec 8.1: closed list, 2 KB, no extra field).
import type { Side, Team } from './sequence'

export const MAX_MESSAGE_BYTES = 2048
export const CHAMPION_KEY = /^[A-Za-z0-9]{1,32}$/

export type ClientMessage =
  | { type: 'hello'; token?: string; jwt?: string; lastVersion?: number }
  | { type: 'ready'; acceptPenalties?: boolean }
  | { type: 'hover'; champion: string }
  | { type: 'lock' }
  | { type: 'undo' }
  | { type: 'penaltyAnswer'; faitId: string; punir: boolean }
  | { type: 'chooseSide'; side: Side }
  | { type: 'declareWinner'; winner: Team }
  | { type: 'confirmWinner' }
  | { type: 'lanes'; ordre: string[] }
  | { type: 'lanesDone' }
  | { type: 'lanesFix'; game: number; camp: Team; ordre: string[] }
  | { type: 'recordSeries' }
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'nextGame' }
  | { type: 'closeSeries' }
  | { type: 'revokeLink'; link: 'adverse' | 'spectateur' }
  | { type: 'transferRequest'; uid: string }
  | { type: 'transferAnswer'; accepter: boolean; jwt?: string }
  | { type: 'takeOver'; jwt: string }

export type ClientMessageType = ClientMessage['type']

export type ErrorCode =
  | 'too_large'
  | 'bad_json'
  | 'bad_message'
  | 'unknown_type'
  | 'extra_field'
  | 'bad_field'
  | 'unknown_champion'
  | 'hello_required'
  | 'forbidden'
  | 'rate_limited'
  | 'room_full'
  | 'not_your_turn'
  | 'bad_phase'
  | 'wrong_step'
  | 'champion_unavailable'
  | 'no_hover'
  | 'nothing_to_undo'
  | 'undo_limit'
  | 'paused'
  | 'bad_lanes'
  | 'not_loser'
  | 'unknown_fact'
  | 'transfer_refused'
  | 'transfer_not_verified'
  | 'takeover_too_early'
  | 'series_ended'
  | 'already_recorded'
  | 'record_failed'
  | 'bad_secret'
  | 'not_found'

type FieldKind = 'string' | 'boolean' | 'int' | 'champion' | 'championList5' | 'side' | 'team' | 'link'
interface Spec {
  required: Record<string, FieldKind>
  optional?: Record<string, FieldKind>
}

const SPECS: Record<ClientMessageType, Spec> = {
  hello: { required: {}, optional: { token: 'string', jwt: 'string', lastVersion: 'int' } },
  ready: { required: {}, optional: { acceptPenalties: 'boolean' } },
  hover: { required: { champion: 'champion' } },
  lock: { required: {} },
  undo: { required: {} },
  penaltyAnswer: { required: { faitId: 'string', punir: 'boolean' } },
  chooseSide: { required: { side: 'side' } },
  declareWinner: { required: { winner: 'team' } },
  confirmWinner: { required: {} },
  lanes: { required: { ordre: 'championList5' } },
  lanesDone: { required: {} },
  lanesFix: { required: { game: 'int', camp: 'team', ordre: 'championList5' } },
  recordSeries: { required: {} },
  pause: { required: {} },
  resume: { required: {} },
  nextGame: { required: {} },
  closeSeries: { required: {} },
  revokeLink: { required: { link: 'link' } },
  transferRequest: { required: { uid: 'string' } },
  // DR2: accepting a transfer and taking over need a FRESH JWT (the one of the hello expires after an hour)
  transferAnswer: { required: { accepter: 'boolean' }, optional: { jwt: 'string' } },
  takeOver: { required: { jwt: 'string' } },
}

export type ParseResult = { ok: true; msg: ClientMessage } | { ok: false; code: ErrorCode }

const utf8Length = (s: string): number => new TextEncoder().encode(s).length

/** `champions`: the series' frozen list; when given, a champion key must belong to it. */
export function parseClientMessage(raw: unknown, champions?: ReadonlySet<string> | null): ParseResult {
  if (typeof raw !== 'string') return { ok: false, code: 'bad_message' }
  if (utf8Length(raw) > MAX_MESSAGE_BYTES) return { ok: false, code: 'too_large' }
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return { ok: false, code: 'bad_json' }
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { ok: false, code: 'bad_message' }
  const obj = data as Record<string, unknown>
  const type = obj.type
  if (typeof type !== 'string' || !Object.prototype.hasOwnProperty.call(SPECS, type)) return { ok: false, code: 'unknown_type' }
  const spec = SPECS[type as ClientMessageType]
  const allowed = new Set(['type', ...Object.keys(spec.required), ...Object.keys(spec.optional ?? {})])
  for (const k of Object.keys(obj)) if (!allowed.has(k)) return { ok: false, code: 'extra_field' }

  const checkField = (kind: FieldKind, v: unknown): ErrorCode | null => {
    switch (kind) {
      case 'string':
        return typeof v === 'string' && v.length >= 1 && v.length <= 1800 ? null : 'bad_field'
      case 'boolean':
        return typeof v === 'boolean' ? null : 'bad_field'
      case 'int':
        return Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 1_000_000_000 ? null : 'bad_field'
      case 'side':
        return v === 'blue' || v === 'red' ? null : 'bad_field'
      case 'team':
        return v === 'A' || v === 'B' ? null : 'bad_field'
      case 'link':
        return v === 'adverse' || v === 'spectateur' ? null : 'bad_field'
      case 'champion':
        if (typeof v !== 'string' || !CHAMPION_KEY.test(v)) return 'bad_field'
        return champions && !champions.has(v) ? 'unknown_champion' : null
      case 'championList5': {
        if (!Array.isArray(v) || v.length !== 5) return 'bad_field'
        for (const c of v) {
          if (typeof c !== 'string' || !CHAMPION_KEY.test(c)) return 'bad_field'
          if (champions && !champions.has(c)) return 'unknown_champion'
        }
        return null
      }
    }
  }

  for (const [k, kind] of Object.entries(spec.required)) {
    if (!(k in obj)) return { ok: false, code: 'bad_field' }
    const err = checkField(kind, obj[k])
    if (err) return { ok: false, code: err }
  }
  for (const [k, kind] of Object.entries(spec.optional ?? {})) {
    if (!(k in obj)) continue
    const err = checkField(kind, obj[k])
    if (err) return { ok: false, code: err }
  }
  if (type === 'hello') {
    // exactly one credential
    if ((obj.token === undefined) === (obj.jwt === undefined)) return { ok: false, code: 'bad_field' }
  }
  return { ok: true, msg: obj as unknown as ClientMessage }
}

// ---- Creation options (POST /v1/series) ----

export type Format = 'bo1' | 'bo3' | 'bo5' | 'libre'
export type Fearless = 'complet' | 'souple' | 'aucun'

export interface SeriesOptions {
  format: Format
  /** only for format 'libre': 1 to 7 */
  games?: number
  fearless: Fearless
  timerSec: number | null
  penaltiesProposed: boolean
  sideAGame1: Side
  teamAName: string
  teamBName: string
  holderUid: string
  champions: string[]
  ddragonVersion: string
}

const OPTION_KEYS = ['format', 'games', 'fearless', 'timerSec', 'penaltiesProposed', 'sideAGame1', 'teamAName', 'teamBName', 'holderUid', 'champions', 'ddragonVersion']
// eslint-disable-next-line no-control-regex -- control characters are exactly what the name must not contain
const TEAM_NAME = /^[^<>&"\u0000-\u001f\u007f]{1,40}$/u

export function totalGames(o: Pick<SeriesOptions, 'format' | 'games'>): number {
  return o.format === 'bo1' ? 1 : o.format === 'bo3' ? 3 : o.format === 'bo5' ? 5 : (o.games ?? 1)
}

export function parseSeriesOptions(data: unknown): { ok: true; options: SeriesOptions } | { ok: false; code: ErrorCode; field?: string } {
  const bad = (field: string): { ok: false; code: ErrorCode; field: string } => ({ ok: false, code: 'bad_field', field })
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { ok: false, code: 'bad_message' }
  const o = data as Record<string, unknown>
  for (const k of Object.keys(o)) if (!OPTION_KEYS.includes(k)) return { ok: false, code: 'extra_field', field: k }
  if (o.format !== 'bo1' && o.format !== 'bo3' && o.format !== 'bo5' && o.format !== 'libre') return bad('format')
  if (o.format === 'libre') {
    if (!Number.isInteger(o.games) || (o.games as number) < 1 || (o.games as number) > 7) return bad('games')
  } else if (o.games !== undefined) return bad('games')
  if (o.fearless !== 'complet' && o.fearless !== 'souple' && o.fearless !== 'aucun') return bad('fearless')
  if (o.timerSec !== null && (!Number.isInteger(o.timerSec) || (o.timerSec as number) < 20 || (o.timerSec as number) > 60)) return bad('timerSec')
  if (typeof o.penaltiesProposed !== 'boolean') return bad('penaltiesProposed')
  if (o.sideAGame1 !== 'blue' && o.sideAGame1 !== 'red') return bad('sideAGame1')
  for (const k of ['teamAName', 'teamBName'] as const) if (typeof o[k] !== 'string' || !TEAM_NAME.test(o[k] as string)) return bad(k)
  if (typeof o.holderUid !== 'string' || o.holderUid.length < 1 || o.holderUid.length > 64) return bad('holderUid')
  if (!Array.isArray(o.champions) || o.champions.length < 150 || o.champions.length > 250) return bad('champions')
  const seen = new Set<string>()
  for (const c of o.champions) {
    if (typeof c !== 'string' || !CHAMPION_KEY.test(c) || seen.has(c)) return bad('champions')
    seen.add(c)
  }
  if (typeof o.ddragonVersion !== 'string' || !/^[0-9]{1,3}(\.[0-9]{1,3}){1,2}$/.test(o.ddragonVersion)) return bad('ddragonVersion')
  return { ok: true, options: o as unknown as SeriesOptions }
}
