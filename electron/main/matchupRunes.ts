/**
 * « Fiches matchup » · automatic rune import in champ select (10/12/2026). OFF BY DEFAULT: runs only when the player
 * turns on « Importer mes runes automatiquement en champ select » (UserPreference matchups.autoRunes). Why it is
 * opt-in, and what it may write: lcuRunesCore.ts.
 *
 * While on: the client's phase every 5 s (one local GET); in ChampSelect, the session every 2 s. Once the player's pick
 * is locked, the page chosen by matchupBoardCore.pickChampSelectPage (the matchup's page against an enemy already
 * shown, else the champion's page for the lane) is written once per game and champion. Nothing is ever picked for the
 * player: no saved page, nothing happens. The renderer hears of it (« matchups:auto-imported ») to show a toast.
 */
import { BrowserWindow } from 'electron'
import { getPrisma } from './database'
import { getChampionIdToKey } from './dataDragon'
import { lcuChampSelect, lcuGameflowPhase, lcuImportRunePage } from './lcuClient'
import { runePageSlot } from './runePageSlot'
import { lcuPageBody, pickChampSelectPage } from '../../src/lib/matchupBoardCore'

const PHASE_MS = 5_000
const SELECT_MS = 2_000

let enabled = false
let timer: ReturnType<typeof setTimeout> | null = null
let doneKey: string | null = null

export function setAutoRunesEnabled(on: boolean): void {
  enabled = on
  if (on && !timer) schedule(0)
  if (!on && timer) { clearTimeout(timer); timer = null }
}

/** At start-up: reads the active player's setting (off when absent). */
export async function startMatchupRunesWatcher(): Promise<void> {
  try {
    const user = await getPrisma().user.findFirst({ where: { isActive: true }, select: { id: true } })
    if (!user) return
    const row = await getPrisma().userPreference.findUnique({ where: { userId_key: { userId: user.id, key: 'matchups.autoRunes' } }, select: { value: true } })
    setAutoRunesEnabled(row?.value === 'true')
  } catch { /* stays off */ }
}

function schedule(ms: number) {
  timer = setTimeout(() => { void tick().finally(() => { if (enabled) schedule(nextDelay) }) }, ms)
}

let nextDelay = PHASE_MS

async function tick(): Promise<void> {
  if (!enabled) return
  const phase = await lcuGameflowPhase()
  if (phase !== 'ChampSelect') { nextDelay = PHASE_MS; if (phase !== null) doneKey = null; return }
  nextDelay = SELECT_MS
  const cs = await lcuChampSelect()
  if (!cs || !cs.locked || cs.championId <= 0) return
  const key = `${cs.gameId}:${cs.championId}`
  if (key === doneKey) return
  const ids = await getChampionIdToKey()
  const champion = ids[cs.championId]
  if (!champion) return
  const user = await getPrisma().user.findFirst({ where: { isActive: true }, select: { id: true } })
  if (!user) return
  // loadBoards lives with the IPC (one reader of the tables); imported lazily to keep this module light at start-up.
  const { loadBoards } = await import('./ipc/matchups.ipc')
  const { rows, pages } = await loadBoards(user.id)
  const enemies = cs.enemyIds.map((id) => ids[id]).filter((k): k is string => !!k)
  const pick = pickChampSelectPage(champion, cs.lane, enemies, rows, pages)
  doneKey = key
  if (!pick || pick.page.perkIds.length !== 9) return
  const result = await lcuImportRunePage(lcuPageBody(pick.page), runePageSlot)
  if (result === 'busy' || result === 'too-soon') { doneKey = null; return }
  for (const w of BrowserWindow.getAllWindows()) {
    if (!w.isDestroyed()) w.webContents.send('matchups:auto-imported', { result, champion, page: pick.page.name, reason: pick.reason, opponent: pick.opponent ?? null })
  }
}
