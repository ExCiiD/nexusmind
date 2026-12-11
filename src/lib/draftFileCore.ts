/**
 * Drafter lot 10 (spec 6.7): the Ascend draft file `.ascdraft`, a versioned JSON of a series' drafts, exported from the
 * Journal and opened (for consulting, or to be saved in the journal) by another team. One strict zod schema serves the
 * export and the import. Pure: no IO, so it runs the same in the desktop's main process, the renderer and the web.
 *
 * What a file never holds: a group or user id, a token, any preparation data (Answers, Compositions, dossiers), a URL.
 * Notes only when the box was ticked. The champions of the file are checked against the app's Data Dragon list and the
 * images come from the app, never from the file.
 *
 * Import rules (Cyber, spec 6.7): size before parsing (256 KB), JSON.parse only, strict schema (unknown key refused,
 * `__proto__` / `constructor` / `prototype` refused), bounded strings and numbers, 7 games, 20 steps and 30 events a game,
 * a newer major version refused, the sha256 checked, every champion known, notes cut to 4 000 characters. A refused file
 * says why in one short code and leaves nothing behind.
 */
import { z } from 'zod'
import type { DraftLogInput, TeamSide } from './analyst'
import { opponentKeyOf } from './analyst'

export const DRAFT_FILE_FORMAT = 'ascend.draft'
export const DRAFT_FILE_VERSION = 1
export const DRAFT_FILE_MAX_BYTES = 256 * 1024
export const DRAFT_FILE_EXT = 'ascdraft'
export const NOTES_MAX = 4000
export const NAME_MAX = 80

export type DraftFileRefusal = 'tooBig' | 'notJson' | 'invalid' | 'newer' | 'damaged' | 'unknownChampion' | 'empty'

const LANES = ['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT'] as const
// eslint-disable-next-line no-control-regex -- control characters are exactly what a name must lose
const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f]/g
const cleanText = (s: string) => s.replace(CONTROL, '')
// eslint-disable-next-line no-control-regex
const CONTROL_NAME = /[\u0000-\u001f\u007f]/g
const cleanName = (s: string) => s.replace(CONTROL_NAME, ' ').replace(/\s+/g, ' ').trim()

const championStr = z.string().min(1).max(40).regex(/^[\p{L}\p{N} '.&-]+$/u)
const name = z.string().min(1).max(NAME_MAX * 2).transform(cleanName).pipe(z.string().min(1).max(NAME_MAX))
const iso = z.string().min(10).max(40).refine((s) => !Number.isNaN(Date.parse(s)), 'date')
const side = z.enum(['blue', 'red'])
const team = z.enum(['us', 'them'])
const pick = z.object({ champion: championStr, lane: z.enum(LANES).nullable() }).strict()
const step = z.object({ step: z.number().int().min(0).max(19), kind: z.enum(['ban', 'pick']), team, side, champion: championStr.nullable(), auto: z.boolean(), lane: z.enum(LANES).nullable().optional() }).strict()
const event = z.object({ after_step: z.number().int().min(0).max(20), type: z.enum(['undo', 'penalty']), team, champion: championStr.nullable().optional() }).strict()

const game = z.object({
  number: z.number().int().min(1).max(7),
  match_id: z.string().regex(/^[A-Z0-9]{2,5}_[0-9]{1,15}$/).nullable(),
  played_at: iso,
  patch: z.string().regex(/^[0-9]{1,2}\.[0-9]{1,2}$/).nullable(),
  our_side: side,
  win: z.boolean().nullable(),
  our_picks: z.array(pick).max(5),
  their_picks: z.array(pick).max(5),
  our_bans: z.array(championStr).max(5),
  their_bans: z.array(championStr).max(5),
  pick_order: z.array(championStr).length(10).nullable(),
  actions: z.array(step).length(20).nullable(),
  events: z.array(event).max(30).nullable(),
  order_quality: z.enum(['exact', 'rebuilt', 'bansPartial', 'picksUnknown']),
  notes: z.string().max(NOTES_MAX * 2).transform(cleanText).transform((s) => s.slice(0, NOTES_MAX)).optional(),
}).strict()

const series = z.object({
  us_name: name,
  opponent_name: name,
  format: z.enum(['bo1', 'bo3', 'bo5', 'libre']).nullable(),
  fearless: z.enum(['complet', 'souple', 'aucun']).nullable(),
}).strict()

export const draftFileSchema = z.object({
  format: z.literal(DRAFT_FILE_FORMAT),
  version: z.number().int().min(1).max(99),
  exported_at: iso,
  app_version: z.string().max(30),
  series,
  games: z.array(game).min(1).max(7),
  notes_included: z.boolean(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
}).strict()

export type DraftFile = z.infer<typeof draftFileSchema>
export type DraftFileGame = z.infer<typeof game>
export type DraftFileSeries = z.infer<typeof series>

// ── fingerprint ─────────────────────────────────────────────────────────────────────────────────────────────

/** JSON with the keys sorted at every level: the same data always gives the same text. */
export function canonicalJson(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(',')}]`
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>
    return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`).join(',')}}`
  }
  return JSON.stringify(v)
}

export async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** The fingerprint of a file's data (its series and games), which is also the `import_ref` of the rows it fills. */
export const fingerprint = (s: DraftFileSeries, games: DraftFileGame[]): Promise<string> => sha256Hex(canonicalJson({ series: s, games }))

// ── export ──────────────────────────────────────────────────────────────────────────────────────────────────

export interface ExportGameInput {
  number: number
  matchId: string | null
  playedAt: string
  patch: string | null
  side: TeamSide
  win: boolean | null
  ourPicks: Array<{ champion: string; role: string | null }>
  theirPicks: Array<{ champion: string; role: string | null }>
  ourBans: string[]
  theirBans: string[]
  pickOrder: string[] | null
  actions: Array<{ step: number; kind: 'ban' | 'pick'; team: 'us' | 'them'; side: TeamSide; champion: string | null; auto: boolean; lane?: string | null }> | null
  events: Array<{ afterStep: number; type: 'undo' | 'penalty'; team: 'us' | 'them'; champion: string | null }> | null
  orderQuality: DraftFileGame['order_quality']
  notes: string | null
}

const laneOf = (r: string | null): (typeof LANES)[number] | null => (r && (LANES as readonly string[]).includes(r) ? (r as (typeof LANES)[number]) : null)

export async function buildDraftFile(input: {
  usName: string
  opponentName: string
  format: DraftFileSeries['format']
  fearless: DraftFileSeries['fearless']
  games: ExportGameInput[]
  includeNotes: boolean
  appVersion: string
  now: Date
}): Promise<DraftFile> {
  const s: DraftFileSeries = { us_name: cleanName(input.usName).slice(0, NAME_MAX) || '—', opponent_name: cleanName(input.opponentName).slice(0, NAME_MAX) || '—', format: input.format, fearless: input.fearless }
  const games: DraftFileGame[] = input.games.slice(0, 7).map((g) => ({
    number: g.number, match_id: g.matchId && /^[A-Z0-9]{2,5}_[0-9]{1,15}$/.test(g.matchId) ? g.matchId : null,
    played_at: new Date(g.playedAt).toISOString(), patch: g.patch && /^[0-9]{1,2}\.[0-9]{1,2}$/.test(g.patch) ? g.patch : null,
    our_side: g.side, win: g.win,
    our_picks: g.ourPicks.slice(0, 5).map((p) => ({ champion: p.champion, lane: laneOf(p.role) })),
    their_picks: g.theirPicks.slice(0, 5).map((p) => ({ champion: p.champion, lane: laneOf(p.role) })),
    our_bans: g.ourBans.slice(0, 5), their_bans: g.theirBans.slice(0, 5),
    pick_order: g.pickOrder && g.pickOrder.length === 10 ? g.pickOrder : null,
    actions: g.actions ? g.actions.map((a) => ({ step: a.step, kind: a.kind, team: a.team, side: a.side, champion: a.champion, auto: a.auto, lane: laneOf(a.lane ?? null) })) : null,
    events: g.events ? g.events.slice(0, 30).map((e) => ({ after_step: e.afterStep, type: e.type, team: e.team, champion: e.champion })) : null,
    order_quality: g.orderQuality,
    ...(input.includeNotes && g.notes ? { notes: cleanText(g.notes).slice(0, NOTES_MAX) } : {}),
  }))
  return { format: DRAFT_FILE_FORMAT, version: DRAFT_FILE_VERSION, exported_at: input.now.toISOString(), app_version: input.appVersion.slice(0, 30), series: s, games, notes_included: input.includeNotes, sha256: await fingerprint(s, games) }
}

export const draftFileName = (f: DraftFile): string =>
  `${(f.series.us_name + ' vs ' + f.series.opponent_name).replace(/[^\p{L}\p{N} _-]+/gu, '').trim().slice(0, 60) || 'draft'}.${DRAFT_FILE_EXT}`

// ── import ──────────────────────────────────────────────────────────────────────────────────────────────────

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype'])
function hasForbiddenKey(v: unknown, depth = 0): boolean {
  if (depth > 12) return true
  if (Array.isArray(v)) return v.some((x) => hasForbiddenKey(x, depth + 1))
  if (v && typeof v === 'object') {
    for (const k of Object.keys(v)) if (FORBIDDEN_KEYS.has(k) || hasForbiddenKey((v as Record<string, unknown>)[k], depth + 1)) return true
  }
  return false
}

export type ChampionResolver = (nameOrKey: string) => string | null

export type DraftFileResult = { ok: true; file: DraftFile } | { ok: false; reason: DraftFileRefusal }

/**
 * Reads the text of a file: 256 KB at most (checked before anything else), JSON.parse only, version, strict schema,
 * fingerprint, then every champion through `resolve` (the app's Data Dragon table). Champions come back as their Data
 * Dragon keys. A refusal carries one short reason; nothing is kept.
 */
export async function parseDraftFile(text: string, resolve: ChampionResolver): Promise<DraftFileResult> {
  if (new TextEncoder().encode(text).length > DRAFT_FILE_MAX_BYTES) return { ok: false, reason: 'tooBig' }
  let data: unknown
  try { data = JSON.parse(text) } catch { return { ok: false, reason: 'notJson' } }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { ok: false, reason: 'invalid' }
  if (hasForbiddenKey(data)) return { ok: false, reason: 'invalid' }
  const head = data as { format?: unknown; version?: unknown }
  if (head.format !== DRAFT_FILE_FORMAT) return { ok: false, reason: 'invalid' }
  if (typeof head.version === 'number' && Number.isInteger(head.version) && head.version > DRAFT_FILE_VERSION) return { ok: false, reason: 'newer' }
  const parsed = draftFileSchema.safeParse(data)
  if (!parsed.success) return { ok: false, reason: 'invalid' }
  const file = parsed.data
  if ((await fingerprint(file.series, file.games)) !== file.sha256) return { ok: false, reason: 'damaged' }
  // every champion must exist in the app's list; the app's keys replace the file's strings
  const fail = { value: false }
  const key = (c: string): string => { const k = resolve(c); if (!k) fail.value = true; return k ?? c }
  const games = file.games.map((g) => ({
    ...g,
    our_picks: g.our_picks.map((p) => ({ ...p, champion: key(p.champion) })),
    their_picks: g.their_picks.map((p) => ({ ...p, champion: key(p.champion) })),
    our_bans: g.our_bans.map(key), their_bans: g.their_bans.map(key),
    pick_order: g.pick_order ? g.pick_order.map(key) : null,
    actions: g.actions ? g.actions.map((a) => ({ ...a, champion: a.champion ? key(a.champion) : null })) : null,
    events: g.events ? g.events.map((e) => ({ ...e, champion: e.champion ? key(e.champion) : null })) : null,
  }))
  if (fail.value) return { ok: false, reason: 'unknownChampion' }
  return { ok: true, file: { ...file, games } }
}

/** « In this file our team is <opponent> »: camps, sides, result and names swap. */
export function swapPerspective(f: DraftFile): DraftFile {
  const flip = (t: 'us' | 'them'): 'us' | 'them' => (t === 'us' ? 'them' : 'us')
  const other = (s: 'blue' | 'red'): 'blue' | 'red' => (s === 'blue' ? 'red' : 'blue')
  return {
    ...f,
    series: { ...f.series, us_name: f.series.opponent_name, opponent_name: f.series.us_name },
    games: f.games.map((g) => ({
      ...g,
      our_side: other(g.our_side), win: g.win === null ? null : !g.win,
      our_picks: g.their_picks, their_picks: g.our_picks, our_bans: g.their_bans, their_bans: g.our_bans,
      actions: g.actions ? g.actions.map((a) => ({ ...a, team: flip(a.team) })) : null,
      events: g.events ? g.events.map((e) => ({ ...e, team: flip(e.team) })) : null,
    })),
  }
}

// ── what is written ─────────────────────────────────────────────────────────────────────────────────────────

/** A game of the file as the rows of `draft_log` take it (the group and the author come from the signed-in staff, never from the file). */
export interface JournalRow extends DraftLogInput {
  matchId: string | null
  patch: string | null
  gameNumber: number
  importRef: string
  pickOrder: string[] | null
  actions: unknown | null
}

export const IMPORT_MIN_DATE = Date.UTC(2009, 0, 1)

/** Rule 11: a game dated before 2009 or after tomorrow is refused. */
export const playedAtOk = (iso_: string, now: Date): boolean => {
  const t = Date.parse(iso_)
  return !Number.isNaN(t) && t >= IMPORT_MIN_DATE && t <= now.getTime() + 86_400_000
}

export function toJournalRows(f: DraftFile, opts: { importNotes: boolean; now: Date }): { rows: JournalRow[]; refused: number[] } {
  const rows: JournalRow[] = []
  const refused: number[] = []
  for (const g of f.games) {
    if (!playedAtOk(g.played_at, opts.now)) { refused.push(g.number); continue }
    rows.push({
      playedAt: new Date(g.played_at).toISOString(), source: 'manual', opponentName: f.series.opponent_name, side: g.our_side, win: g.win,
      ourPicks: g.our_picks.map((p) => ({ champion: p.champion, role: p.lane })), theirPicks: g.their_picks.map((p) => ({ champion: p.champion, role: p.lane })),
      ourBans: g.our_bans.length ? g.our_bans : null, theirBans: g.their_bans.length ? g.their_bans : null,
      notes: opts.importNotes && g.notes ? g.notes : null,
      matchId: g.match_id, patch: g.patch, gameNumber: g.number, importRef: f.sha256, pickOrder: g.pick_order,
      // the shape private.is_draft_actions checks (lot 6): 20 steps numbered 0 to 19, a lane on picks only, events always an array
      actions: g.actions ? { actions: g.actions.map((a) => ({ step: a.step, kind: a.kind, team: a.team, side: a.side, champion: a.champion, auto: a.auto, ...(a.lane && a.kind === 'pick' ? { lane: a.lane } : {}) })), events: (g.events ?? []).map((e) => ({ after_step: e.after_step, type: e.type, team: e.team, ...(e.champion ? { champion: e.champion } : {}) })) } : null,
    })
  }
  return { rows, refused }
}

export { opponentKeyOf }
