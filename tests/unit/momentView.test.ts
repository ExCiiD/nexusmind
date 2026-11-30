import { describe, expect, it } from 'vitest'
import { clipHref, formatGold, levelOfMoment, topMoments, worstMoment } from '@/lib/momentView'
import type { GameMoment } from '@/lib/microReview/gameMoments'

const m = (key: string, tSec: number, gold: number, over: Partial<GameMoment> = {}): GameMoment =>
  ({ key, tSec, kind: 'mistake', severity: 'grave', gold, tagSlug: 'x', recordingId: null, clipSec: null, ...over }) as GameMoment

describe('moment view', () => {
  it('reads the level: severity, good, missed', () => {
    expect(levelOfMoment({ kind: 'mistake', severity: 'fatale' })).toBe('fatale')
    expect(levelOfMoment({ kind: 'good', severity: null })).toBe('good')
    expect(levelOfMoment({ kind: 'missed', severity: null })).toBe('missed')
    expect(levelOfMoment({ kind: 'mistake', severity: null })).toBe('moyenne')
  })
  it('writes the gold with its sign', () => {
    expect(formatGold(-1120)).toBe('−1,120 g'.replace(',', (1000).toLocaleString().charAt(1) || ','))
    expect(formatGold(0)).toBe('0 g')
  })
  it('gives a clip only with a reliable recording', () => {
    expect(clipHref(m('a', 1, 1))).toBeNull()
    expect(clipHref(m('a', 1, 1, { recordingId: 'r1', clipSec: 74.4 }))).toBe('/record/r1?at=74')
  })
  it('takes the top keys in time order, else the biggest', () => {
    const list = [m('a', 300, -100), m('b', 100, -900), m('c', 200, 500, { kind: 'good', severity: null })]
    expect(topMoments(list, ['c', 'b']).map((x) => x.key)).toEqual(['b', 'c'])
    expect(topMoments(list, undefined, 2).map((x) => x.key)).toEqual(['b', 'c'])
  })
  it('finds the worst mistake by gold', () => {
    expect(worstMoment([m('a', 1, -100), m('b', 2, -900), m('c', 3, 500, { kind: 'good', severity: null })])?.key).toBe('b')
    expect(worstMoment([])).toBeNull()
  })
})
