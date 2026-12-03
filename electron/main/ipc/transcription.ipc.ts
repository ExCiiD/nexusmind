import { z } from 'zod'
import { validatedHandle, localPath } from './validate'
import { isMediaPathAllowed } from '../mediaAccess'
import { transcribeFile } from '../transcription'
import { getPrisma } from '../database'
import { existsSync } from 'fs'
import { resolveMediaFile } from '../mediaAccess'
import { getSupabase } from '../cloud/supabase'
import { updateReview } from '../../../src/lib/teamSessionReviewsCore'
import { isLocalRecordingPath } from '../noteDeletionCore'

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

  // 02/12/2026 « Retranscrire »: a team review's transcript made again from its recording, when the file is on this PC.
  // The update goes through the review row's own RLS (the session's staff), like any review edit.
  validatedHandle('transcription:retranscribe-review', z.tuple([z.string().uuid(), z.string().min(1).max(1024), z.string().min(2).max(20)]),
    async (_e, reviewId, recording, language) => {
      const path = await resolveMediaFile(recording)
      if (!isLocalRecordingPath(path) || !existsSync(path) || !(await isMediaPathAllowed(path))) throw new Error('RECORDING_NOT_ON_THIS_PC')
      const sb = getSupabase()
      await updateReview(sb, reviewId, { transcript: null, status: 'processing' })
      const members = await getPrisma().teamMember.findMany({
        where: { ign: { not: null }, team: { isOpponent: false } }, select: { ign: true }, take: 40,
      }).catch(() => [] as Array<{ ign: string | null }>)
      const sender = _e.sender
      const { text } = await transcribeFile(path, language, {
        players: members.map((m) => m.ign ?? '').filter(Boolean),
        onProgress: (p) => { if (!sender.isDestroyed()) sender.send('transcription:progress', p) },
      })
      await updateReview(sb, reviewId, { transcript: text, status: 'done' })
      return { text }
    })
}
