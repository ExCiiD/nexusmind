/**
 * Usable ward spots around the objectives (02/12), from the user's map (Chief, image « 24.webp », 803 × 799 px of the
 * Rift): each disc is a ward spot with its vision radius. Blue discs with a green dot = the pit and its river / jungle
 * bushes; red discs = the jungle entrances. Each spot belongs to the objective of its half of the map (Baron side top,
 * Dragon side bottom). Pixel → map: x = px / 803 × 14 870, y = (799 − py) / 799 × 14 980 (map y grows upward). Check:
 * the Baron pit (5 007, 10 471) falls on pixel (270, 241) and the Dragon pit (9 866, 4 414) on (533, 564), inside the
 * two blue clusters.
 */
import type { Point } from './geometry'

export type SpotObjective = 'baron' | 'dragon'
export type SpotKind = 'pit' | 'entrance'
export interface WardSpot { at: Point; objective: SpotObjective; kind: SpotKind }

const IMG = { w: 803, h: 799 } as const
const toMap = (px: number, py: number): Point => ({ x: Math.round((px / IMG.w) * 14870), y: Math.round(((IMG.h - py) / IMG.h) * 14980) })

/** Pixel centres read on the map: the two pit clusters (blue discs), and the jungle entrances (red discs). */
const PIT_PX: Record<SpotObjective, Array<[number, number]>> = {
  baron: [[219, 165], [161, 193], [252, 243], [338, 191], [152, 292], [356, 292], [253, 345], [336, 362]],
  dragon: [[479, 484], [563, 504], [466, 577], [555, 600], [677, 583], [480, 642], [647, 634], [578, 682]],
}
const ENTRANCE_PX: Array<[number, number]> = [
  [285, 96], [432, 153], [452, 256], [521, 315], [140, 406], [241, 437], [287, 526],
  [553, 407], [676, 427], [354, 581], [388, 693], [503, 740],
]

/** An entrance serves the objective of its half of the map (the mid diagonal: Baron side top, Dragon side bottom). */
const objectiveOfHalf = (p: Point): SpotObjective => (p.y - p.x >= 0 ? 'baron' : 'dragon')

export const WARD_SPOTS: readonly WardSpot[] = [
  ...(Object.keys(PIT_PX) as SpotObjective[]).flatMap((objective) => PIT_PX[objective].map(([px, py]) => ({ at: toMap(px, py), objective, kind: 'pit' as const }))),
  ...ENTRANCE_PX.map(([px, py]) => { const at = toMap(px, py); return { at, objective: objectiveOfHalf(at), kind: 'entrance' as const } }),
]

/** Vision radius of a disc on the map (≈ 47 px), i.e. a ward's vision (~900 units). */
export const SPOT_VISION_RADIUS = Math.round((47 / IMG.w) * 14870)
