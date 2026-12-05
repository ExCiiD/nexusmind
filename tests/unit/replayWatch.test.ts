/**
 * 03/12 · « Lancer le replay » of an imported game (piste 3, Cyber RP1-RP6): the pure rules, then the whole flow with
 * the League client, the file system and the dialog mocked: (a) the replay is in the client's folder, (b) the player
 * picks it, it is copied under the rebuilt name and the COPY is checked; every block happens before any copy or POST.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

const m = vi.hoisted(() => ({
  platform: 'EUW1' as string | null,
  exe: null as string | null,
  exeVersion: '16.23.735.1234' as string | null,
  spawned: [] as unknown[][],
  files: new Map<string, { version: string; meta: unknown }>(),
  phase: 'None' as string | null,
  conf: { gameVersion: '16.23.735.1234', patching: false } as { gameVersion: string | null; patching: boolean } | null,
  watch: vi.fn(async () => 'ok'),
  pick: vi.fn(async () => ({ canceled: false, filePaths: ['D:/Downloads/scrim.rofl'] })),
  copy: vi.fn(),
  /** The next copy lands corrupted (another game's scoreboard). */
  badCopy: false,
  badMeta: null as unknown,
  unlink: vi.fn(),
  game: { id: 'cg1', sourceFile: 'EUW1-8062676277.rofl', durationSec: 1792, participantsJson: '[]' },
}))

vi.mock('electron', () => ({ dialog: { showOpenDialog: (...a: unknown[]) => (m.pick as any)(...a) }, BrowserWindow: class {} }))
vi.mock('node:fs', async (orig) => ({
  ...(await orig<typeof import('node:fs')>()),
  realpathSync: (p: string) => p,
  existsSync: (p: string) => m.files.has(p),
  lstatSync: (p: string) => { if (!m.files.has(p)) throw new Error('ENOENT'); return { isFile: () => true } },
  copyFileSync: (src: string, dst: string, mode: number) => {
    m.copy(src, dst, mode)
    m.files.set(dst, m.badCopy ? { version: m.files.get(src)!.version, meta: m.badMeta } : m.files.get(src)!)
    m.badCopy = false
  },
  unlinkSync: (p: string) => { m.unlink(p); m.files.delete(p) },
}))
// 05/12: the game executable started with the replay (client closed or another server), and its own version.
vi.mock('node:child_process', () => ({ spawn: (...a: unknown[]) => { m.spawned.push(a); return { on: () => undefined, unref: () => undefined } } }))
vi.mock('../../electron/main/exeVersion', () => ({ exeFileVersion: () => m.exeVersion }))
vi.mock('../../electron/main/database', () => ({ getPrisma: () => ({ customGame: { findMany: async () => [m.game] } }) }))
vi.mock('../../electron/main/cloud/supabase', () => ({ isCloudConfigured: () => false, getSupabase: () => ({}) }))
vi.mock('../../electron/main/roflImport', () => ({
  defaultReplayDir: () => 'C:/Replays',
  readRoflFile: (p: string) => {
    const f = m.files.get(p)
    if (!f) throw new Error('bad')
    return { header: { format: 2, gameVersion: f.version }, meta: f.meta, size: 20_000_000 }
  },
}))
vi.mock('../../electron/main/lcuClient', () => ({
  readLockfile: () => (m.phase === null ? null : { port: 1, password: 'x', protocol: 'https' }),
  lcuGameflowPhase: async () => m.phase,
  lcuReplayConfiguration: async () => m.conf,
  lcuWatchReplay: (...a: unknown[]) => (m.watch as any)(...a),
  lcuPlatformId: async () => m.platform,
  leagueGameExe: () => m.exe,
}))

import { phaseAllowsWatch, replayTargetOf, samePatch, scoreboardMatches } from '../../electron/main/replayWatchCore'
import { replayWatchStatus, watchReplay } from '../../electron/main/replayWatch'
import { participantsFromRofl } from '../../electron/main/customGameImportCore'
import type { RoflMetadata } from '../../electron/main/roflCore'
import { join } from 'node:path'

const meta = (kills = 3): RoflMetadata => ({
  gameLengthMs: 1792_000,
  players: Array.from({ length: 10 }, (_, i) => ({
    puuid: null, riotIdGameName: `P${i}`, riotIdTagline: 'X', championName: ['Jax', 'XinZhao', 'Smolder', 'Ezreal', 'Nautilus', 'Shen', 'Zaahen', 'Galio', 'Sivir', 'Sona'][i],
    teamId: (i < 5 ? 100 : 200) as 100 | 200, win: i < 5, teamPosition: '', individualPosition: '',
    stats: { kills: i === 0 ? kills : 1, deaths: 2, assists: 3 },
  })),
})
const IN_FOLDER = join('C:/Replays', 'EUW1-8062676277.rofl')

beforeEach(() => {
  m.files.clear(); m.platform = 'EUW1'; m.exe = null; m.exeVersion = '16.23.735.1234'; m.spawned = []; m.phase = 'None'; m.conf = { gameVersion: '16.23.735.1234', patching: false }
  m.watch.mockClear(); m.pick.mockClear(); m.copy.mockClear(); m.unlink.mockClear()
  m.game = { id: 'cg1', sourceFile: 'EUW1-8062676277.rofl', durationSec: 1792, participantsJson: JSON.stringify(participantsFromRofl(meta())) }
})

describe('pure rules', () => {
  it('replayTargetOf rebuilds the name from the match id only (RP1)', () => {
    expect(replayTargetOf('EUW1-8062676277.rofl')).toEqual({ platform: 'EUW1', gameId: 8062676277, fileName: 'EUW1-8062676277.rofl' })
    expect(replayTargetOf('C:\\Users\\x\\EUW1-8062676277 (1).rofl')?.fileName).toBe('EUW1-8062676277.rofl')
    for (const bad of ['../../evil.rofl', 'XX9-8062676277.rofl', 'scrim G1.rofl', 'EUW1-8062676277.exe', null, '']) expect(replayTargetOf(bad), String(bad)).toBeNull()
  })

  it('samePatch compares major.minor; phaseAllowsWatch only out of game and queue', () => {
    expect(samePatch('16.23.735.1234', '16.23.738.1')).toBe(true)
    expect(samePatch('16.22.700.1', '16.23.738.1')).toBe(false)
    expect(samePatch(null, '16.23')).toBe(false)
    expect(['None', 'Lobby'].every(phaseAllowsWatch)).toBe(true)
    expect(['ChampSelect', 'InProgress', 'Matchmaking', 'ReadyCheck', null].some((p) => phaseAllowsWatch(p as string | null))).toBe(false)
  })

  it('scoreboardMatches: same champions, K/D/A and length', () => {
    expect(scoreboardMatches(meta(), m.game)).toBe(true)
    expect(scoreboardMatches(meta(9), m.game)).toBe(false)
  })
})

describe('watchReplay', () => {
  // 05/12: a replay of another server is never asked to the client (it answers ok and opens nothing): the game opens it.
  it('another server: not through the client watch (the game executable, here not installed)', async () => {
    m.files.set(IN_FOLDER, { version: '16.23.735.1234', meta: meta() })
    m.platform = 'SG2'
    expect(await watchReplay('cg1', null)).toBe('failed')
    expect(m.watch).not.toHaveBeenCalled()
  })

  // 05/12 (user: « ReplayBook n'a pas besoin du client ») : client closed, the game executable opens the checked replay.
  it('client closed: the game executable opens the replay, its own version checked', async () => {
    m.files.set(IN_FOLDER, { version: '16.23.735.1234', meta: meta() })
    m.phase = null
    m.exe = 'D:/lol/Game/League of Legends.exe'
    m.files.set(m.exe, { version: '', meta: null })
    expect(await replayWatchStatus(['cg1'])).toEqual({ cg1: 'ok' })
    expect(await watchReplay('cg1', null)).toBe('ok')
    expect(m.watch).not.toHaveBeenCalled()
    expect(m.spawned[0]?.[0]).toBe(m.exe)
    expect(m.spawned[0]?.[1]).toEqual([IN_FOLDER])
  })

  it('client closed and no game installed: still « client closed »', async () => {
    m.files.set(IN_FOLDER, { version: '16.23.735.1234', meta: meta() })
    m.phase = null
    expect(await watchReplay('cg1', null)).toBe('client-closed')
  })

  it('client closed, replay of another patch than the game: refused before anything starts', async () => {
    m.files.set(IN_FOLDER, { version: '16.22.700.1', meta: meta() })
    m.phase = null
    m.exe = 'D:/lol/Game/League of Legends.exe'
    m.files.set(m.exe, { version: '', meta: null })
    expect(await watchReplay('cg1', null)).toBe('old-patch')
    expect(m.spawned).toHaveLength(0)
  })

  it('(a) in the replay folder: checked, then the one POST with the game id', async () => {
    m.files.set(IN_FOLDER, { version: '16.23.735.1234', meta: meta() })
    expect(await replayWatchStatus(['cg1'])).toEqual({ cg1: 'ok' })
    expect(await watchReplay('cg1', null)).toBe('ok')
    expect(m.watch).toHaveBeenCalledWith(8062676277)
    expect(m.pick).not.toHaveBeenCalled()
  })

  it('(a) an older patch or another game: no POST', async () => {
    m.files.set(IN_FOLDER, { version: '16.22.700.1', meta: meta() })
    expect(await watchReplay('cg1', null)).toBe('old-patch')
    m.files.set(IN_FOLDER, { version: '16.23.735.1234', meta: meta(9) })
    expect(await watchReplay('cg1', null)).toBe('mismatch')
    expect(m.watch).not.toHaveBeenCalled()
  })

  it('(b) not in the folder: picked, checked, copied EXCL under the rebuilt name, the copy checked, then watched', async () => {
    m.files.set('D:/Downloads/scrim.rofl', { version: '16.23.735.1234', meta: meta() })
    expect(await replayWatchStatus(['cg1'])).toEqual({ cg1: 'pick' })
    expect(await watchReplay('cg1', null)).toBe('ok')
    const fs = await import('node:fs')
    expect(m.copy).toHaveBeenCalledWith('D:/Downloads/scrim.rofl', IN_FOLDER, fs.constants.COPYFILE_EXCL)
    expect(m.watch).toHaveBeenCalledWith(8062676277)
  })

  it('(b) a picked file that is not the game is refused before any copy', async () => {
    m.files.set('D:/Downloads/scrim.rofl', { version: '16.23.735.1234', meta: meta(9) })
    expect(await watchReplay('cg1', null)).toBe('mismatch')
    expect(m.copy).not.toHaveBeenCalled()
    expect(m.watch).not.toHaveBeenCalled()
  })

  it('(b) the copy fails its check: deleted, no POST (RP2)', async () => {
    m.files.set('D:/Downloads/scrim.rofl', { version: '16.23.735.1234', meta: meta() })
    m.badCopy = true
    m.badMeta = meta(9)
    expect(await watchReplay('cg1', null)).toBe('mismatch')
    expect(m.unlink).toHaveBeenCalledWith(IN_FOLDER)
    expect(m.watch).not.toHaveBeenCalled()
  })

  it('client closed, in game or patching: nothing is asked, copied nor posted (RP3)', async () => {
    for (const [setup, code] of [
      [() => { m.phase = null }, 'client-closed'],
      [() => { m.phase = 'InProgress' }, 'in-game'],
      [() => { m.conf = { gameVersion: '16.23.735.1', patching: true } }, 'patching'],
    ] as const) {
      m.phase = 'None'; m.conf = { gameVersion: '16.23.735.1234', patching: false }
      setup()
      expect(await watchReplay('cg1', null)).toBe(code)
    }
    expect(m.pick).not.toHaveBeenCalled()
    expect(m.copy).not.toHaveBeenCalled()
    expect(m.watch).not.toHaveBeenCalled()
  })

  it('a game whose stored name gives no match id has no replay', async () => {
    m.game = { ...m.game, sourceFile: 'scrim G1.rofl' }
    expect(await replayWatchStatus(['cg1'])).toEqual({ cg1: 'no-file-name' })
    expect(await watchReplay('cg1', null)).toBe('no-file-name')
  })

  it('a dialog closed without a file: canceled', async () => {
    m.pick.mockResolvedValueOnce({ canceled: true, filePaths: [] })
    expect(await watchReplay('cg1', null)).toBe('canceled')
    expect(m.copy).not.toHaveBeenCalled()
  })
})
