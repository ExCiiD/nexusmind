/**
 * « Affichage des inputs clavier/souris » (DECISIONS 10/12) · the renderer's contract
 * (electron/main/ipc/inputDisplay.ipc.ts, electron/preload/index.ts). Desktop only.
 */
import type { InputOverlayPrefs } from './inputLayoutCore'
import type { InputTrackFile } from './inputTrackCore'

export interface InputDisplayApi {
  /** Paramètres › Enregistrement: capture keys and mouse buttons during recorded games (off by default). */
  inputCaptureGet: () => Promise<boolean>
  inputCaptureSet: (on: boolean) => Promise<boolean>
  /** A recording's track (null: none was captured, or the file is unreadable). */
  inputTrackGet: (recordingId: string) => Promise<InputTrackFile | null>
  /** The overlay's settings, per user (synced UserPreference). */
  inputOverlayGet: () => Promise<InputOverlayPrefs>
  inputOverlaySet: (prefs: InputOverlayPrefs) => Promise<InputOverlayPrefs>
}
