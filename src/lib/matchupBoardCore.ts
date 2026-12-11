/**
 * « Fiches matchup » (DECISIONS 10/12/2026): the player's matchup board, one per champion and lane, one card per
 * opposing champion. Each card holds the runes (a saved rune page), the build, trades and patterns, the key timings
 * (level or item powerspikes, and whose), the win condition (key spells and cooldowns, what to watch, abuse or punish,
 * what to never do), a recap that reads in seconds and a verdict.
 *
 * Rune pages are their own rows (RunePage): the rune selector groups them by keystone, and a card points at one.
 *
 * Pure: no database, no Electron, no React. Stored as MatchupNote / RunePage (prisma/schema.prisma), synced like the
 * rest of the player's data (electron/main/sync/syncSchema.ts).
 */

import { getChampionRoles } from './championRoles'

// ── Lanes and verdicts ───────────────────────────────────────────────────────────────────────────────────────────

export const LANES = ['top', 'jgl', 'mid', 'adc', 'supp'] as const
export type Lane = (typeof LANES)[number]
export const isLane = (v: unknown): v is Lane => typeof v === 'string' && (LANES as readonly string[]).includes(v)

/** The LCU's assignedPosition (champ select) → our lane. */
export function laneFromPosition(pos: unknown): Lane | null {
  switch (String(pos ?? '').toLowerCase()) {
    case 'top': return 'top'
    case 'jungle': return 'jgl'
    case 'middle': case 'mid': return 'mid'
    case 'bottom': case 'adc': return 'adc'
    case 'utility': case 'support': return 'supp'
    default: return null
  }
}

/** From the easiest to the worst: a colour scale on the cards (green → red). */
export const VERDICTS = ['free', 'favorable', 'skill', 'hard', 'counter'] as const
export type Verdict = (typeof VERDICTS)[number]
export const isVerdict = (v: unknown): v is Verdict => typeof v === 'string' && (VERDICTS as readonly string[]).includes(v)

export const TIMING_KINDS = ['level', 'item', 'other'] as const
export type TimingKind = (typeof TIMING_KINDS)[number]
export const TIMING_WHO = ['me', 'them', 'both'] as const
export type TimingWho = (typeof TIMING_WHO)[number]
/** Who has the edge at a moment of the lane (early prio, level 6): the sheet's quick-read columns. */
export const EDGES = ['me', 'them', 'even'] as const
export type Edge = (typeof EDGES)[number]

export const SPELL_SLOTS = ['P', 'Q', 'W', 'E', 'R', 'S'] as const
export type SpellSlot = (typeof SPELL_SLOTS)[number]

export const MATCHUP_LIMITS = {
  recap: 160,
  summoners: 120,
  buildField: 200,
  /** Items per picked field (start 4, first reset and core 6). */
  startItems: 4,
  buildItems: 6,
  text: 1200,
  winconText: 600,
  lvl6Note: 120,
  guides: 3,
  guideUrl: 300,
  timings: 12,
  timingAt: 24,
  timingNote: 160,
  spells: 8,
  spellCd: 16,
  spellNote: 160,
  runeName: 60,
  runeNote: 300,
  champion: 40,
} as const

/**
 * A strong timing (powerspike) of the matchup (DECISIONS 10/12 « Fiches matchup en partie et en review »): it starts at a
 * level (`level`) or when an item is bought (`itemId`), optionally ends at a level (`endLevel`), and is mine, the
 * opponent's or both. `at` is the label shown (« lvl 4 », « Sheen »); kind 'other' is free text only (no window in review).
 */
export interface MatchupTiming {
  at: string
  kind: TimingKind
  who: TimingWho
  note: string
  /** kind 'level': the level it starts at (1-18). */
  level: number | null
  /** kind 'item': the Data Dragon item id that starts it. */
  itemId: number | null
  /** Optional: the level it ends at (after the start). */
  endLevel: number | null
}
export const MAX_LEVEL = 18
const intIn = (v: unknown, lo: number, hi: number): number | null => (Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi ? (v as number) : null)

/** Re-reads one timing. Older cards wrote the level in the label only (« lvl 3 », « 6 »): it is read from there. */
export function normalizeTiming(raw: unknown): MatchupTiming {
  const x = obj(raw)
  const kind = pick(x.kind, TIMING_KINDS, 'level')
  const at = oneLine(x.at, MATCHUP_LIMITS.timingAt)
  let level = kind === 'level' ? intIn(x.level, 1, MAX_LEVEL) : null
  if (kind === 'level' && level == null) {
    const m = /^\s*(?:lvl|lv|niv(?:eau)?|level)?\.?\s*(\d{1,2})\s*$/i.exec(at)
    if (m) level = intIn(Number(m[1]), 1, MAX_LEVEL)
  }
  const itemId = kind === 'item' ? intIn(x.itemId, 1000, 999_999) : null
  let endLevel = kind === 'other' ? null : intIn(x.endLevel, 2, MAX_LEVEL)
  if (endLevel != null && level != null && endLevel <= level) endLevel = null
  return { at, kind, who: pick(x.who, TIMING_WHO, 'me'), note: oneLine(x.note, MATCHUP_LIMITS.timingNote), level, itemId, endLevel }
}
export interface MatchupSpell { slot: SpellSlot; cd: string; note: string }

/** The editable content of a matchup card (JSON column MatchupNote.content). */
export interface MatchupContent {
  recap: string
  /** Who has prio in the first waves (null: not said). */
  earlyPrio: Edge | null
  /** Who has the edge at level 6, and a word on why. */
  lvl6: Edge | null
  lvl6Note: string
  /** Derived from summonerPicks (« Flash + Téléportation ou Barrière »), kept as text for exports and older cards. */
  summoners: string
  /**
   * Chief 10/12 (user feedback): exactly two summoner spells (main) and up to two alternatives, each one optionally
   * « à la place de » one of the two main spells (index 0 or 1). Data Dragon keys (« SummonerFlash »).
   */
  summonerPicks: SummonerPicks
  /** start / firstBack / core: derived from buildItems (names, « + » or « → »), kept as text for exports; situational: free text. */
  build: { start: string; firstBack: string; core: string; situational: string }
  /** Chief 10/12: the items picked for the start, the first reset (« premier retour ») and the core build, Data Dragon ids. */
  buildItems: BuildItems
  trades: string
  patterns: string
  timings: MatchupTiming[]
  spells: MatchupSpell[]
  watch: string
  abuse: string
  never: string
  /** General thoughts about the laning phase. */
  general: string
  /** User 10/12: links to guides (Mobafire, u.gg…), opened in the browser; nothing of them is copied. https only. */
  guides: string[]
  /** User 10/12: the order spells are levelled, one entry per level (index 0 = level 1), up to 18. */
  skillOrder: SkillKey[]
}

export interface MatchupRow {
  id: string
  champion: string
  lane: Lane
  opponent: string
  verdict: Verdict | null
  runePageId: string | null
  content: MatchupContent
  updatedAt: string
}

export const emptyContent = (): MatchupContent => ({
  recap: '', earlyPrio: null, lvl6: null, lvl6Note: '', summoners: '', summonerPicks: { main: [], alts: [] }, build: { start: '', firstBack: '', core: '', situational: '' }, buildItems: { start: [], firstBack: [], core: [] }, trades: '', patterns: '',
  timings: [], spells: [], watch: '', abuse: '', never: '', general: '', guides: [], skillOrder: [],
})

const str = (v: unknown, max: number): string => (typeof v === 'string' ? v.replace(/\r\n?/g, '\n').slice(0, max) : '')
const oneLine = (v: unknown, max: number): string => str(v, max).replace(/\s*\n\s*/g, ' ')
const pick = <T extends string>(v: unknown, list: readonly T[], fallback: T): T => ((list as readonly unknown[]).includes(v) ? (v as T) : fallback)
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})

/** Re-reads anything (stored JSON, renderer input): unknown keys dropped, lengths and counts capped. Never throws. */
export function normalizeContent(raw: unknown): MatchupContent {
  let v: unknown = raw
  if (typeof raw === 'string') { try { v = JSON.parse(raw) } catch { v = {} } }
  const o = obj(v)
  const b = obj(o.build)
  const L = MATCHUP_LIMITS
  return {
    recap: oneLine(o.recap, L.recap),
    earlyPrio: (EDGES as readonly unknown[]).includes(o.earlyPrio) ? (o.earlyPrio as Edge) : null,
    lvl6: (EDGES as readonly unknown[]).includes(o.lvl6) ? (o.lvl6 as Edge) : null,
    lvl6Note: oneLine(o.lvl6Note, L.lvl6Note),
    summoners: oneLine(o.summoners, L.summoners),
    summonerPicks: normalizeSummonerPicks(o.summonerPicks),
    build: { start: oneLine(b.start, L.buildField), firstBack: oneLine(b.firstBack, L.buildField), core: oneLine(b.core, L.buildField), situational: oneLine(b.situational, L.buildField) },
    buildItems: normalizeBuildItems(o.buildItems),
    trades: str(o.trades, L.text),
    patterns: str(o.patterns, L.text),
    timings: (Array.isArray(o.timings) ? o.timings : []).slice(0, L.timings).map((t) => {
      return normalizeTiming(t)
    }).filter((t) => t.at.trim() || t.note.trim() || t.level != null || t.itemId != null),
    spells: (Array.isArray(o.spells) ? o.spells : []).slice(0, L.spells).map((s) => {
      const x = obj(s)
      return { slot: pick(x.slot, SPELL_SLOTS, 'Q'), cd: oneLine(x.cd, L.spellCd), note: oneLine(x.note, L.spellNote) }
    }).filter((s) => s.cd.trim() || s.note.trim()),
    watch: str(o.watch, L.winconText),
    abuse: str(o.abuse, L.winconText),
    never: str(o.never, L.winconText),
    general: str(o.general, L.text),
    skillOrder: normalizeSkillOrder(o.skillOrder),
    guides: (Array.isArray(o.guides) ? o.guides : []).map(guideUrl).filter((u): u is string => !!u).filter((u, i, a) => a.indexOf(u) === i).slice(0, L.guides),
  }
}

/** True when the card holds nothing the player wrote (a verdict or a rune page alone count as something). */
export function isContentEmpty(c: MatchupContent): boolean {
  return !c.recap.trim() && !c.summoners.trim() && (c.summonerPicks?.main.length ?? 0) === 0 && !c.build.start.trim() && !(c.build.firstBack ?? '').trim() && !c.build.core.trim() && !c.build.situational.trim() && !buildItemsCount(c.buildItems)
    && !c.trades.trim() && !c.patterns.trim() && c.timings.length === 0 && c.spells.length === 0
    && !c.watch.trim() && !c.abuse.trim() && !c.never.trim() && !c.general.trim() && (c.guides ?? []).length === 0 && (c.skillOrder ?? []).length === 0 && !c.earlyPrio && !c.lvl6 && !c.lvl6Note.trim()
}

/** How filled a card is, 0-6 (recap, runes, build, trades/patterns, timings, win condition): the card's progress pips. */
export function completeness(row: Pick<MatchupRow, 'content' | 'runePageId'>): number {
  const c = row.content
  return [
    !!c.recap.trim(),
    !!row.runePageId,
    !!(c.build.start.trim() || (c.build.firstBack ?? '').trim() || c.build.core.trim() || c.build.situational.trim() || buildItemsCount(c.buildItems)),
    !!(c.trades.trim() || c.patterns.trim() || c.general.trim()),
    c.timings.length > 0 || !!c.earlyPrio || !!c.lvl6,
    !!(c.spells.length || c.watch.trim() || c.abuse.trim() || c.never.trim()),
  ].filter(Boolean).length
}
export const COMPLETENESS_MAX = 6

/** A Data Dragon champion key (« MonkeyKing », « KSante »): letters and digits only. */
export const CHAMPION_KEY = /^[A-Za-z][A-Za-z0-9]{1,39}$/
export const isChampionKey = (v: unknown): v is string => typeof v === 'string' && CHAMPION_KEY.test(v)

// ── Filtering the board ──────────────────────────────────────────────────────────────────────────────────────────

export interface BoardFilter {
  search: string
  verdicts: Verdict[]
  /** Only cards that use this keystone (via their rune page). */
  keystoneId: number | null
  /** Hide the cards with nothing written yet. */
  filledOnly: boolean
}
export const emptyFilter = (): BoardFilter => ({ search: '', verdicts: [], keystoneId: null, filledOnly: false })

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/**
 * The cards to show, in board order: by verdict (counter first — what to prepare most), then opponent name.
 * `nameOf` turns a champion key into its display name (search matches both, and the recap).
 */
export function filterBoard(rows: MatchupRow[], f: BoardFilter, pages: RunePageRow[], nameOf: (key: string) => string = (k) => k): MatchupRow[] {
  const q = fold(f.search.trim())
  const keystoneOf = new Map(pages.map((p) => [p.id, p.keystoneId]))
  const order = (v: Verdict | null) => (v ? VERDICTS.indexOf(v) + 1 : 0)
  return rows
    .filter((r) => !q || fold(r.opponent).includes(q) || fold(nameOf(r.opponent)).includes(q) || fold(r.content.recap).includes(q))
    .filter((r) => f.verdicts.length === 0 || (r.verdict != null && f.verdicts.includes(r.verdict)))
    .filter((r) => f.keystoneId == null || (r.runePageId != null && keystoneOf.get(r.runePageId) === f.keystoneId))
    .filter((r) => !(f.filledOnly || f.verdicts.length > 0 || f.keystoneId != null) || !isPlaceholder(r))
    .filter((r) => !f.filledOnly || !isContentEmpty(r.content) || r.verdict != null || r.runePageId != null)
    .sort((a, b) => Number(isPlaceholder(a)) - Number(isPlaceholder(b)) || order(b.verdict) - order(a.verdict) || nameOf(a.opponent).localeCompare(nameOf(b.opponent)))
}

/** How many cards per verdict (the header's spread), plus the cards without one. */
export function verdictSpread(rows: MatchupRow[]): Record<Verdict | 'none', number> {
  const out = { free: 0, favorable: 0, skill: 0, hard: 0, counter: 0, none: 0 } as Record<Verdict | 'none', number>
  for (const r of rows) out[r.verdict ?? 'none']++
  return out
}

// ── Runes ────────────────────────────────────────────────────────────────────────────────────────────────────────

export interface RuneInfo { id: number; key: string; name: string; icon: string }
export interface RuneStyle { id: number; key: string; name: string; icon: string; slots: RuneInfo[][] }

/**
 * Data Dragon's runesReforged.json, checked: 5 styles of 4 slots (slot 0 = the keystones). Anything malformed is
 * dropped. Icons stay relative (« perk-images/… »): runeIconUrl builds the URL.
 */
export function parseRunesReforged(raw: unknown): RuneStyle[] {
  if (!Array.isArray(raw)) return []
  const rune = (r: unknown): RuneInfo | null => {
    const x = obj(r)
    return Number.isInteger(x.id) && typeof x.key === 'string' && typeof x.name === 'string' && typeof x.icon === 'string'
      ? { id: x.id as number, key: x.key.slice(0, 40), name: x.name.slice(0, 60), icon: x.icon.slice(0, 200) } : null
  }
  const out: RuneStyle[] = []
  for (const s of raw) {
    const x = obj(s)
    const head = rune(x)
    if (!head || !Array.isArray(x.slots)) continue
    const slots = x.slots.map((sl) => (Array.isArray(obj(sl).runes) ? (obj(sl).runes as unknown[]).map(rune).filter((r): r is RuneInfo => !!r) : []))
    if (slots.length < 4 || slots.some((sl) => sl.length === 0)) continue
    out.push({ ...head, slots: slots.slice(0, 4) })
  }
  return out
}

/** Relative Data Dragon icon path → URL (ddragon.leagueoflegends.com, allowed by the CSP). */
export const runeIconUrl = (icon: string): string => `https://ddragon.leagueoflegends.com/cdn/img/${icon.replace(/^\/+/, '')}`

/** Stat shards (season 2026): three rows, the client's ids. Icons from CommunityDragon (raw.communitydragon.org, in the CSP). */
const CDRAGON_STATMODS = 'https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/v1/perk-images/statmods/'
export const STAT_SHARDS: Record<number, { key: string; icon: string }> = {
  5008: { key: 'adaptive', icon: `${CDRAGON_STATMODS}statmodsadaptiveforceicon.png` },
  5005: { key: 'attackSpeed', icon: `${CDRAGON_STATMODS}statmodsattackspeedicon.png` },
  5007: { key: 'haste', icon: `${CDRAGON_STATMODS}statmodscdrscalingicon.png` },
  5010: { key: 'moveSpeed', icon: `${CDRAGON_STATMODS}statmodsmovementspeedicon.png` },
  5001: { key: 'healthScaling', icon: `${CDRAGON_STATMODS}statmodshealthplusicon.png` },
  5011: { key: 'health', icon: `${CDRAGON_STATMODS}statmodshealthscalingicon.png` },
  5013: { key: 'tenacity', icon: `${CDRAGON_STATMODS}statmodstenacityicon.png` },
}
export const SHARD_ROWS: readonly (readonly number[])[] = [[5008, 5005, 5007], [5008, 5010, 5001], [5011, 5013, 5001]]

export interface RunePageInput {
  name: string
  champion: string | null
  lane: Lane | null
  primaryStyleId: number
  subStyleId: number
  /** 9 ids, the client's order: keystone, 3 primary runes, 2 secondary runes, 3 shards. */
  perkIds: number[]
  note: string
  /** Chief 10/12: a matchup variant — the build it was tweaked from, and the opponent it is for. Null: a build of its own. */
  baseId?: string | null
  opponent?: string | null
}
export interface RunePageRow extends RunePageInput { id: string; keystoneId: number; updatedAt: string }

export type RunePageProblem = 'name' | 'styles' | 'keystone' | 'primary' | 'secondary' | 'shards' | 'champion'

/**
 * Checks a page against the rune tree: the keystone in the primary style's slot 0, one rune of each of its slots 1-3,
 * two runes of the secondary style from two different slots 1-3, a shard per row. Null when valid.
 */
export function runePageProblem(p: RunePageInput, styles: RuneStyle[]): RunePageProblem | null {
  if (!p.name.trim() || p.name.length > MATCHUP_LIMITS.runeName) return 'name'
  if (p.champion != null && !isChampionKey(p.champion)) return 'champion'
  const prim = styles.find((s) => s.id === p.primaryStyleId)
  const sub = styles.find((s) => s.id === p.subStyleId)
  if (!prim || !sub || prim.id === sub.id || p.perkIds.length !== 9 || !p.perkIds.every(Number.isInteger)) return 'styles'
  const [k, a, b, c, s1, s2, ...shards] = p.perkIds
  if (!prim.slots[0].some((r) => r.id === k)) return 'keystone'
  if (![a, b, c].every((id, i) => prim.slots[i + 1].some((r) => r.id === id))) return 'primary'
  const slotOf = (id: number) => sub.slots.findIndex((sl, i) => i > 0 && sl.some((r) => r.id === id))
  const i1 = slotOf(s1), i2 = slotOf(s2)
  if (i1 < 1 || i2 < 1 || i1 === i2) return 'secondary'
  if (!shards.every((id, i) => SHARD_ROWS[i].includes(id))) return 'shards'
  return null
}

/** Normalizes the free fields of a page (name, note, champion); the ids are checked by runePageProblem. */
export function normalizeRunePage(p: RunePageInput): RunePageInput {
  return {
    name: oneLine(p.name, MATCHUP_LIMITS.runeName).trim(),
    champion: isChampionKey(p.champion) ? p.champion : null,
    lane: isLane(p.lane) ? p.lane : null,
    primaryStyleId: p.primaryStyleId,
    subStyleId: p.subStyleId,
    perkIds: p.perkIds.slice(0, 9),
    note: str(p.note, MATCHUP_LIMITS.runeNote),
    baseId: typeof p.baseId === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(p.baseId) ? p.baseId : null,
    opponent: isChampionKey(p.opponent) ? p.opponent : null,
  }
}

/** Stored perk ids (JSON text) → 9 integers, or [] when unreadable. */
export function parsePerkIds(raw: unknown): number[] {
  let v: unknown = raw
  if (typeof raw === 'string') { try { v = JSON.parse(raw) } catch { return [] } }
  return Array.isArray(v) && v.length === 9 && v.every((x) => Number.isInteger(x)) ? (v as number[]) : []
}

export interface KeystoneInfo extends RuneInfo { styleId: number; styleName: string }

/** Every keystone of the tree, style by style (the selector's first row). */
export function keystonesOf(styles: RuneStyle[]): KeystoneInfo[] {
  return styles.flatMap((s) => s.slots[0].map((r) => ({ ...r, styleId: s.id, styleName: s.name })))
}

/**
 * The rune selector: each keystone with the saved pages that use it (most recent first), the keystones in tree order.
 * A page whose keystone is not in the tree any more (a removed rune) is listed under `orphans`.
 */
export function groupPagesByKeystone(pages: RunePageRow[], styles: RuneStyle[]): { groups: Array<{ keystone: KeystoneInfo; pages: RunePageRow[] }>; orphans: RunePageRow[] } {
  const ks = keystonesOf(styles)
  const known = new Set(ks.map((k) => k.id))
  const sorted = [...pages].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  return {
    groups: ks.map((keystone) => ({ keystone, pages: sorted.filter((p) => p.keystoneId === keystone.id) })),
    orphans: sorted.filter((p) => !known.has(p.keystoneId)),
  }
}

/** Ids → names (runes and shards), for the card chips and the exports. */
export function perkNameMap(styles: RuneStyle[], shardLabel: (key: string) => string = (k) => k): Map<number, string> {
  const m = new Map<number, string>()
  for (const s of styles) { m.set(s.id, s.name); for (const sl of s.slots) for (const r of sl) m.set(r.id, r.name) }
  for (const [id, sh] of Object.entries(STAT_SHARDS)) m.set(Number(id), shardLabel(sh.key))
  return m
}

// ── Importing into the client (LCU /lol-perks/v1/pages) ──────────────────────────────────────────────────────────

/** Every page Ascend writes into the client starts with this: it only ever replaces its own pages. */
export const LCU_PAGE_PREFIX = 'Ascend · '

/** The body of POST /lol-perks/v1/pages for a valid page (the client caps names at ~25 characters). */
export function lcuPageBody(p: Pick<RunePageInput, 'name' | 'primaryStyleId' | 'subStyleId' | 'perkIds'>): { name: string; primaryStyleId: number; subStyleId: number; selectedPerkIds: number[]; current: true } {
  return {
    name: (LCU_PAGE_PREFIX + p.name.replace(/[^\p{L}\p{N} '’()+\-/]/gu, '')).slice(0, 25).trim(),
    primaryStyleId: p.primaryStyleId,
    subStyleId: p.subStyleId,
    selectedPerkIds: p.perkIds.slice(0, 9),
    current: true,
  }
}

/**
 * The page to import in champ select for the locked champion and lane: the rune page of the matchup against an enemy
 * already shown (when exactly one enemy has a card with a page on this lane), else the most recent page saved for the
 * champion and lane, else for the champion on any lane. Null: nothing saved (the client's page stays as it is).
 */
export function pickChampSelectPage(
  champion: string, lane: Lane | null, enemies: string[], matchups: MatchupRow[], pages: RunePageRow[],
): { page: RunePageRow; reason: 'matchup' | 'lane' | 'champion'; opponent?: string } | null {
  const byId = new Map(pages.map((p) => [p.id, p]))
  if (lane) {
    const hits = matchups.filter((m) => m.champion === champion && m.lane === lane && enemies.includes(m.opponent) && m.runePageId && byId.has(m.runePageId))
    const distinct = new Set(hits.map((h) => h.runePageId))
    if (distinct.size === 1) return { page: byId.get(hits[0].runePageId as string) as RunePageRow, reason: 'matchup', opponent: hits.length === 1 ? hits[0].opponent : undefined }
  }
  const recent = (list: RunePageRow[]) => [...list].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]
  // Variants belong to one matchup: they are picked through that matchup's card only, never as the lane's default.
  const own = pages.filter((p) => !isVariant(p))
  const laneHit = lane ? recent(own.filter((p) => p.champion === champion && p.lane === lane)) : undefined
  if (laneHit) return { page: laneHit, reason: 'lane' }
  const champHit = recent(own.filter((p) => p.champion === champion))
  return champHit ? { page: champHit, reason: 'champion' } : null
}

// ── Pre-filled boards (user 10/12: « mettre directement tous les champions que le champion pourra croiser sur la lane ») ──

const LANE_ROLE: Record<Lane, 'TOP' | 'JUNGLE' | 'MID' | 'ADC' | 'SUPPORT'> = { top: 'TOP', jgl: 'JUNGLE', mid: 'MID', adc: 'ADC', supp: 'SUPPORT' }
export const PLACEHOLDER_PREFIX = 'todo:'
export const isPlaceholder = (r: Pick<MatchupRow, 'id'>): boolean => r.id.startsWith(PLACEHOLDER_PREFIX)

/**
 * The board's tiles: the saved cards, then one empty tile per champion commonly played on this lane
 * (championRoles.getChampionRoles) that has no card yet. Off-role opponents (Jax top vs Neeko) come through
 * « Ajouter un matchup » and are then saved cards like the others.
 */
export function boardTiles(
  saved: readonly MatchupRow[], champion: string, lane: Lane, champions: ReadonlyArray<{ key: string; tags?: string[] }>,
): MatchupRow[] {
  const have = new Set(saved.map((r) => r.opponent))
  const role = LANE_ROLE[lane]
  const todo = champions
    .filter((c) => c.key !== champion && !have.has(c.key) && getChampionRoles(c.key, c.tags ?? []).includes(role))
    .map((c): MatchupRow => ({ id: PLACEHOLDER_PREFIX + c.key, champion, lane, opponent: c.key, verdict: null, runePageId: null, content: emptyContent(), updatedAt: '' }))
  return [...saved, ...todo]
}

/**
 * User 10/12: « quand un matchup est joué et que la fiche du matchup est vide, proposer de la remplir depuis la review ».
 * True when the game's lane matchup is known (lane and opponent) and the player has no card for it, or an empty one
 * (nothing written, no verdict, no rune page).
 */
export function matchupSheetMissing(lane: Lane | null, opponent: string | null, card: Pick<MatchupRow, 'content' | 'verdict' | 'runePageId'> | null): boolean {
  if (!lane || !opponent) return false
  return !card || (isContentEmpty(card.content) && card.verdict == null && card.runePageId == null)
}

/** A guide link as stored: an https URL (no credentials, 300 characters at most), else null. */
export function guideUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const v = raw.trim()
  if (!v || v.length > MATCHUP_LIMITS.guideUrl) return null
  try {
    const u = new URL(v)
    return u.protocol === 'https:' && !u.username && !u.password && u.hostname.includes('.') ? u.toString() : null
  } catch { return null }
}

/** « mobafire.com », « u.gg » — what a guide chip shows. */
export const guideHost = (url: string): string => { try { return new URL(url).hostname.replace(/^www\./, '') } catch { return url } }

// ── Skill order (user 10/12: « ajouter l'ordre de lvl des spells ») ──────────────────────────────────────────────

export const SKILL_KEYS = ['Q', 'W', 'E', 'R'] as const
export type SkillKey = (typeof SKILL_KEYS)[number]
/** The levels R can be taken at (standard champions), and the points each spell can take. */
export const R_LEVELS: readonly number[] = [6, 11, 16]
const MAX_POINTS: Record<SkillKey, number> = { Q: 5, W: 5, E: 5, R: 3 }

/** Can `key` be taken at `level` (1-18) after `before` (the earlier levels)? R at 6 / 11 / 16 only, 5 points per spell (3 for R). */
export function canTakeSkill(before: readonly SkillKey[], key: SkillKey, level: number): boolean {
  const taken = before.filter((k) => k === key).length
  if (taken >= MAX_POINTS[key]) return false
  if (key === 'R') return R_LEVELS.filter((l) => l <= level).length > taken
  // A basic spell's rank cannot pass half the level, rounded up (rank 2 at level 3, 3 at 5…).
  return taken + 1 <= Math.ceil(level / 2)
}

/** Stored order → valid order: unknown keys dropped, stops at the first level that breaks the rules. */
export function normalizeSkillOrder(raw: unknown): SkillKey[] {
  const src = typeof raw === 'string' ? (raw.toUpperCase().match(/[QWER]/g) ?? []) : Array.isArray(raw) ? raw : []
  const out: SkillKey[] = []
  for (const k of src.slice(0, MAX_LEVEL)) {
    if (!(SKILL_KEYS as readonly unknown[]).includes(k)) break
    if (!canTakeSkill(out, k as SkillKey, out.length + 1)) break
    out.push(k as SkillKey)
  }
  return out
}

/** « Q > E > W »: the basic spells by the level they are maxed (5 points), else by points, else by first taken. */
export function skillPriority(order: readonly SkillKey[]): Array<'Q' | 'W' | 'E'> {
  const basics: Array<'Q' | 'W' | 'E'> = ['Q', 'W', 'E']
  const maxedAt = (k: SkillKey) => { let n = 0; for (let i = 0; i < order.length; i++) if (order[i] === k && ++n === 5) return i; return Infinity }
  const points = (k: SkillKey) => order.filter((x) => x === k).length
  const first = (k: SkillKey) => { const i = order.indexOf(k); return i < 0 ? Infinity : i }
  return order.length === 0 ? [] : [...basics].sort((a, b) => maxedAt(a) - maxedAt(b) || points(b) - points(a) || first(a) - first(b))
}

// ── Summoner spells (Chief 10/12: 2 spells, then up to 2 alternatives) ───────────────────────────────────────────

export interface SummonerAlt { key: string; replaces: 0 | 1 | null }
export interface SummonerPicks { main: string[]; alts: SummonerAlt[] }
export const SUMMONER_KEY = /^Summoner[A-Za-z]{2,30}$/

/** Stored picks → valid picks: 2 distinct main spells at most, 2 distinct alternatives not among them, « replaces » 0 / 1 / null. */
export function normalizeSummonerPicks(raw: unknown): SummonerPicks {
  const o = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {}
  const main: string[] = []
  for (const k of Array.isArray(o.main) ? o.main : []) if (typeof k === 'string' && SUMMONER_KEY.test(k) && !main.includes(k) && main.length < 2) main.push(k)
  const alts: SummonerAlt[] = []
  for (const a of Array.isArray(o.alts) ? o.alts : []) {
    const x = a && typeof a === 'object' ? (a as Record<string, unknown>) : {}
    const key = x.key
    if (typeof key !== 'string' || !SUMMONER_KEY.test(key) || main.includes(key) || alts.some((y) => y.key === key) || alts.length >= 2) continue
    const r = x.replaces === 0 || x.replaces === 1 ? x.replaces : null
    alts.push({ key, replaces: r != null && r < main.length ? r : null })
  }
  // Alternatives only make sense next to two main spells.
  return { main, alts: main.length === 2 ? alts : [] }
}

/** Adds a spell: to the main pair while it has fewer than two, then as an alternative (4 in total at most). */
export function addSummoner(p: SummonerPicks, key: string): SummonerPicks {
  if (!SUMMONER_KEY.test(key) || p.main.includes(key) || p.alts.some((a) => a.key === key)) return p
  if (p.main.length < 2) return { main: [...p.main, key], alts: p.alts }
  if (p.alts.length < 2) return { main: p.main, alts: [...p.alts, { key, replaces: null }] }
  return p
}

/** Removes a spell; removing a main spell promotes the first alternative in its place. */
export function removeSummoner(p: SummonerPicks, key: string): SummonerPicks {
  const i = p.main.indexOf(key)
  if (i >= 0) {
    const main = p.main.filter((k) => k !== key)
    const [first, ...rest] = p.alts
    if (first) main.splice(i, 0, first.key)
    return normalizeSummonerPicks({ main, alts: first ? rest.map((a) => ({ ...a, replaces: a.replaces === i ? null : a.replaces })) : p.alts.map((a) => ({ ...a, replaces: null })) })
  }
  return { main: p.main, alts: p.alts.filter((a) => a.key !== key) }
}

/** « Flash + Téléportation ou Barrière (à la place de Téléportation) » — the text kept in `summoners` and exported. */
export function summonerText(p: SummonerPicks, nameOf: (key: string) => string, words: { or: string; insteadOf: string } = { or: 'ou', insteadOf: 'à la place de' }): string {
  const main = p.main.map(nameOf).join(' + ')
  const alts = p.alts.map((a) => `${nameOf(a.key)}${a.replaces != null && p.main[a.replaces] ? ` (${words.insteadOf} ${nameOf(p.main[a.replaces])})` : ''}`)
  return [main, ...alts].filter(Boolean).join(` ${words.or} `).slice(0, MATCHUP_LIMITS.summoners)
}

// ── Rune build variants (Chief 10/12: « une variante liée au build de base, pour ce matchup seulement ») ────────────

export const isVariant = (p: Pick<RunePageRow, 'baseId'>): boolean => !!p.baseId

/** The page a card uses, the build it varies (when it is a variant and the base still exists), and whether it is one. */
export function resolveMatchupPage(card: Pick<MatchupRow, 'runePageId'> | null, pages: readonly RunePageRow[]): { page: RunePageRow; base: RunePageRow | null; variant: boolean } | null {
  const page = card?.runePageId ? pages.find((p) => p.id === card.runePageId) : undefined
  if (!page) return null
  const base = page.baseId ? pages.find((p) => p.id === page.baseId) ?? null : null
  return { page, base, variant: isVariant(page) }
}

/** What a variant changes from its base: the parts of the page that differ. */
export type PagePart = 'keystone' | 'primary' | 'secondary' | 'shards'
export function variantDiff(base: Pick<RunePageRow, 'perkIds' | 'primaryStyleId' | 'subStyleId'>, v: Pick<RunePageRow, 'perkIds' | 'primaryStyleId' | 'subStyleId'>): PagePart[] {
  const eq = (a: number[], b: number[]) => a.length === b.length && a.every((x, i) => x === b[i])
  const out: PagePart[] = []
  if (base.perkIds[0] !== v.perkIds[0] || base.primaryStyleId !== v.primaryStyleId) out.push('keystone')
  if (!eq(base.perkIds.slice(1, 4), v.perkIds.slice(1, 4))) out.push('primary')
  if (base.subStyleId !== v.subStyleId || !eq(base.perkIds.slice(4, 6), v.perkIds.slice(4, 6))) out.push('secondary')
  if (!eq(base.perkIds.slice(6, 9), v.perkIds.slice(6, 9))) out.push('shards')
  return out
}

/**
 * The pages a matchup card may pick: every build of its own, and the variants made for this very matchup (champion,
 * lane, opponent) — another matchup's variants stay out of the list.
 */
export function pagesForMatchup(pages: readonly RunePageRow[], champion: string, lane: Lane, opponent: string): RunePageRow[] {
  return pages.filter((p) => !isVariant(p) || (p.opponent === opponent && (p.champion == null || p.champion === champion) && (p.lane == null || p.lane === lane)))
}

/** A new variant of `base` for one matchup (the editor then changes what it needs). */
export function variantOf(base: RunePageRow, champion: string, lane: Lane, opponent: string, opponentName: string): RunePageInput & { id: null } {
  return {
    id: null, name: `${base.name} vs ${opponentName}`.slice(0, MATCHUP_LIMITS.runeName), champion, lane,
    primaryStyleId: base.primaryStyleId, subStyleId: base.subStyleId, perkIds: [...base.perkIds], note: base.note,
    baseId: base.id, opponent,
  }
}

/**
 * « Appliquer à tous les matchups »: the base build takes the variant's runes, every card using the variant goes back
 * to the base, and the variant is removed. Null when the variant has no base any more.
 */
export function applyVariantPlan(variantId: string, pages: readonly RunePageRow[], rows: readonly MatchupRow[]): { base: RunePageRow; deleteId: string; cards: string[] } | null {
  const v = pages.find((p) => p.id === variantId)
  const base = v?.baseId ? pages.find((p) => p.id === v.baseId) : undefined
  if (!v || !base) return null
  return {
    base: { ...base, primaryStyleId: v.primaryStyleId, subStyleId: v.subStyleId, perkIds: [...v.perkIds], keystoneId: v.perkIds[0] ?? base.keystoneId },
    deleteId: v.id,
    cards: rows.filter((r) => r.runePageId === v.id).map((r) => r.id),
  }
}

// ── Picked build items (Chief 10/12: icon picker with class filters, « premier retour ») ─────────────────────────

export interface BuildItems { start: number[]; firstBack: number[]; core: number[] }
export type BuildSlot = keyof BuildItems
const itemId = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 1000 && (v as number) <= 999_999

/** Stored ids → valid ids: the start may repeat an item (two potions), the first reset and the core do not. */
export function normalizeBuildItems(raw: unknown): BuildItems {
  const o = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {}
  const list = (v: unknown, max: number, unique: boolean) => {
    const out: number[] = []
    for (const x of Array.isArray(v) ? v : []) if (itemId(x) && (!unique || !out.includes(x)) && out.length < max) out.push(x)
    return out
  }
  return { start: list(o.start, MATCHUP_LIMITS.startItems, false), firstBack: list(o.firstBack, MATCHUP_LIMITS.buildItems, true), core: list(o.core, MATCHUP_LIMITS.buildItems, true) }
}
export const buildItemsCount = (b: BuildItems | undefined): number => (b ? b.start.length + b.firstBack.length + b.core.length : 0)

/** Adds an item to a field (at most 4 at the start, 6 elsewhere; no repeat but at the start). */
export function addBuildItem(b: BuildItems, slot: BuildSlot, id: number): BuildItems {
  return normalizeBuildItems({ ...b, [slot]: [...b[slot], id] })
}
export function removeBuildItemAt(b: BuildItems, slot: BuildSlot, index: number): BuildItems {
  return { ...b, [slot]: b[slot].filter((_, i) => i !== index) }
}
/** Moves an item one place left (-1) or right (+1) in its field (the core's order matters). */
export function moveBuildItem(b: BuildItems, slot: BuildSlot, index: number, dir: -1 | 1): BuildItems {
  const l = [...b[slot]]
  const j = index + dir
  if (j < 0 || j >= l.length) return b
  ;[l[index], l[j]] = [l[j], l[index]]
  return { ...b, [slot]: l }
}
/** The text kept in build.<slot>: « Doran's Shield + Health Potion » (start, first reset) or « A → B → C » (core). */
export function buildItemsText(ids: readonly number[], slot: BuildSlot, nameOf: (id: number) => string): string {
  return ids.map(nameOf).join(slot === 'core' ? ' → ' : ' + ').slice(0, MATCHUP_LIMITS.buildField)
}

// ── Less typing (user 10/12: « le remplir en faisant le moins d'effort possible ») ───────────────────────────────

/**
 * A new card starts from the player's most recent card of the same champion and lane: its runes (unless they were a
 * variant made for another matchup), summoners, items and skill order — what rarely changes from one matchup to the
 * next. The matchup-specific parts (recap, trades, timings…) stay empty. Null when there is nothing to start from.
 */
export function prefillFromLastCard(rows: readonly MatchupRow[], pages: readonly RunePageRow[], champion: string, lane: Lane, opponent: string): { from: string; runePageId: string | null; content: MatchupContent } | null {
  const mine = rows
    .filter((r) => r.champion === champion && r.lane === lane && r.opponent !== opponent)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  const has = (r: MatchupRow) => !!r.runePageId || r.content.summonerPicks.main.length > 0 || buildItemsCount(r.content.buildItems) > 0 || r.content.skillOrder.length > 0
  const src = mine.find(has)
  if (!src) return null
  const page = src.runePageId ? pages.find((p) => p.id === src.runePageId) : undefined
  // Another matchup's variant: start from the build it varies instead.
  const runePageId = page ? (page.baseId ? (pages.some((p) => p.id === page.baseId) ? page.baseId : null) : page.id) : null
  const c = src.content
  return {
    from: src.opponent,
    runePageId: runePageId ?? null,
    content: {
      ...emptyContent(),
      summoners: c.summoners, summonerPicks: c.summonerPicks,
      build: { start: c.build.start, firstBack: c.build.firstBack, core: c.build.core, situational: '' },
      buildItems: c.buildItems, skillOrder: c.skillOrder,
    },
  }
}

/** Which of the sheet's four steps hold something (the tabs' check marks). */
export function stepsFilled(c: MatchupContent, runePageId: string | null): { essentials: boolean; build: boolean; lane: boolean; wincon: boolean } {
  return {
    essentials: !!(c.recap.trim() || c.earlyPrio || c.lvl6 || runePageId || c.summonerPicks.main.length || c.general.trim()),
    build: buildItemsCount(c.buildItems) > 0 || !!(c.build.situational.trim() || c.skillOrder.length || c.trades.trim()),
    lane: !!(c.patterns.trim() || c.timings.length),
    wincon: !!(c.spells.length || c.watch.trim() || c.abuse.trim() || c.never.trim() || c.guides.length),
  }
}
