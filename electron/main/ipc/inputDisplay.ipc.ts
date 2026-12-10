/**
 * « Affichage des inputs clavier/souris » (DECISIONS 10/12) · IPC: the capture switch, a recording's track, the
 * overlay's settings. The track is read only for a Recording row of this database (never an arbitrary path).
 */
import { z } from 'zod'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { getPrisma } from '../database'
import { validatedHandle, id } from './validate'
import { getInputCaptureEnabled, setInputCaptureEnabled } from '../inputCapture'
import { decodeInputTrack, inputTrackPathFor, type InputTrackFile } from '../../../src/lib/inputTrackCore'
import { INPUT_OVERLAY_KEY, normalizeOverlayPrefs, type InputOverlayPrefs } from '../../../src/lib/inputLayoutCore'

/** A 30 min game is ~150 KB; anything far above is not a track of ours. */
const MAX_TRACK_BYTES = 8 * 1024 * 1024

async function activeUserId(): Promise<string> {
  const user = await getPrisma().user.findFirst({ where: { isActive: true }, select: { id: true } })
  if (!user) throw new Error('No user found')
  return user.id
}

async function readTrack(recordingId: string): Promise<InputTrackFile | null> {
  const rec = await getPrisma().recording.findUnique({ where: { id: recordingId }, select: { filePath: true } })
  if (!rec?.filePath) return null
  const path = inputTrackPathFor(rec.filePath)
  if (!existsSync(path)) return null
  try {
    if (statSync(path).size > MAX_TRACK_BYTES) return null
    const raw = JSON.parse(readFileSync(path, 'utf8')) as InputTrackFile
    // Checked here too: the renderer only ever gets a well-formed track.
    return decodeInputTrack(raw) ? raw : null
  } catch {
    return null
  }
}

async function getOverlayPrefs(): Promise<InputOverlayPrefs> {
  const userId = await activeUserId()
  const row = await getPrisma().userPreference.findUnique({ where: { userId_key: { userId, key: INPUT_OVERLAY_KEY } }, select: { value: true } })
  return normalizeOverlayPrefs(row?.value ?? null)
}

async function setOverlayPrefs(prefs: unknown): Promise<InputOverlayPrefs> {
  const userId = await activeUserId()
  const next = normalizeOverlayPrefs(prefs)
  const value = JSON.stringify(next)
  await getPrisma().userPreference.upsert({
    where: { userId_key: { userId, key: INPUT_OVERLAY_KEY } },
    create: { userId, key: INPUT_OVERLAY_KEY, value },
    update: { value },
  })
  return next
}

// Shape only; normalizeOverlayPrefs clamps and filters every field.
const overlayPrefs = z.object({
  visible: z.boolean(),
  layout: z.enum(['qwerty', 'azerty']).nullable(),
  keys: z.array(z.object({ id: z.string().max(32), code: z.string().max(32), x: z.number(), y: z.number(), w: z.number() }).strip()).max(64).nullable(),
  opacity: z.number(),
  scale: z.number(),
  corner: z.enum(['tl', 'tr', 'bl', 'br']),
  mouse: z.boolean(),
}).strip()

export function registerInputDisplayHandlers(): void {
  validatedHandle('input-capture:get', z.tuple([]), () => getInputCaptureEnabled())
  validatedHandle('input-capture:set', z.tuple([z.boolean()]), (_e, on) => setInputCaptureEnabled(on))
  validatedHandle('input-track:get', z.tuple([id]), (_e, recordingId) => readTrack(recordingId))
  validatedHandle('input-overlay:get', z.tuple([]), () => getOverlayPrefs())
  validatedHandle('input-overlay:set', z.tuple([overlayPrefs]), (_e, prefs) => setOverlayPrefs(prefs))
}
