/**
 * « Fiches matchup » on the second screen (DECISIONS 10/12 « Fiches matchup en partie et en review »).
 *
 * A separate, normal window (never an overlay on the game, never always-on-top) that shows the player's own card for
 * the lane matchup, to put on a second screen. Setting UserPreference `matchups.liveWindow`: 'ask' (default: the main
 * window asks once, « Ouvrir la fiche matchup sur le 2e écran ? »), 'on' (opens by itself) or 'off' (never, no polling).
 *
 * What it reads, all local (no new outside request): the client's phase and champ select (lcuClient, LCU on
 * 127.0.0.1), and in game Riot's Live Client Data API (127.0.0.1:2999, gameDetector.liveClientGet), every 15 s.
 * Riot's rules (developer.riotgames.com/policies/general, read 10/12): only the player's own notes, about opponents
 * already on their screen; nothing decided for them (an uncertain opponent is picked by the player in the window).
 *
 * The window has its own preload (electron/preload/matchupLive.ts): three calls, no access to the rest of window.api.
 * Its IPC answers only that window's webContents.
 */
import { app, BrowserWindow, ipcMain, screen } from 'electron'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { getPrisma } from './database'
import { getChampionIdToKey } from './dataDragon'
import { lcuChampSelect, lcuGameflowPhase } from './lcuClient'
import { liveClientGet } from './gameDetector'
import { buildLiveSheet, parseLiveGame, type LiveEnemy, type LiveSheet } from '../../src/lib/matchupLiveCore'
import { CHAMPION_KEY, type Lane } from '../../src/lib/matchupBoardCore'

export type LiveWindowPref = 'ask' | 'on' | 'off'
export const LIVE_WINDOW_KEY = 'matchups.liveWindow'
const PHASE_MS = 5_000
const SELECT_MS = 3_000
const INGAME_MS = 15_000

let pref: LiveWindowPref = 'ask'
let timer: ReturnType<typeof setTimeout> | null = null
let liveWin: BrowserWindow | null = null
let askedThisRun = false
let state: LiveSheet = { phase: 'idle', champion: null, lane: null, opponent: null, chosen: false, enemies: [], card: null, page: null }
let raw: { phase: LiveSheet['phase']; champion: string | null; lane: Lane | null; enemies: LiveEnemy[] } = { phase: 'idle', champion: null, lane: null, enemies: [] }
let chosen: string | null = null
let gameKey: string | null = null
let mainWindow: () => BrowserWindow | null = () => null

const parsePref = (v: unknown): LiveWindowPref => (v === 'on' || v === 'off' ? v : 'ask')

export async function readLiveWindowPref(): Promise<LiveWindowPref> {
  const user = await getPrisma().user.findFirst({ where: { isActive: true }, select: { id: true } })
  if (!user) return 'ask'
  const row = await getPrisma().userPreference.findUnique({ where: { userId_key: { userId: user.id, key: LIVE_WINDOW_KEY } }, select: { value: true } })
  return parsePref(row?.value)
}

export function setLiveWindowPref(p: LiveWindowPref): void {
  pref = p
  if (p === 'off') { if (timer) clearTimeout(timer); timer = null; return }
  if (!timer) schedule(0)
  if (p === 'on' && state.opponent) openLiveWindow()
}

// ── The window ───────────────────────────────────────────────────────────────────────────────────────────────────
const boundsFile = () => join(app.getPath('userData'), 'matchup-live-window.json')
function savedBounds(): Electron.Rectangle | null {
  try {
    if (!existsSync(boundsFile())) return null
    const b = JSON.parse(readFileSync(boundsFile(), 'utf8'))
    const ok = [b.x, b.y, b.width, b.height].every((n) => Number.isInteger(n)) && b.width >= 320 && b.height >= 400
    // Still on a connected screen?
    return ok && screen.getAllDisplays().some((d) => b.x >= d.bounds.x - 50 && b.x < d.bounds.x + d.bounds.width && b.y >= d.bounds.y - 50 && b.y < d.bounds.y + d.bounds.height) ? b : null
  } catch { return null }
}
/** First opening: on a screen other than the main window's when there is one (the second screen), else beside it. */
function firstBounds(): Electron.Rectangle {
  const w = 460, h = 820
  const main = mainWindow()
  const here = main ? screen.getDisplayMatching(main.getBounds()) : screen.getPrimaryDisplay()
  const other = screen.getAllDisplays().find((d) => d.id !== here.id) ?? here
  const a = other.workArea
  return { x: a.x + a.width - w - 24, y: a.y + 24, width: w, height: Math.min(h, a.height - 48) }
}

export function openLiveWindow(): void {
  if (liveWin && !liveWin.isDestroyed()) { liveWin.showInactive(); push(); return }
  const b = savedBounds() ?? firstBounds()
  liveWin = new BrowserWindow({
    ...b, minWidth: 340, minHeight: 420, show: false, title: 'Ascend · Fiche matchup', backgroundColor: '#0D0A06',
    autoHideMenuBar: true, alwaysOnTop: false,
    webPreferences: { preload: join(__dirname, '../preload/matchupLive.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  })
  liveWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  liveWin.webContents.on('will-navigate', (e) => e.preventDefault())
  // Shown without taking the focus from the client or the game.
  liveWin.once('ready-to-show', () => liveWin?.showInactive())
  const keep = () => { try { if (liveWin && !liveWin.isDestroyed()) writeFileSync(boundsFile(), JSON.stringify(liveWin.getBounds())) } catch { /* not kept */ } }
  liveWin.on('moved', keep); liveWin.on('resized', keep)
  liveWin.on('closed', () => { liveWin = null })
  if (!app.isPackaged && process.env['ELECTRON_RENDERER_URL']) void liveWin.loadURL(`${process.env['ELECTRON_RENDERER_URL']}#/matchup-live`)
  else void liveWin.loadFile(join(__dirname, '../renderer/index.html'), { hash: '/matchup-live' })
}

function push(): void {
  if (liveWin && !liveWin.isDestroyed()) liveWin.webContents.send('matchup-live:state', state)
}

// ── Watching the client ──────────────────────────────────────────────────────────────────────────────────────────
function schedule(ms: number) {
  timer = setTimeout(() => {
    void tick().catch(() => {}).finally(() => { if (pref !== 'off') schedule(raw.phase === 'champselect' ? SELECT_MS : raw.phase === 'ingame' ? INGAME_MS : PHASE_MS) })
  }, ms)
}

async function recompute(): Promise<void> {
  const user = await getPrisma().user.findFirst({ where: { isActive: true }, select: { id: true } })
  if (!user) return
  const { loadBoards } = await import('./ipc/matchups.ipc')
  const { rows, pages } = await loadBoards(user.id)
  const next = buildLiveSheet(raw.phase, raw.champion, raw.lane, raw.enemies, chosen, rows, pages)
  const changed = JSON.stringify(next) !== JSON.stringify(state)
  state = next
  if (changed) push()
  // Both laners known: open (setting on), or ask once per run (setting ask) — only for a champion with a board.
  if (state.opponent && state.phase !== 'idle' && rows.some((r) => r.champion === state.champion)) {
    if (pref === 'on') openLiveWindow()
    else if (pref === 'ask' && !askedThisRun) {
      askedThisRun = true
      const w = mainWindow()
      if (w && !w.isDestroyed()) w.webContents.send('matchups:live-ask', { champion: state.champion, opponent: state.opponent })
    }
  }
}

async function tick(): Promise<void> {
  const phase = await lcuGameflowPhase()
  if (phase === 'ChampSelect') {
    const cs = await lcuChampSelect()
    if (cs && cs.championId > 0) {
      const ids = await getChampionIdToKey()
      const key = `${cs.gameId}`
      if (key !== gameKey) { gameKey = key; chosen = null }
      raw = { phase: 'champselect', champion: ids[cs.championId] ?? null, lane: cs.lane, enemies: cs.enemyIds.map((id) => ids[id]).filter((k): k is string => !!k).map((k) => ({ key: k, lane: null })) }
      await recompute()
    }
    return
  }
  if (phase === 'InProgress' || phase === 'GameStart' || phase === 'Reconnect') {
    const r = await liveClientGet('/liveclientdata/allgamedata')
    const g = r.ok ? parseLiveGame(r.data) : null
    if (g) {
      // In game the lane comes from champ select when the Live Client has none (customs, some queues).
      raw = { phase: 'ingame', champion: g.champion, lane: g.lane ?? raw.lane, enemies: g.enemies }
      await recompute()
    } else raw = { ...raw, phase: 'ingame' }
    return
  }
  if (raw.phase !== 'idle' && phase !== null && phase !== 'EndOfGame' && phase !== 'PreEndOfGame' && phase !== 'WaitingForStats') {
    // Back to the lobby or the client closed after the game: the window keeps the last sheet, marked idle.
    raw = { ...raw, phase: 'idle' }
    state = { ...state, phase: 'idle' }
    push()
  }
}

/** At start-up: the setting, the IPC of the window, then the watcher (none when the setting is off). */
let started = false
export async function startMatchupLive(getMain: () => BrowserWindow | null): Promise<void> {
  // Audit F-1 (10/12): once only — a second call would register the window's IPC handlers twice and throw.
  if (started) return
  started = true
  mainWindow = getMain
  const fromLive = (e: Electron.IpcMainInvokeEvent) => !!liveWin && !liveWin.isDestroyed() && e.sender === liveWin.webContents
  ipcMain.handle('matchup-live:get', (e) => (fromLive(e) ? state : null))
  ipcMain.handle('matchup-live:choose', async (e, key: unknown) => {
    if (!fromLive(e)) return null
    chosen = typeof key === 'string' && CHAMPION_KEY.test(key) ? key : null
    await recompute().catch(() => {})
    return state
  })
  try { pref = await readLiveWindowPref() } catch { pref = 'ask' }
  if (pref !== 'off') schedule(2_000)
}
