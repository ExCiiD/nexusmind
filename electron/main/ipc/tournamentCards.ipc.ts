/**
 * Tournament cards (07/12/2026, src/lib/tournamentCardsData.ts). The rights and the draws are the server's
 * (20261207150000_tournament_cards.sql); these handlers validate the shapes, then call the shared data layer, the same
 * calls as the web.
 */
import { z } from 'zod'
import { validatedHandle } from './validate'
import { getSupabase } from '../cloud/supabase'
import * as data from '../../../src/lib/tournamentCardsData'

const uuid = z.string().uuid()
const champ = z.string().regex(/^[A-Za-z0-9]{1,40}$/)
const count = z.number().int().min(0).max(100000)
const stats = z.object({
  games: count, wins: count, kills: count, deaths: count, assists: count, kda: z.number().min(0).max(1000),
  winRate: z.number().min(0).max(100).nullable(), avgScore: z.number().min(0).max(100).nullable(),
  mainChampion: champ.nullable(), bestChampion: champ.nullable(), role: z.enum(['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT']).nullable(),
  bestMatch: z.object({
    opponent: z.string().max(120).nullable(), champion: champ, kills: count, deaths: count, assists: count,
    score: z.number().min(0).max(100), playedAt: z.string().max(40).nullable(),
  }).strict().nullable(),
}).strict()
const payload = z.object({
  mvpUserId: uuid.nullable(), autoMvpUserId: uuid.nullable(), mvpChampion: champ.nullable(),
  players: z.array(z.object({ userId: uuid, stats }).strict()).max(64),
}).strict()

export function registerTournamentCardsHandlers(): void {
  const sb = () => getSupabase()
  validatedHandle('tournament-cards:proposal', z.tuple([uuid]), (_e, id) => data.cardsProposal(sb(), id))
  validatedHandle('tournament-cards:award', z.tuple([uuid, payload]), (_e, id, p) => data.awardCards(sb(), id, p))
  validatedHandle('tournament-cards:of-player', z.tuple([uuid]), (_e, userId) => data.cardsOfPlayer(sb(), userId))
  validatedHandle('tournament-cards:of-group', z.tuple([uuid]), (_e, groupId) => data.cardsOfGroup(sb(), groupId))
  validatedHandle('tournament-cards:seen', z.tuple([uuid]), (_e, cardId) => data.cardSeen(sb(), cardId))
  validatedHandle('tournament-cards:ready', z.tuple([]), () => data.cardsReady(sb()))
}
