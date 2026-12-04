import { describe, expect, it } from 'vitest'
import { diskGb, hours, nextPatch, patchOf, rowsOf, runOf, runSeconds, screenOf, totalsBySource, SWITCH_SEC, type KeepLabel } from '../../src/pages/Record/keep/keepView'
import type { KeepCandidate, ReplayKeepView } from '../../src/lib/replayKeep'

const cand = (key: string, source: 'replays' | 'external', durationSec: number, recorded = false): KeepCandidate => ({
  key, source, matchId: source === 'replays' ? key.slice(6) : null, externalGameId: source === 'external' ? key.slice(4) : null, fileName: `${key}.rofl`, gameVersion: '16.23.701.1', durationSec, recorded,
})
const label = (team: boolean): KeepLabel => ({ title: 't', champion: 'Jinx', date: null, team, href: null, recordingId: null })
const view = (p: Partial<ReplayKeepView>): ReplayKeepView => ({ clientPatch: '16.23', ending: [], lost: [], updating: false, queue: [], phase: 'idle', running: null, paused: false, pausesForGames: true, trashable: [], ...p })
const item = (c: KeepCandidate, state: ReplayKeepView['queue'][number]['state']) => ({ key: c.key, state, attempts: 1, lastError: state === 'failed' ? 'closed-early' : null, addedAt: 0, nextAt: null, candidate: c })

describe('Lot 23 · keep replays as videos', () => {
  const a = cand('match:A', 'replays', 1800), b = cand('match:B', 'replays', 1200), c = cand('ext:C', 'external', 2400, true)

  it('sorts each replay into its source, a client replay of a team session included', () => {
    const rows = rowsOf([a, b, c], new Map([['match:B', label(true)]]))
    expect(rows.map((r) => r.kind)).toEqual(['client', 'team', 'external'])
    expect(totalsBySource(rows)).toEqual({ client: { count: 1, seconds: 1800 }, team: { count: 1, seconds: 1200 }, external: { count: 1, seconds: 2400 } })
  })

  it('names the patches and estimates the time and the disk space of a run', () => {
    expect(patchOf('16.23.701.1')).toBe('16.23')
    expect(nextPatch('16.23')).toBe('16.24')
    expect(nextPatch(null)).toBeNull()
    expect(runSeconds([a, b])).toBe(3000 + 2 * SWITCH_SEC)
    expect(diskGb(3600, '1080p')).toBeCloseTo(1.8)
    expect(diskGb(3600, '1080p-eco')).toBeCloseTo(0.9)
    expect(diskGb(3600, 'unknown')).toBeCloseTo(1.8)
    expect(hours(8520)).toBe('2 h 22')
    expect(hours(1500)).toBe('25 min')
  })

  it('opens on the run while it goes, then its end, else the choice, else « Trop tard »', () => {
    expect(screenOf(null)).toBe('nothing')
    expect(screenOf(view({ ending: [a], queue: [item(a, 'pending')] }))).toBe('queue')
    expect(screenOf(view({ ending: [a], queue: [item(a, 'pending')] }), 'choose')).toBe('queue')
    expect(screenOf(view({ ending: [b], queue: [item(a, 'done')] }))).toBe('done')
    expect(screenOf(view({ ending: [b], queue: [item(a, 'done')] }), 'choose')).toBe('choose')
    expect(screenOf(view({ ending: [a, c] }))).toBe('choose')
    expect(screenOf(view({ ending: [c], lost: [b] }))).toBe('late')
    expect(screenOf(view({ ending: [a], lost: [b] }), 'late')).toBe('late')
    expect(screenOf(view({}))).toBe('nothing')
  })

  it('counts the run: rank, kept, failed and the time left', () => {
    const r = runOf(view({ queue: [item(a, 'done'), item(b, 'failed'), item(c, 'running'), item(cand('match:D', 'replays', 600), 'pending'), item(cand('match:E', 'replays', 60), 'canceled')] }))
    expect(r.total).toBe(4)
    expect(r.rank).toBe(3)
    expect(r.done).toHaveLength(1)
    expect(r.failed).toHaveLength(1)
    expect(r.leftSec).toBe(2400 + 600 + 2 * SWITCH_SEC)
  })
})
