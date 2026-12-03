import { describe, it, expect } from 'vitest'
import { toAttendance, toItemInput, toView } from '../../src/pages/Coaching/followup/useTeamFollowup'

type Raw = Parameters<typeof toView>[0]
const now = new Date('2026-12-03T12:00:00')
const raw: Raw = {
  overview: {
    points: [{ id: 'p1', groupId: 'g', title: 'Vision', status: 'in_progress', dueOn: '2026-12-10', kpiKey: 'firstDragon', createdBy: 'c', createdAt: '2026-11-01T10:00:00Z', updatedAt: '2026-11-02T10:00:00Z', lastNewsAt: null, lastNewsKind: null, staleDays: null }],
    notes: [{ id: 'n1', groupId: 'g', pointId: 'p1', body: 'Ward à −90 s', staffOnly: false, createdBy: 'c', createdByName: 'Coach', createdAt: '2026-12-01T10:00:00Z', updatedAt: '' }],
    kpis: [{ id: 'k1', groupId: 'g', kpiKey: 'firstDragon', source: 'sheet', target: 65, pinnedOn: '2026-11-19', createdBy: 'c', createdAt: '', updatedAt: '' }],
    resources: [{ id: 'r1', groupId: 'g', url: 'https://example.org/a', title: 'Article', kind: 'link', host: 'example.org', durationMin: null, noteId: null, pointId: null, createdBy: 'c', createdAt: '' }],
  },
  weeks: [{ weekStart: '2026-11-30', coach: null, players: { responses: 4, players: 5, average: 3.8, words: ['confiant'] }, mine: null }, { weekStart: '2026-11-23', coach: null, players: { responses: 5, players: 5, average: 3.6, words: [] }, mine: null }],
  sessions: [{ eventId: 'e1', title: 'Scrim', kind: 'scrim', startsAt: '2026-12-03T19:00:00Z', endsAt: '', agendaId: 'a1', agendaState: 'ready', visibleToPlayers: true }],
  agendas: [{ id: 'a1', groupId: 'g', eventId: 'e1', visibleToPlayers: true, totalMinutes: 5, createdBy: 'c', updatedAt: '', opens: [{ userId: 'u1', firstOpenedAt: '', lastOpenedAt: '' }],
    items: [
      { id: 'i2', position: 1, kind: 'resource', label: null, durationMin: null, pointId: null, resourceId: 'r1', noteId: null, vodSessionId: null, vodAtSec: null, watchBefore: true },
      { id: 'i1', position: 0, kind: 'point', label: null, durationMin: 5, pointId: 'p1', resourceId: null, noteId: null, vodSessionId: null, vodAtSec: null, watchBefore: false },
    ] }],
  moments: [],
  series: { weekStarts: [], byKpi: { k1: { weekly: [44, 48, 52, 55, 58, 61], pointSetWeek: 2, pinnedValue: 52 } }, mine: { 'player.kda': [2, null, 3, 3, 3.5, 4], 'player.kp': [null, null, null, null, null, null] } },
  openRates: [0.6, null, 1],
}

describe("Lot 19 · adapter over Back's layer", () => {
  const v = toView(raw, { kind: (k) => `kind:${k}`, kpi: (k) => `label:${k}` }, now)
  it('maps statuses, the KPI linked by key, the « point posé » week and the catalogue', () => {
    expect(v.points[0]).toMatchObject({ status: 'active', dueDate: '2026-12-10', kpiId: 'k1', staleDays: null, lastActivityAt: '2026-11-02T10:00:00Z' })
    expect(v.kpis[0]).toMatchObject({ label: 'label:firstDragon', format: 'pct', target: 65, pointSetWeek: 2, pinnedValue: 52, weekly: [44, 48, 52, 55, 58, 61] })
    expect(v.resources[0].kind).toBe('web')
    expect(v.sessions[0].kind).toBe('kind:scrim')
  })
  it('keeps my own curves with data only (« Ta progression ») and the open rates in percent', () => {
    expect(v.myCurves?.map((c) => c.key)).toEqual(['player.kda'])
    expect(v.myProgress).toMatchObject({ key: 'player.kda', decimals: 2, format: 'num' })
    expect(v.openRates).toEqual([60, null, 100])
  })
  it('builds the pulse from the weeks, newest first, history oldest first', () => {
    expect(v.pulse).toMatchObject({ weekStart: '2026-11-30', players: { avg: 3.8, count: 4, total: 5, words: ['confiant'] } })
    expect(v.pulse?.history).toEqual([3.6, 3.8])
  })
  it('orders agenda lines, names them from what they point to, and sends them back unchanged', () => {
    const a = v.agendas.e1
    expect(a.id).toBe('a1')
    expect(a.openedBy).toEqual(['u1'])
    expect(a.items.map((i) => [i.kind, i.label, i.minutes])).toEqual([['point', 'Vision', 5], ['resource', 'Article', null]])
    expect(toItemInput(a.items[1])).toMatchObject({ kind: 'resource', resourceId: 'r1', watchBefore: true })
    expect(toItemInput({ kind: 'vod', label: 'G2 · 18:20', refId: 'vs1@1100', minutes: 10 })).toEqual({ kind: 'vod', vodSessionId: 'vs1', vodAtSec: 1100, label: 'G2 · 18:20', durationMin: 10 })
    expect(toItemInput({ kind: 'text', label: '', refId: null, minutes: null })).toBeNull()
  })
  it('reads the attendance: no « à voir avant » resource is a dash, not a no', () => {
    const rows = toAttendance([{ userId: 'u1', name: null, agendaOpened: null, watchBefore: { seen: 0, total: 0 }, sheets: { done: 1, total: 3 }, presence: { done: 4, total: 6 } }], () => 'Nyra')
    expect(rows[0]).toMatchObject({ name: 'Nyra', agendaOpened: null, resourcesSeen: null })
  })
})
