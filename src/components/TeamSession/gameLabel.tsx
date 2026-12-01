/**
 * How a game is named in the session sheet's lists. On a sheet: « G2 » (its number in the session). On the « Bilan des
 * sessions » page, the same components list games of many sessions: the page gives every game a running number and
 * names it « S3·G2 » (session 3 of the list, its game 2) through this context. Default = the sheet's naming.
 */
import { createContext, useContext, type ReactNode } from 'react'

export interface GameLabels {
  /** The name of a game from its number in the lists (`gameIndex`). */
  of: (gameIndex: number) => string
  /** The name of a game from its id, when an item only has the id (crossmap examples). Null = no label. */
  ofId: (gameId: string | null | undefined) => string | null
}

const SHEET: GameLabels = { of: (n) => `G${n}`, ofId: () => null }
const GameLabelContext = createContext<GameLabels>(SHEET)

export function GameLabelProvider({ labels, children }: { labels: GameLabels; children: ReactNode }) {
  return <GameLabelContext.Provider value={labels}>{children}</GameLabelContext.Provider>
}

export function useGameLabel(): GameLabels {
  return useContext(GameLabelContext)
}
