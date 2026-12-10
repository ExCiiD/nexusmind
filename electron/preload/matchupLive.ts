/**
 * Preload of the « Fiche matchup » second-screen window (electron/main/matchupLive.ts). Three calls only: the current
 * sheet, the opponent the player picks, and the updates. Nothing else of window.api reaches this window.
 * Sandboxed: contextBridge and ipcRenderer only, no other import.
 */
import { contextBridge, ipcRenderer } from 'electron'

const matchupLive = {
  get: () => ipcRenderer.invoke('matchup-live:get'),
  choose: (key: string | null) => ipcRenderer.invoke('matchup-live:choose', key),
  onState: (cb: (state: unknown) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, s: unknown) => cb(s)
    ipcRenderer.on('matchup-live:state', handler)
    return () => { ipcRenderer.removeListener('matchup-live:state', handler) }
  },
}

export type MatchupLiveBridge = typeof matchupLive
contextBridge.exposeInMainWorld('matchupLive', matchupLive)
