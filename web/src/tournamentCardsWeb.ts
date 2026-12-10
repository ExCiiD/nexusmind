import { sb } from './supabase'
import * as data from '@/lib/tournamentCardsData'
import type { TournamentCardsApi } from '@/lib/tournamentCardsData'

/**
 * Tournament cards on the web, the same data layer as the desktop (electron/main/ipc/tournamentCards.ipc.ts).
 * Spread into the web's window.api (web/src/api.ts).
 */
export const tournamentCardsWebApi: TournamentCardsApi = {
  tournamentCardsProposal: (tournamentId) => data.cardsProposal(sb, tournamentId),
  tournamentCardsAward: (tournamentId, payload) => data.awardCards(sb, tournamentId, payload),
  tournamentCardsOfPlayer: (userId) => data.cardsOfPlayer(sb, userId),
  tournamentCardsOfGroup: (groupId) => data.cardsOfGroup(sb, groupId),
  tournamentCardSeen: (cardId) => data.cardSeen(sb, cardId),
  tournamentCardsReady: () => data.cardsReady(sb),
}
