/**
 * 03/12/2026 · session sheets of outside games (DECISIONS 03/12, docs/prod/RAPPORT_ROFL_EXTERIEURS_03-12.md): the
 * files, the local database and the exports. Rules in externalRoflCore.ts (pure).
 *  - Import: several .rofl at once, chosen in the main process's dialog (the renderer never sends a path); each read with
 *    bounded reads (roflImport.readRoflFile), current season only, fingerprinted (size, SHA-256), never copied.
 *  - Local only: ExternalSeries / ExternalGame are in no sync table and no backup (raw Riot puuids).
 *  - « Lancer le replay »: the original file when it is still there and identical, else the dialog of case (b)
 *    (replayWatch.launchReplay: same checks before and after the copy, Cyber RP1-RP6).
 *  - Exports: CSV (no dependency) and PDF (webContents.printToPDF in a hidden window without preload nor script).
 * Only codes and plain data leave this module: no path.
 */
import { BrowserWindow, dialog } from 'electron'
import { createHash } from 'node:crypto'
import { createReadStream, lstatSync, realpathSync, writeFileSync } from 'node:fs'
import { basename, resolve } from 'node:path'
import { getPrisma } from './database'
import { readRoflFile } from './roflImport'
import { matchIdFromRoflName, type RoflPlayer } from './roflCore'
import { participantsFromRofl } from './customGameImportCore'
import { launchReplay } from './replayWatch'
import type { ReplayWatchCode } from './replayWatchCore'
import {
  DEFAULT_PDF_OPTIONS, MAX_DROPPED_FILES, PDF_FOOTER, buildExternalSheet, buildOpponentSheet, defaultOrder, droppedPathProblem, externalSheetCsv,
  externalSheetHtml, followedOf, isCurrentSeason, sideOf, type ExternalGameData, type ExternalPdfOptions, type ExternalSheet,
} from './externalRoflCore'

export const MAX_GAMES_PER_SERIES = 7
/** Files read (parsed and hashed) per import at most; the rest is skipped unread (Cyber EX1). */
export const MAX_FILES_PER_IMPORT = 20

export interface ExternalImportResult {
  seriesId: string | null
  added: number
  /** Files left out, with why (no path: the file's base name only). */
  skipped: Array<{ file: string; reason: 'not-a-replay' | 'old-season' | 'duplicate' | 'too-many' }>
}

export interface ExternalSeriesSummary { id: string; name: string; games: number; createdAt: string }

export interface ExternalSeriesView {
  id: string
  name: string
  followedRiotIds: string[]
  games: Array<{ id: string; position: number; matchId: string | null; gameVersion: string; gameLengthMs: number; fileDate: string | null; ourTeamId: 100 | 200 | null; players: RoflPlayer[]; videoRecordingId?: string | null }>
  /** The followed team's sheet; `opponent`: the other side's, same builders (games without a known side left out). */
  sheet: ExternalSheet & { opponent: ExternalSheet }
  createdAt: string
}

function sha256(path: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const h = createHash('sha256')
    createReadStream(path).on('data', (c) => h.update(c)).on('end', () => resolve(h.digest('hex'))).on('error', reject)
  })
}

const parsePlayers = (json: string): RoflPlayer[] => {
  try { const v = JSON.parse(json); return Array.isArray(v) ? v : [] } catch { return [] }
}
const parseFollowed = (json: string): string[] => {
  try { const v = JSON.parse(json); return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 10) : [] } catch { return [] }
}

async function gamesOf(seriesId: string): Promise<ExternalGameData[]> {
  const rows = await getPrisma().externalGame.findMany({ where: { seriesId }, orderBy: { position: 'asc' } })
  return rows.map((r) => ({
    id: r.id, position: r.position, matchId: r.matchId, gameVersion: r.gameVersion, gameLengthMs: r.gameLengthMs,
    fileDate: r.fileDate ? r.fileDate.getTime() : null, players: parsePlayers(r.playersJson),
    ourTeamId: r.ourTeamId === 100 || r.ourTeamId === 200 ? r.ourTeamId : null,
  }))
}

/**
 * Imports replays into a series (a new one when `seriesId` is null). The followed team is the side 100 of G1 until the
 * user corrects it; each game's side is then the one holding 3 of its players.
 */
export async function importExternalReplays(parent: BrowserWindow | null, seriesId: string | null, name: string | null, now: number = Date.now()): Promise<ExternalImportResult | { canceled: true }> {
  const opts = { title: 'Replays (.rofl)', properties: ['openFile' as const, 'multiSelections' as const], filters: [{ name: 'League of Legends replay', extensions: ['rofl'] }] }
  const pick = parent ? await dialog.showOpenDialog(parent, opts) : await dialog.showOpenDialog(opts)
  if (pick.canceled || pick.filePaths.length === 0) return { canceled: true }
  return importFiles(pick.filePaths, seriesId, name, [], now)
}

/**
 * 03/12/2026 · drag and drop from the file explorer (Front lot 21). The paths come from the renderer
 * (webUtils.getPathForFile in the preload), so each one is checked before it is read, then goes through the dialog's
 * own rules (readRoflFile: header first, bounded reads; current season; SHA-256; duplicates; 7 games a series):
 * a local absolute « .rofl » path (droppedPathProblem), at most 7, a regular file (no link, no junction on the way:
 * its real path is the path given), nothing else. A refused path is reported with its base name only.
 */
export async function importExternalPaths(seriesId: string | null, paths: readonly string[], name: string | null = null, now: number = Date.now()): Promise<ExternalImportResult> {
  const ok: string[] = []
  const refused: ExternalImportResult['skipped'] = []
  for (const [i, p] of paths.entries()) {
    const file = typeof p === 'string' ? basename(p).slice(0, 120) : '?'
    if (i >= MAX_DROPPED_FILES) { refused.push({ file, reason: 'too-many' }); continue }
    const problem = droppedPathProblem(p)
    if (problem) { refused.push({ file, reason: 'not-a-replay' }); continue }
    try {
      const st = lstatSync(p)
      const real = realpathSync.native(p)
      if (!st.isFile() || st.isSymbolicLink() || resolve(real).toLowerCase() !== resolve(p).toLowerCase()) { refused.push({ file, reason: 'not-a-replay' }); continue }
    } catch { refused.push({ file, reason: 'not-a-replay' }); continue }
    ok.push(p)
  }
  if (ok.length === 0) return { seriesId, added: 0, skipped: refused }
  return importFiles(ok, seriesId, name, refused, now)
}

/** The import itself, for the dialog's files and the dropped ones (already checked). */
async function importFiles(filePaths: readonly string[], seriesId: string | null, name: string | null, refused: ExternalImportResult['skipped'], now: number): Promise<ExternalImportResult> {
  const pick = { filePaths }
  const prisma = getPrisma()
  const existing = seriesId ? await prisma.externalSeries.findUnique({ where: { id: seriesId } }) : null
  if (seriesId && !existing) return { seriesId: null, added: 0, skipped: [...refused] }
  const already = existing ? await prisma.externalGame.findMany({ where: { seriesId: existing.id }, select: { fileSha256: true, position: true } }) : []
  const known = new Set(already.map((g) => g.fileSha256))
  const skipped: ExternalImportResult['skipped'] = [...refused]
  const read: Array<{ path: string; name: string; matchId: string | null; fileDate: number | null; size: number; hash: string; parsed: ReturnType<typeof readRoflFile> }> = []
  for (const path of pick.filePaths.slice(MAX_FILES_PER_IMPORT)) skipped.push({ file: basename(path), reason: 'too-many' })
  for (const path of pick.filePaths.slice(0, MAX_FILES_PER_IMPORT)) {
    const file = basename(path)
    let parsed: ReturnType<typeof readRoflFile>
    try { parsed = readRoflFile(path) } catch { skipped.push({ file, reason: 'not-a-replay' }); continue }
    if (!isCurrentSeason(parsed.header.gameVersion, now)) { skipped.push({ file, reason: 'old-season' }); continue }
    const hash = await sha256(path).catch(() => null)
    if (!hash) { skipped.push({ file, reason: 'not-a-replay' }); continue }
    if (known.has(hash) || read.some((r) => r.hash === hash)) { skipped.push({ file, reason: 'duplicate' }); continue }
    let fileDate: number | null = null
    try { const st = lstatSync(path); fileDate = (st.birthtimeMs || st.mtimeMs) || null } catch { /* no date */ }
    read.push({ path, name: file, matchId: matchIdFromRoflName(file), fileDate, size: parsed.size, hash, parsed })
  }
  const room = MAX_GAMES_PER_SERIES - already.length
  const ordered = defaultOrder(read)
  for (const r of ordered.slice(Math.max(0, room))) skipped.push({ file: r.name, reason: 'too-many' })
  const kept = ordered.slice(0, Math.max(0, room))
  if (kept.length === 0) return { seriesId: existing?.id ?? null, added: 0, skipped }

  let followed = existing ? parseFollowed(existing.followedRiotIds) : []
  if (followed.length === 0) followed = followedOf(kept[0].parsed.meta.players, 100)
  const series = existing
    ? await prisma.externalSeries.update({ where: { id: existing.id }, data: { followedRiotIds: JSON.stringify(followed) } })
    : await prisma.externalSeries.create({ data: { name: (name ?? '').trim().slice(0, 80) || 'Série importée', followedRiotIds: JSON.stringify(followed) } })
  const start = already.length ? Math.max(...already.map((g) => g.position)) + 1 : 0
  for (const [i, r] of kept.entries()) {
    await prisma.externalGame.create({
      data: {
        seriesId: series.id, position: start + i, matchId: r.matchId, gameVersion: r.parsed.header.gameVersion,
        gameLengthMs: r.parsed.meta.gameLengthMs, fileDate: r.fileDate ? new Date(r.fileDate) : null,
        filePath: r.path, fileSize: r.size, fileSha256: r.hash, playersJson: JSON.stringify(r.parsed.meta.players),
        ourTeamId: sideOf(r.parsed.meta.players, followed),
      },
    })
  }
  return { seriesId: series.id, added: kept.length, skipped }
}

export async function listExternalSeries(): Promise<ExternalSeriesSummary[]> {
  const rows = await getPrisma().externalSeries.findMany({ orderBy: { createdAt: 'desc' }, include: { _count: { select: { games: true } } } })
  return rows.map((r) => ({ id: r.id, name: r.name, games: r._count.games, createdAt: r.createdAt.toISOString() }))
}

export async function getExternalSeries(seriesId: string): Promise<ExternalSeriesView | null> {
  const series = await getPrisma().externalSeries.findUnique({ where: { id: seriesId } })
  if (!series) return null
  const games = await gamesOf(seriesId)
  const followed = parseFollowed(series.followedRiotIds)
  // 03/12 « Garder en vidéo »: the video kept from each game's replay, if any (replayKeep.ts).
  const videos = new Map((await getPrisma().replayVideo.findMany({ where: { externalGameId: { in: games.map((g) => g.id) } }, select: { externalGameId: true, recordingId: true } }).catch(() => []))
    .map((v) => [v.externalGameId, v.recordingId]))
  return {
    id: series.id, name: series.name, followedRiotIds: followed, createdAt: series.createdAt.toISOString(),
    // The raw Riot puuid stays in the main process (Cyber M1): the screens get the players without it.
    games: games.map((g) => ({ ...g, fileDate: g.fileDate ? new Date(g.fileDate).toISOString() : null, players: g.players.map((p) => ({ ...p, puuid: null })), videoRecordingId: videos.get(g.id) ?? null })),
    sheet: { ...buildExternalSheet(games, followed), opponent: buildOpponentSheet(games) },
  }
}

export async function renameExternalSeries(seriesId: string, name: string): Promise<void> {
  await getPrisma().externalSeries.update({ where: { id: seriesId }, data: { name: name.trim().slice(0, 80) || 'Série importée' } })
}

/** The new order G1, G2…: every game of the series, each once. */
export async function reorderExternalGames(seriesId: string, gameIds: string[]): Promise<void> {
  const games = await getPrisma().externalGame.findMany({ where: { seriesId }, select: { id: true } })
  const ids = new Set(games.map((g) => g.id))
  if (gameIds.length !== ids.size || new Set(gameIds).size !== gameIds.length || gameIds.some((id) => !ids.has(id))) throw new Error('INVALID')
  await getPrisma().$transaction(gameIds.map((id, position) => getPrisma().externalGame.update({ where: { id }, data: { position } })))
}

/** Corrects the followed team (its players' Riot IDs); every game's side is recomputed. */
export async function setExternalFollowed(seriesId: string, riotIds: string[]): Promise<void> {
  const followed = [...new Set(riotIds.map((k) => k.replace(/\s+/g, '').toLowerCase()))].slice(0, 10)
  const prisma = getPrisma()
  await prisma.externalSeries.update({ where: { id: seriesId }, data: { followedRiotIds: JSON.stringify(followed) } })
  const games = await gamesOf(seriesId)
  for (const g of games) await prisma.externalGame.update({ where: { id: g.id }, data: { ourTeamId: sideOf(g.players, followed) } })
}

/** A game whose side was not recognised: the user says which side the followed team played. */
export async function setExternalGameSide(gameId: string, side: 100 | 200 | null): Promise<void> {
  await getPrisma().externalGame.update({ where: { id: gameId }, data: { ourTeamId: side } })
}

export async function deleteExternalGame(gameId: string): Promise<void> {
  await getPrisma().externalGame.delete({ where: { id: gameId } })
}

export async function deleteExternalSeries(seriesId: string): Promise<void> {
  await getPrisma().externalSeries.delete({ where: { id: seriesId } })
}

/** « Lancer le replay » of an outside game: its original file if it is still there and identical, else case (b). */
export async function watchExternalGame(gameId: string, parent: BrowserWindow | null): Promise<ReplayWatchCode> {
  const g = await getPrisma().externalGame.findUnique({ where: { id: gameId } })
  if (!g || !g.matchId) return 'no-file-name'
  const players = parsePlayers(g.playersJson)
  const stored = {
    sourceFile: `${g.matchId.replace('_', '-')}.rofl`,
    durationSec: Math.round(g.gameLengthMs / 1000),
    participantsJson: JSON.stringify(participantsFromRofl({ gameLengthMs: g.gameLengthMs, players })),
  }
  let source: string | null = null
  try {
    const st = lstatSync(g.filePath)
    if (st.isFile() && st.size === g.fileSize && (await sha256(g.filePath)) === g.fileSha256) source = g.filePath
  } catch { /* moved or deleted: the dialog asks for it */ }
  return launchReplay(stored, parent, source)
}

async function saveAs(parent: BrowserWindow | null, defaultName: string, ext: 'csv' | 'pdf'): Promise<string | null> {
  const opts = { defaultPath: defaultName, filters: [{ name: ext.toUpperCase(), extensions: [ext] }] }
  const r = parent ? await dialog.showSaveDialog(parent, opts) : await dialog.showSaveDialog(opts)
  return r.canceled || !r.filePath ? null : r.filePath
}

const fileNameOf = (name: string, ext: string) => `${name.replace(/[^\p{L}\p{N} _-]+/gu, '').trim().slice(0, 60) || 'fiche'}.${ext}`

export async function exportExternalCsv(seriesId: string, parent: BrowserWindow | null): Promise<'ok' | 'canceled' | 'not-found'> {
  const view = await getExternalSeries(seriesId)
  if (!view) return 'not-found'
  const path = await saveAs(parent, fileNameOf(view.name, 'csv'), 'csv')
  if (!path) return 'canceled'
  writeFileSync(path, externalSheetCsv(view.name, await gamesOf(seriesId), view.sheet), 'utf8')
  return 'ok'
}

/** The PDF (v2/47-scouting-6-pdf): what it holds and its colours come from `opts` (checked by zod in the IPC). */
export async function exportExternalPdf(seriesId: string, parent: BrowserWindow | null, opts: ExternalPdfOptions = DEFAULT_PDF_OPTIONS): Promise<'ok' | 'canceled' | 'not-found'> {
  const view = await getExternalSeries(seriesId)
  if (!view) return 'not-found'
  const path = await saveAs(parent, fileNameOf(view.name, 'pdf'), 'pdf')
  if (!path) return 'canceled'
  const html = externalSheetHtml(view.name, await gamesOf(seriesId), view.sheet, view.sheet.opponent, opts, Date.parse(view.createdAt), view.followedRiotIds)
  // A hidden window with nothing of the app: no preload, sandboxed, no script, no navigation, no other window.
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: false } })
  try {
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    win.webContents.on('will-navigate', (e) => e.preventDefault())
    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)
    // Page numbers by the print engine's own footer (its pageNumber / totalPages fields): no script in the page.
    const pdf = await win.webContents.printToPDF({
      pageSize: 'A4', printBackground: true, preferCSSPageSize: true,
      displayHeaderFooter: true, headerTemplate: '<span></span>', footerTemplate: PDF_FOOTER,
    })
    writeFileSync(path, pdf)
    return 'ok'
  } finally {
    win.destroy()
  }
}
