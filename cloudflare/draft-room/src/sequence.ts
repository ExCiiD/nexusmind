// The 20 steps of one draft, copied from DRAFT_SEQUENCE (src/pages/Team/DraftTab.tsx). Do not edit them here
// without editing the app: the order is the one of the game.
export type Side = 'blue' | 'red'
export type StepType = 'ban' | 'pick'
export type Team = 'A' | 'B'

export interface Step {
  side: Side
  type: StepType
  /** rank within its side + type group, 0-4 */
  index: number
  /** global order, 1-20 */
  order: number
}

export const SEQUENCE: readonly Step[] = [
  { side: 'blue', type: 'ban', index: 0, order: 1 },
  { side: 'red', type: 'ban', index: 0, order: 2 },
  { side: 'blue', type: 'ban', index: 1, order: 3 },
  { side: 'red', type: 'ban', index: 1, order: 4 },
  { side: 'blue', type: 'ban', index: 2, order: 5 },
  { side: 'red', type: 'ban', index: 2, order: 6 },
  { side: 'blue', type: 'pick', index: 0, order: 7 },
  { side: 'red', type: 'pick', index: 0, order: 8 },
  { side: 'red', type: 'pick', index: 1, order: 9 },
  { side: 'blue', type: 'pick', index: 1, order: 10 },
  { side: 'blue', type: 'pick', index: 2, order: 11 },
  { side: 'red', type: 'pick', index: 2, order: 12 },
  { side: 'red', type: 'ban', index: 3, order: 13 },
  { side: 'blue', type: 'ban', index: 3, order: 14 },
  { side: 'red', type: 'ban', index: 4, order: 15 },
  { side: 'blue', type: 'ban', index: 4, order: 16 },
  { side: 'red', type: 'pick', index: 3, order: 17 },
  { side: 'blue', type: 'pick', index: 3, order: 18 },
  { side: 'blue', type: 'pick', index: 4, order: 19 },
  { side: 'red', type: 'pick', index: 4, order: 20 },
]

export const STEP_COUNT = SEQUENCE.length

export const LANES = ['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT'] as const

export const other = (t: Team): Team => (t === 'A' ? 'B' : 'A')
export const oppositeSide = (s: Side): Side => (s === 'blue' ? 'red' : 'blue')
