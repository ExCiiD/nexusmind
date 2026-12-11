import { BrowserWindow, dialog } from 'electron'
import { writeFileSync } from 'node:fs'
import { z } from 'zod'
import { getPrisma } from '../database'
import { validatedHandle, id } from './validate'
import { getDataDragonVersion } from '../dataDragon'
import { lcuImportRunePage, type LcuRuneResult } from '../lcuClient'
import { runePageSlot } from '../runePageSlot'
import { getSupabase, requireSessionUserId } from '../cloud/supabase'
import { setAutoRunesEnabled } from '../matchupRunes'
import { LIVE_WINDOW_KEY, openLiveWindow, readLiveWindowPref, setLiveWindowPref } from '../matchupLive'
import {
  LANES, VERDICTS, applyVariantPlan, isContentEmpty, lcuPageBody, normalizeContent, normalizeRunePage, parsePerkIds, parseRunesReforged,
  perkNameMap, runePageProblem, CHAMPION_KEY, type Lane, type MatchupRow, type RunePageInput, type RunePageRow, type RuneStyle, type Verdict,
} from '../../../src/lib/matchupBoardCore'
import { boardCsv, boardHtml, pdfFooter, type ExportLang } from '../../../src/lib/matchupExportCore'
import { googleSheetCsvUrl, IMPORT_LIMITS } from '../../../src/lib/matchupImportCore'
import { readMatchupReviewTimeline, type MatchupReviewTimeline } from '../../../src/lib/matchupTimingCore'
import { ownPuuids, readMatch, readTimeline } from '../matchStore'
import { buildSharePayload, createShareCode, listMyShareCodes, listSharedBoards, readShareCode, revokeShareCode, shareBoard, unshareBoard, type MyShareCode, type SharedBoard } from '../../../src/lib/matchupShareCore'

/**
 * « Fiches matchup » (DECISIONS 10/12/2026): the player's boards (MatchupNote) and rune pages (RunePage), stored locally
 * and synced like the rest of their data; the exports (CSV, PDF); the import of a saved page into the League client;
 * the copy of one board shared with a group (matchup_boards_shared, members only). Pure rules: src/lib/matchup*Core.ts.
 */

export const AUTO_RUNES_KEY = 'matchups.autoRunes'

async function activeUserId(): Promise<string> {
  const user = await getPrisma().user.findFirst({ where: { isActive: true }, select: { id: true } })
  if (!user) throw new Error('No user found')
  return user.id
}

type NoteRow = NonNullable<Awaited<ReturnType<ReturnType<typeof getPrisma>['matchupNote']['findFirst']>>>
type PageRow = NonNullable<Awaited<ReturnType<ReturnType<typeof getPrisma>['runePage']['findFirst']>>>

const toMatchup = (r: NoteRow): MatchupRow | null => {
  if (!(LANES as readonly string[]).includes(r.lane) || !CHAMPION_KEY.test(r.champion) || !CHAMPION_KEY.test(r.opponent)) return null
  return {
    id: r.id, champion: r.champion, lane: r.lane as Lane, opponent: r.opponent,
    verdict: (VERDICTS as readonly string[]).includes(r.verdict ?? '') ? (r.verdict as Verdict) : null,
    runePageId: r.runePageId, content: normalizeContent(r.content), updatedAt: r.updatedAt.toISOString(),
  }
}
const toPage = (r: PageRow): RunePageRow => ({
  id: r.id, name: r.name, champion: r.champion, lane: (LANES as readonly string[]).includes(r.lane ?? '') ? (r.lane as Lane) : null,
  primaryStyleId: r.primaryStyleId, subStyleId: r.subStyleId, perkIds: parsePerkIds(r.perkIds), keystoneId: r.keystoneId,
  note: r.note, updatedAt: r.updatedAt.toISOString(), baseId: r.baseId ?? null, opponent: r.opponent ?? null,
})

export async function loadBoards(userId: string): Promise<{ rows: MatchupRow[]; pages: RunePageRow[] }> {
  const prisma = getPrisma()
  const [notes, pages] = await Promise.all([
    prisma.matchupNote.findMany({ where: { userId }, orderBy: { updatedAt: 'desc' }, take: 5000 }),
    prisma.runePage.findMany({ where: { userId }, orderBy: { updatedAt: 'desc' }, take: 1000 }),
  ])
  return { rows: notes.map(toMatchup).filter((r): r is MatchupRow => !!r), pages: pages.map(toPage) }
}

// ── The rune tree (Data Dragon runesReforged.json, current patch), cached per language ──────────────────────────────
const trees = new Map<string, { at: number; styles: RuneStyle[] }>()
export async function runeTree(lang: ExportLang = 'fr'): Promise<RuneStyle[]> {
  const cached = trees.get(lang)
  if (cached && Date.now() - cached.at < 6 * 3600_000) return cached.styles
  try {
    const v = await getDataDragonVersion()
    if (!/^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(v)) throw new Error('version')
    const r = await fetch(`https://ddragon.leagueoflegends.com/cdn/${v}/data/${lang === 'en' ? 'en_US' : 'fr_FR'}/runesReforged.json`)
    if (!r.ok) throw new Error(`status ${r.status}`)
    const styles = parseRunesReforged(await r.json())
    if (styles.length) trees.set(lang, { at: Date.now(), styles })
    return styles
  } catch {
    return cached?.styles ?? []
  }
}

const SHARD_FR: Record<string, string> = { adaptive: 'Force adaptative', attackSpeed: "Vitesse d'attaque", haste: 'Accélération de compétence', moveSpeed: 'Vitesse de déplacement', healthScaling: 'PV croissants', health: 'PV', tenacity: 'Ténacité et résistance aux ralentissements' }
const SHARD_EN: Record<string, string> = { adaptive: 'Adaptive Force', attackSpeed: 'Attack Speed', haste: 'Ability Haste', moveSpeed: 'Move Speed', healthScaling: 'Health Scaling', health: 'Health', tenacity: 'Tenacity and Slow Resist' }

// ── Exports ──────────────────────────────────────────────────────────────────────────────────────────────────────
async function saveAs(parent: BrowserWindow | null, name: string, ext: 'csv' | 'pdf'): Promise<string | null> {
  const opts = { defaultPath: `${name.replace(/[^\p{L}\p{N} _-]+/gu, '').trim().slice(0, 60) || 'matchups'}.${ext}`, filters: [{ name: ext.toUpperCase(), extensions: [ext] }] }
  const r = parent ? await dialog.showSaveDialog(parent, opts) : await dialog.showSaveDialog(opts)
  return r.canceled || !r.filePath ? null : r.filePath
}

export async function exportBoard(
  parent: BrowserWindow | null, champion: string, lane: Lane, format: 'csv' | 'pdf', lang: ExportLang, names: Record<string, string>,
): Promise<'ok' | 'canceled' | 'empty'> {
  const userId = await activeUserId()
  const { rows, pages } = await loadBoards(userId)
  if (!rows.some((r) => r.champion === champion && r.lane === lane)) return 'empty'
  const styles = await runeTree(lang)
  const perkNames = Object.fromEntries(perkNameMap(styles, (k) => (lang === 'en' ? SHARD_EN : SHARD_FR)[k] ?? k))
  const board = { champion, lane, rows, pages, perkNames, lang, names, at: Date.now() }
  const laneName = { top: 'Top', jgl: 'Jungle', mid: 'Mid', adc: 'ADC', supp: 'Support' }[lane]
  const path = await saveAs(parent, `${names[champion] ?? champion} ${laneName} matchups`, format)
  if (!path) return 'canceled'
  if (format === 'csv') { writeFileSync(path, boardCsv(board), 'utf8'); return 'ok' }
  // A hidden window with nothing of the app: no preload, sandboxed, no script, no navigation (as externalRofl.ts).
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: false } })
  try {
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    win.webContents.on('will-navigate', (e) => e.preventDefault())
    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(boardHtml(board))}`)
    const pdf = await win.webContents.printToPDF({
      pageSize: 'A4', printBackground: true, preferCSSPageSize: true,
      displayHeaderFooter: true, headerTemplate: '<span></span>', footerTemplate: pdfFooter(lang),
    })
    writeFileSync(path, pdf)
    return 'ok'
  } finally {
    win.destroy()
  }
}

// ── Schemas ──────────────────────────────────────────────────────────────────────────────────────────────────────
const lane = z.enum(LANES)
const champion = z.string().regex(CHAMPION_KEY)
const verdict = z.enum(VERDICTS).nullable()
const content = z.unknown().refine((v) => JSON.stringify(v ?? null).length <= 40_000, 'too large')
const perkId = z.number().int().positive().max(99_999)
const pageInput = z.object({
  id: id.nullable().optional(),
  name: z.string().max(200),
  champion: champion.nullable(),
  lane: lane.nullable(),
  primaryStyleId: perkId,
  subStyleId: perkId,
  perkIds: z.array(perkId).length(9),
  note: z.string().max(2000),
  baseId: id.nullable().optional(),
  opponent: champion.nullable().optional(),
}).strict()
const names = z.record(z.string().regex(CHAMPION_KEY), z.string().max(40)).refine((v) => Object.keys(v).length <= 400, 'too many')

export function registerMatchupsHandlers() {
  validatedHandle('matchups:list', z.tuple([]), async () => loadBoards(await activeUserId()))

  validatedHandle(
    'matchups:save',
    z.tuple([z.object({ champion, lane, opponent: champion, verdict, runePageId: id.nullable(), content }).strict()]),
    async (_e, input): Promise<MatchupRow | null> => {
      const userId = await activeUserId()
      const prisma = getPrisma()
      if (input.champion === input.opponent) throw new Error('SAME_CHAMPION')
      if (input.runePageId && !(await prisma.runePage.findFirst({ where: { id: input.runePageId, userId }, select: { id: true } }))) throw new Error('NOT_FOUND')
      const data = { verdict: input.verdict, runePageId: input.runePageId, content: JSON.stringify(normalizeContent(input.content)) }
      const where = { userId_champion_lane_opponent: { userId, champion: input.champion, lane: input.lane, opponent: input.opponent } }
      const row = await prisma.matchupNote.upsert({ where, create: { userId, champion: input.champion, lane: input.lane, opponent: input.opponent, ...data }, update: data })
      return toMatchup(row)
    },
  )

  validatedHandle('matchups:delete', z.tuple([id]), async (_e, noteId) => {
    const userId = await activeUserId()
    await getPrisma().matchupNote.deleteMany({ where: { id: noteId, userId } })
    return true
  })

  validatedHandle('rune-pages:save', z.tuple([pageInput]), async (_e, input): Promise<RunePageRow> => {
    const userId = await activeUserId()
    const prisma = getPrisma()
    const page: RunePageInput = normalizeRunePage(input as RunePageInput)
    // Checked against the current tree; offline (no tree), only the shape is checked (9 ids, zod) and the shards.
    const styles = await runeTree('fr')
    const problem = styles.length ? runePageProblem(page, styles) : (page.name ? null : 'name')
    if (problem) throw new Error(`INVALID_PAGE:${problem}`)
    const data = { ...page, keystoneId: page.perkIds[0], perkIds: JSON.stringify(page.perkIds) }
    if (input.id) {
      const existing = await prisma.runePage.findFirst({ where: { id: input.id, userId }, select: { id: true } })
      if (!existing) throw new Error('NOT_FOUND')
      return toPage(await prisma.runePage.update({ where: { id: input.id }, data }))
    }
    if ((await prisma.runePage.count({ where: { userId } })) >= 500) throw new Error('TOO_MANY')
    return toPage(await prisma.runePage.create({ data: { userId, ...data } }))
  })

  // Chief 10/12: « Appliquer à tous les matchups » — the base build takes the variant's runes, the cards that used the
  // variant go back to the base, the variant goes.
  validatedHandle('rune-pages:apply-variant', z.tuple([id]), async (_e, variantId) => {
    const userId = await activeUserId()
    const prisma = getPrisma()
    const { rows, pages } = await loadBoards(userId)
    const plan = applyVariantPlan(variantId, pages, rows)
    if (!plan) return false
    await prisma.$transaction([
      prisma.runePage.update({ where: { id: plan.base.id }, data: { primaryStyleId: plan.base.primaryStyleId, subStyleId: plan.base.subStyleId, keystoneId: plan.base.keystoneId, perkIds: JSON.stringify(plan.base.perkIds) } }),
      prisma.matchupNote.updateMany({ where: { userId, id: { in: plan.cards } }, data: { runePageId: plan.base.id } }),
      prisma.runePage.deleteMany({ where: { id: plan.deleteId, userId } }),
    ])
    return true
  })

  validatedHandle('rune-pages:delete', z.tuple([id]), async (_e, pageId) => {
    const userId = await activeUserId()
    const prisma = getPrisma()
    await prisma.$transaction([
      prisma.matchupNote.updateMany({ where: { userId, runePageId: pageId }, data: { runePageId: null } }),
      // A deleted build's variants stay, as builds of their own.
      prisma.runePage.updateMany({ where: { userId, baseId: pageId }, data: { baseId: null } }),
      prisma.runePage.deleteMany({ where: { id: pageId, userId } }),
    ])
    return true
  })

  // « Importer dans le client »: the player's own saved page, on their click.
  validatedHandle('rune-pages:import', z.tuple([id]), async (_e, pageId): Promise<LcuRuneResult | 'not-found'> => {
    const userId = await activeUserId()
    const row = await getPrisma().runePage.findFirst({ where: { id: pageId, userId } })
    if (!row) return 'not-found'
    const page = toPage(row)
    const styles = await runeTree('fr')
    if (page.perkIds.length !== 9 || (styles.length && runePageProblem(page, styles))) return 'refused'
    return lcuImportRunePage(lcuPageBody(page), runePageSlot)
  })

  validatedHandle('matchups:export', z.tuple([champion, lane, z.enum(['csv', 'pdf']), z.enum(['fr', 'en']), names]),
    (event, champ, ln, format, lang, nm) => exportBoard(BrowserWindow.fromWebContents(event.sender), champ, ln, format, lang, nm))

  validatedHandle('matchups:settings', z.tuple([]), async () => {
    const userId = await activeUserId()
    const row = await getPrisma().userPreference.findUnique({ where: { userId_key: { userId, key: AUTO_RUNES_KEY } }, select: { value: true } })
    return { autoRunes: row?.value === 'true', liveWindow: await readLiveWindowPref() }
  })

  validatedHandle('matchups:set-settings', z.tuple([z.object({ autoRunes: z.boolean(), liveWindow: z.enum(['ask', 'on', 'off']) }).partial().strict()]), async (_e, s) => {
    const userId = await activeUserId()
    const put = (key: string, value: string) => getPrisma().userPreference.upsert({ where: { userId_key: { userId, key } }, create: { userId, key, value }, update: { value } })
    if (s.autoRunes !== undefined) { await put(AUTO_RUNES_KEY, s.autoRunes ? 'true' : 'false'); setAutoRunesEnabled(s.autoRunes) }
    if (s.liveWindow !== undefined) { await put(LIVE_WINDOW_KEY, s.liveWindow); setLiveWindowPref(s.liveWindow) }
    const row = await getPrisma().userPreference.findUnique({ where: { userId_key: { userId, key: AUTO_RUNES_KEY } }, select: { value: true } })
    return { autoRunes: row?.value === 'true', liveWindow: await readLiveWindowPref() }
  })

  // « Fiche matchup sur le 2e écran », opened by the player (the page's button, or « Oui » to the question).
  validatedHandle('matchups:live-open', z.tuple([]), () => { openLiveWindow(); return true })

  // ── Sharing one board with a group (RLS: members read, the owner writes) ──
  validatedHandle('matchups:share', z.tuple([id, champion, lane]), async (_e, groupId, champ, ln) => {
    const uid = await requireSessionUserId()
    const { rows, pages } = await loadBoards(await activeUserId())
    const payload = buildSharePayload(champ, ln, rows, pages)
    if (payload.cards.length === 0 || payload.cards.every((c) => isContentEmpty(c.content) && !c.verdict && !c.runePageId)) return 'empty' as const
    await shareBoard(getSupabase(), uid, groupId, champ, ln, payload)
    return 'ok' as const
  })
  validatedHandle('matchups:unshare', z.tuple([id, champion, lane]), async (_e, groupId, champ, ln) => {
    await unshareBoard(getSupabase(), await requireSessionUserId(), groupId, champ, ln)
    return true
  })
  // DECISIONS 10/12 « Fiches matchup en partie et en review »: a game's lane matchup, both sides' level-ups and
  // purchases (local match + timeline only: no Riot call), and the player's card for it. Null without a timeline.
  validatedHandle('matchups:review-context', z.tuple([id]), async (_e, gameId): Promise<{ timeline: MatchupReviewTimeline; card: MatchupRow | null } | null> => {
    const userId = await activeUserId()
    const prisma = getPrisma()
    const game = await prisma.game.findFirst({ where: { id: gameId, session: { userId } }, select: { matchId: true } })
    if (!game?.matchId) return null
    const [match, timeline, puuids] = await Promise.all([readMatch(prisma, game.matchId), readTimeline(prisma, game.matchId), ownPuuids(prisma)])
    const tl = match && timeline ? readMatchupReviewTimeline(match, timeline, puuids) : null
    if (!tl) return null
    const { rows } = await loadBoards(userId)
    const card = tl.lane && tl.opponent ? rows.find((r) => r.champion === tl.champion && r.lane === tl.lane && r.opponent === tl.opponent) ?? null : null
    return { timeline: tl, card }
  })
  // User 10/12: fill several cards at once from a Google Sheet the player shared by link. Only docs.google.com share
  // links are accepted (rebuilt as the CSV export URL here, never a URL from the renderer as is); the answer must come
  // back from Google's own hosts as CSV, 2 MB at most, 15 s at most. A sheet that needs a sign-in answers 'private'.
  validatedHandle('matchups:fetch-sheet', z.tuple([z.string().max(500)]), async (_e, url): Promise<{ ok: true; text: string } | { ok: false; reason: 'bad-link' | 'private' | 'not-found' | 'failed' }> => {
    const csvUrl = googleSheetCsvUrl(url)
    if (!csvUrl) return { ok: false, reason: 'bad-link' }
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 15_000)
    try {
      const r = await fetch(csvUrl, { redirect: 'follow', signal: ctrl.signal, credentials: 'omit', headers: { Accept: 'text/csv' } })
      const host = (() => { try { return new URL(r.url).hostname } catch { return '' } })()
      if (host === 'accounts.google.com') return { ok: false, reason: 'private' }
      if (host !== 'docs.google.com' && !host.endsWith('.googleusercontent.com')) return { ok: false, reason: 'failed' }
      if (r.status === 404) return { ok: false, reason: 'not-found' }
      if (r.status === 401 || r.status === 403) return { ok: false, reason: 'private' }
      if (!r.ok) return { ok: false, reason: 'failed' }
      const type = r.headers.get('content-type') ?? ''
      if (type.includes('text/html')) return { ok: false, reason: 'private' }
      const len = Number(r.headers.get('content-length') ?? 0)
      if (len > IMPORT_LIMITS.bytes) return { ok: false, reason: 'failed' }
      const text = (await r.text()).slice(0, IMPORT_LIMITS.bytes)
      return /^\s*<(!doctype|html)/i.test(text) ? { ok: false, reason: 'private' } : { ok: true, text }
    } catch {
      return { ok: false, reason: 'failed' }
    } finally {
      clearTimeout(timer)
    }
  })

  // User 10/12: share one board with any Ascend player by a code (a copy; supabase …230100_matchup_board_links.sql).
  const shareCode = z.string().regex(/^[A-Za-z0-9]{16}$/)
  validatedHandle('matchups:code-create', z.tuple([champion, lane]), async (_e, champ, ln): Promise<{ ok: true; code: string } | { ok: false; reason: 'empty' | 'limit' | 'failed' }> => {
    await requireSessionUserId()
    const { rows, pages } = await loadBoards(await activeUserId())
    const payload = buildSharePayload(champ, ln, rows, pages)
    if (payload.cards.length === 0 || payload.cards.every((c) => isContentEmpty(c.content) && !c.verdict && !c.runePageId)) return { ok: false, reason: 'empty' }
    try { return { ok: true, code: await createShareCode(getSupabase(), champ, ln, payload) } } catch (e) { return { ok: false, reason: (e as Error).message === 'LIMIT' ? 'limit' : 'failed' } }
  })
  validatedHandle('matchups:code-read', z.tuple([shareCode]), async (_e, code): Promise<{ ok: true; board: SharedBoard | null } | { ok: false; reason: 'limit' | 'failed' }> => {
    await requireSessionUserId()
    try { return { ok: true, board: await readShareCode(getSupabase(), code) } } catch (e) { return { ok: false, reason: (e as Error).message === 'LIMIT' ? 'limit' : 'failed' } }
  })
  validatedHandle('matchups:codes', z.tuple([]), async (): Promise<MyShareCode[]> => { await requireSessionUserId(); return listMyShareCodes(getSupabase()) })
  validatedHandle('matchups:code-revoke', z.tuple([shareCode]), async (_e, code) => { await requireSessionUserId(); return revokeShareCode(getSupabase(), code) })

  validatedHandle('matchups:shared', z.tuple([id]), async (_e, groupId): Promise<SharedBoard[]> => listSharedBoards(getSupabase(), groupId))
}
