/**
 * Integration (DECISIONS 29/11/2026 « Review partielle / complète »): the real IPC handlers on a throw-away SQLite
 * database built by the real migrations — played time, the actions that complete a review, the launch catch-up on
 * rows written without the hooks (as the games already played), and the review rate.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest'
import { rmSync } from 'fs'
import { join } from 'path'

const h = vi.hoisted(() => {
  const { mkdtempSync } = require('fs') as typeof import('fs')
  const { tmpdir } = require('os') as typeof import('os')
  const { join } = require('path') as typeof import('path')
  const root = mkdtempSync(join(tmpdir(), 'nxm-reviewprogress-'))
  process.env.NEXUSMIND_DB_PATH = join(root, 'data', 'test.db')
  return { root, handlers: new Map<string, (...args: unknown[]) => unknown>() }
})

vi.mock('electron', () => ({
  app: { isPackaged: false, getPath: () => join(h.root, 'userData'), getAppPath: () => process.cwd(), getVersion: () => '0.0.0-test' },
  ipcMain: { handle: (channel: string, fn: (...args: unknown[]) => unknown) => h.handlers.set(channel, fn), on: () => {} },
  dialog: { showOpenDialog: vi.fn(), showErrorBox: vi.fn() },
  shell: { openExternal: vi.fn() },
  BrowserWindow: { getFocusedWindow: () => null, getAllWindows: () => [] },
  safeStorage: { isEncryptionAvailable: () => false },
}))
vi.mock('../../electron/main/cloud/collab', () => ({ microReviewPushAnswer: async () => {} }))

import { initDatabase, closeDatabase, getPrisma } from '../../electron/main/database'
import { registerReviewProgressHandlers } from '../../electron/main/ipc/reviewProgress.ipc'
import { registerMistakeHandlers } from '../../electron/main/ipc/mistakes.ipc'
import { registerBookmarkHandlers } from '../../electron/main/ipc/bookmarks.ipc'
import { seedBuiltInMistakeTags } from '../../electron/main/seeds/mistakeTags'
import { backfillReviewProgress } from '../../electron/main/reviewProgress'
import { NOTE_BOOKMARK_COLOR } from '../../src/lib/playerLayers'

const invoke = (channel: string, ...args: unknown[]) => {
  const fn = h.handlers.get(channel)
  if (!fn) throw new Error(`handler not registered: ${channel}`)
  return fn({}, ...args) as Promise<any>
}

let sessionId = ''
let tagId = ''
let seq = 0
async function addGame(over: Record<string, unknown> = {}) {
  return getPrisma().game.create({
    data: {
      sessionId, matchId: `EUW1_RP_${++seq}`, champion: 'Champ', role: 'TOP', kills: 1, deaths: 1, assists: 1, cs: 100,
      visionScore: 10, duration: 1800, win: true, gameEndAt: new Date(2026, 10, 1, 12, seq), ...over,
    },
  })
}
const row = (id: string) => getPrisma().game.findUniqueOrThrow({ where: { id } })
/** The action hooks are best effort (fire-and-forget): wait for the stamp. */
const stamped = (id: string) => vi.waitFor(async () => { expect((await row(id)).reviewActionAt).not.toBeNull() })

beforeAll(async () => {
  await initDatabase()
  registerReviewProgressHandlers()
  registerMistakeHandlers()
  registerBookmarkHandlers()
  await seedBuiltInMistakeTags()
  const prisma = getPrisma()
  const user = await prisma.user.create({ data: { summonerName: 'Rev', displayName: 'RP', puuid: 'puuid-rp', region: 'EUW1', nextAssessmentAt: new Date() } })
  sessionId = (await prisma.session.create({ data: { userId: user.id, objectiveId: 'vision_control', status: 'active' } })).id
  tagId = (await prisma.mistakeTag.findFirstOrThrow({ where: { isBuiltIn: true } })).id
})

afterAll(async () => {
  await closeDatabase()
  rmSync(h.root, { recursive: true, force: true })
})

describe('migration', () => {
  it('Game has watchedSec (0 by default) and reviewActionAt', async () => {
    const g = await addGame()
    expect(g.watchedSec).toBe(0)
    expect(g.reviewActionAt).toBeNull()
  })
})

describe('review-progress:add-watch', () => {
  it('batches of played time: 60 s make the game partial, out of pending', async () => {
    const g = await addGame({ reviewStatus: 'to_be_reviewed' })
    for (let i = 0; i < 5; i++) await invoke('review-progress:add-watch', g.id, 10)
    expect((await invoke('review-progress:get', [g.id]))[g.id]).toMatchObject({ reviewLevel: 'none', watchedSec: 50, reviewStatus: 'to_be_reviewed' })
    expect(await invoke('review-progress:add-watch', g.id, 10)).toMatchObject({ reviewLevel: 'partial', watchedSec: 60, reviewStatus: 'reviewed' })
  })
  it('rejects a bad batch', async () => {
    const g = await addGame()
    await expect(invoke('review-progress:add-watch', g.id, -1)).rejects.toThrow()
    await expect(invoke('review-progress:add-watch', g.id, Number.POSITIVE_INFINITY)).rejects.toThrow()
    await expect(invoke('review-progress:add-watch', 'bad id!', 10)).rejects.toThrow()
  })
})

describe('the actions that complete a review', () => {
  it('a mistake added', async () => {
    const g = await addGame()
    await invoke('mistake:create', { gameId: g.id, tagId, gameTimeSec: 300 })
    await stamped(g.id)
    expect((await row(g.id)).reviewStatus).toBe('reviewed')
  })
  it('a detected mistake removed', async () => {
    const g = await addGame()
    const m = await getPrisma().mistake.create({ data: { gameId: g.id, tagId, gameTimeSec: 400, autoDetected: true } })
    await invoke('mistake:delete', m.id)
    await stamped(g.id)
  })
  it('a note written in the player (a bare marker is not one)', async () => {
    const bare = await addGame()
    const recBare = await getPrisma().recording.create({ data: { gameId: bare.id } })
    await invoke('bookmark:create', { recordingId: recBare.id, videoTimeMs: 1000 })
    const g = await addGame()
    const rec = await getPrisma().recording.create({ data: { gameId: g.id } })
    await invoke('bookmark:create', { recordingId: rec.id, videoTimeMs: 1000, label: 'trade raté', color: NOTE_BOOKMARK_COLOR })
    await stamped(g.id)
    expect((await row(bare.id)).reviewActionAt).toBeNull()
  })
})

describe('launch catch-up on the games already played (real queries)', () => {
  it('rows written without the hooks get their level; none becomes partial by watching', async () => {
    const prisma = getPrisma()
    const withReview = await addGame()
    await prisma.review.create({ data: { gameId: withReview.id, timelineNotes: '[]', kpiScores: '{}', objectiveRespected: true } })
    const withAnswer = await addGame()
    const user = await prisma.user.findFirstOrThrow()
    await prisma.microReviewAnswer.create({ data: { userId: user.id, gameId: withAnswer.id, momentKey: 'critical-death@100', trigger: 'critical-death', gameTimeSec: 100, outcome: 'justified', role: 'TOP', champion: 'Champ' } })
    const withCorrection = await addGame()
    await prisma.mistakeCorrection.create({ data: { mistakeId: 'gone', gameId: withCorrection.id, ruleTag: 'x', action: 'removed', analysisVersion: 1 } })
    const withIgnored = await addGame()
    await prisma.ignoredMistake.create({ data: { gameId: withIgnored.id, tagSlug: 'x', gameTimeSec: 10 } })
    const withNote = await addGame()
    const rec = await prisma.recording.create({ data: { gameId: withNote.id } })
    await prisma.bookmark.create({ data: { recordingId: rec.id, videoTimeMs: 0, label: 'note', color: NOTE_BOOKMARK_COLOR } })
    const autoOnly = await addGame()
    await prisma.mistake.create({ data: { gameId: autoOnly.id, tagId, gameTimeSec: 50, autoDetected: true } })
    const untouched = await addGame()

    await backfillReviewProgress()
    for (const g of [withReview, withAnswer, withCorrection, withIgnored, withNote]) {
      const r = await row(g.id)
      expect(r.reviewActionAt, g.matchId).not.toBeNull()
      expect(r.reviewStatus, g.matchId).toBe('reviewed')
    }
    for (const g of [autoOnly, untouched]) expect(await row(g.id)).toMatchObject({ reviewStatus: 'pending', reviewActionAt: null, watchedSec: 0 })
    expect(await backfillReviewProgress()).toEqual({ stamped: 0, statusChanged: 0 })
  })
})

describe('review-progress:rate', () => {
  it('complete 1, partial 0.5, over a session', async () => {
    const prisma = getPrisma()
    const user = await prisma.user.findFirstOrThrow()
    sessionId = (await prisma.session.create({ data: { userId: user.id, objectiveId: 'vision_control' } })).id
    const c = await addGame()
    await invoke('mistake:create', { gameId: c.id, tagId, gameTimeSec: 60 })
    await stamped(c.id)
    const p = await addGame()
    await invoke('review-progress:add-watch', p.id, 60)
    await addGame()
    await addGame()
    expect(await invoke('review-progress:rate', { sessionId })).toEqual({ total: 4, complete: 1, partial: 1, none: 2, score: 1.5, rate: 0.375, ratePct: 38 })
  })
})
