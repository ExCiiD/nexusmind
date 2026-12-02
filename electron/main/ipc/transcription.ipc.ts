import { z } from 'zod'
import { validatedHandle, localPath } from './validate'
import { isMediaPathAllowed } from '../mediaAccess'
import { transcribeFile } from '../transcription'
import { getPrisma } from '../database'

/** Local Whisper transcription (Phase 5, Planning rework §9) — one handler,
 *  reused by both the per-game and the meeting review flows. */
export function registerTranscriptionHandlers(): void {
  validatedHandle('transcription:run', z.tuple([localPath, z.string().min(2).max(20)]), async (_e, filePath, language) => {
    if (!(await isMediaPathAllowed(filePath))) throw new Error('FILE_NOT_ALLOWED')
    // The players of the user's own rosters: Whisper's prompt (their names come out right).
    const members = await getPrisma().teamMember.findMany({
      where: { ign: { not: null }, team: { isOpponent: false } }, select: { ign: true }, take: 40,
    }).catch(() => [] as Array<{ ign: string | null }>)
    const sender = _e.sender
    return transcribeFile(filePath, language, {
      players: members.map((m) => m.ign ?? '').filter(Boolean),
      onProgress: (p) => { if (!sender.isDestroyed()) sender.send('transcription:progress', p) },
    })
  })
}
