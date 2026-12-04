/**
 * 03/12/2026 · « Garder en vidéo avant la mise à jour » (electron/main/replayKeep.ts). Keys only from the renderer
 * (match:<id> / ext:<id>, as replay-keep:status gives them): never a path. Desktop only.
 */
import { z } from 'zod'
import { validatedHandle } from './validate'
import { cancelReplayKeep, enqueueReplayKeep, replayKeepStatus, retryReplayKeep, setReplayKeepPaused, trashKeptReplays } from '../replayKeep'

const key = z.string().regex(/^(match|ext):[\w-]{1,64}$/)

export function registerReplayKeepHandlers(): void {
  validatedHandle('replay-keep:status', z.tuple([]), () => replayKeepStatus())
  validatedHandle('replay-keep:enqueue', z.tuple([z.array(key).min(1).max(200)]), (_e, keys) => enqueueReplayKeep(keys))
  validatedHandle('replay-keep:cancel', z.tuple([]), () => cancelReplayKeep())
  validatedHandle('replay-keep:retry', z.tuple([key]), (_e, k) => retryReplayKeep(k))
  validatedHandle('replay-keep:set-paused', z.tuple([z.boolean()]), (_e, on) => setReplayKeepPaused(on))
  validatedHandle('replay-keep:trash', z.tuple([z.string().regex(/^\d{1,3}\.\d{1,3}$/)]), (_e, patch) => trashKeptReplays(patch))
}
