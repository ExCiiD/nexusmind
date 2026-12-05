/**
 * 05/12 (DECISIONS « Demandes de POV et de review »): a POV request carries a Riot match id; the player's task links
 * to that game when it is still on this PC (its Review, where « Fichier, clips et YouTube » uploads the recording).
 * Reads the local database only.
 */
import { z } from 'zod'
import { validatedHandle } from './validate'
import { getPrisma } from '../database'

export function registerTaskRequestHandlers(): void {
  validatedHandle('games:find-by-match', z.tuple([z.string().regex(/^[A-Z0-9]{2,6}_[0-9]{4,20}$/)]), async (_e, matchId: string) => {
    const game = await getPrisma().game.findUnique({ where: { matchId }, select: { id: true, recording: { select: { id: true, filePath: true, youtubeUrl: true } } } })
    if (!game) return null
    return { gameId: game.id, recordingId: game.recording?.id ?? null, hasVideo: !!game.recording?.filePath, onYoutube: !!game.recording?.youtubeUrl }
  })
}
