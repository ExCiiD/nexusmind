/**
 * Lot 19 (Coaching › Suivi équipe): every channel the preload invokes is registered and checks its input with zod
 * before anything reaches Supabase, and the desktop preload and the web adapter expose the same methods.
 */
import { describe, it, expect, vi, beforeAll } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const h = vi.hoisted(() => ({ handlers: new Map<string, (...args: unknown[]) => unknown>() }))
vi.mock('electron', () => ({ ipcMain: { handle: (c: string, fn: (...a: unknown[]) => unknown) => h.handlers.set(c, fn) } }))
vi.mock('../../electron/main/cloud/supabase', () => ({ getSupabase: () => ({}), requireSessionUserId: async () => 'me' }))
vi.mock('../../electron/main/riotPriority', () => ({ inBackground: (fn: unknown) => fn }))
const series = vi.hoisted(() => ({ teamGroup: 'g' as string | null }))
vi.mock('../../electron/main/ipc/collectiveStats.ipc', () => ({ collectiveDeps: () => ({ team: async () => ({ id: 't', groupId: series.teamGroup }) }) }))
vi.mock('../../src/lib/collectiveStatsData', () => ({ loadKpiSeries: vi.fn(async (...args: unknown[]) => ({ called: 'loadKpiSeries', args: [args[0], args[1], args[3]] })) }))
vi.mock('../../src/lib/teamFollowupCore', async (orig) => {
  const real = await orig<typeof import('../../src/lib/teamFollowupCore')>()
  const stub = (name: string) => vi.fn(async (...args: unknown[]) => ({ called: name, args: args.slice(1) }))
  return {
    KPI_KEY_RE: real.KPI_KEY_RE,
    ...Object.fromEntries(['getOverview', 'createPoint', 'updatePoint', 'deletePoint', 'createNote', 'updateNote', 'deleteNote', 'addKpi',
      'updateKpi', 'removeKpi', 'addResource', 'updateResource', 'deleteResource', 'getWeeks', 'setCoachWeek', 'clearCoachWeek', 'setMyWeek',
      'clearMyWeek', 'listAgendas', 'getAgenda', 'saveAgenda', 'setAgendaVisible', 'deleteAgenda', 'markAgendaOpened', 'getAccess',
      'markResourceSeen', 'listSessions', 'getAttendance', 'listVodMoments', 'getAgendaOpenRates', 'trackedKpiRefs'].map((n) => [n, stub(n)])),
  }
})

import { registerTeamFollowupHandlers } from '../../electron/main/ipc/teamFollowup.ipc'

const G = '11111111-1111-4111-8111-111111111111'
const call = (channel: string, ...args: unknown[]) => {
  const fn = h.handlers.get(channel)
  if (!fn) throw new Error(`no handler ${channel}`)
  return fn({} as never, ...args) as Promise<any>
}

beforeAll(() => registerTeamFollowupHandlers())

describe('team follow-up IPC', () => {
  it('every channel the preload invokes is registered, and the web adapter has the same methods', () => {
    const preload = readFileSync(join(process.cwd(), 'electron/preload/index.ts'), 'utf-8')
    const channels = [...preload.matchAll(/'(followup:[a-z-]+)'/g)].map((m) => m[1])
    expect(channels).toHaveLength(31)
    for (const c of channels) expect(h.handlers.has(c), c).toBe(true)
    const preloadKeys = [...preload.matchAll(/^\s+(followup[A-Za-z]+):/gm)].map((m) => m[1]).sort()
    const web = readFileSync(join(process.cwd(), 'web/src/teamFollowupWeb.ts'), 'utf-8')
    const webKeys = [...web.matchAll(/^\s+(followup[A-Za-z]+):/gm)].map((m) => m[1]).sort()
    expect(webKeys).toEqual(preloadKeys)
  })

  it('valid inputs reach the core, my id from the session for my own rows', async () => {
    expect(await call('followup:point-create', G, { title: 'Vision', status: 'todo', dueOn: '2026-12-15', kpiKey: 'visionScore' })).toMatchObject({ called: 'createPoint' })
    expect(await call('followup:week-set-mine', G, '2026-11-30', { rating: 4, word: 'ok' })).toMatchObject({ called: 'setMyWeek', args: [G, 'me', '2026-11-30', { rating: 4, word: 'ok' }] })
    expect(await call('followup:week-set-coach', G, '2026-11-30', { skipped: true })).toMatchObject({ called: 'setCoachWeek' })
    expect(await call('followup:agenda-save', G, { visibleToPlayers: false, items: [
      { kind: 'vod', vodSessionId: G, vodAtSec: 754, durationMin: 10 }, { kind: 'text', label: 'Draft' }, { kind: 'point', pointId: G },
    ] })).toMatchObject({ called: 'saveAgenda' })
    expect(await call('followup:agenda-opened', G)).toMatchObject({ called: 'markAgendaOpened', args: [G, 'me'] })
    expect(await call('followup:resource-add', G, { url: 'https://youtu.be/x', title: 'Wave', durationMin: 18 })).toMatchObject({ called: 'addResource' })
    expect(await call('followup:resource-seen', G, true)).toMatchObject({ called: 'markResourceSeen', args: [G, 'me', true] })
    expect(await call('followup:access', G)).toMatchObject({ called: 'getAccess', args: [G, 'me'] })
    expect(await call('followup:attendance', G, G)).toMatchObject({ called: 'getAttendance' })
    expect(await call('followup:point-update', G, { status: 'dropped' })).toMatchObject({ called: 'updatePoint' })
    series.teamGroup = G
    expect(await call('followup:kpi-series', G, 'localTeam_1', { weeks: 6 })).toMatchObject({ called: 'loadKpiSeries', args: ['localTeam_1', { called: 'trackedKpiRefs' }, { weeks: 6, myUserId: 'me' }] })
    // A local team of another group: refused before any read.
    series.teamGroup = 'another'
    await expect(call('followup:kpi-series', G, 'localTeam_1')).rejects.toThrow('INVALID')
  })

  it('refuses bad inputs before any call', async () => {
    const bad: Array<[string, unknown[]]> = [
      ['followup:overview', ['not-a-uuid']],
      ['followup:point-create', [G, { title: '' }]],
      ['followup:point-create', [G, { title: 'x', status: 'done' }]],
      ['followup:point-create', [G, { title: 'x', createdBy: G }]],
      ['followup:point-update', [G, { groupId: G }]],
      ['followup:note-create', [G, { body: 'x'.repeat(4001) }]],
      ['followup:kpi-add', [G, { kpiKey: 'bad key', source: 'collective' }]],
      ['followup:kpi-add', [G, { kpiKey: 'cs', source: 'riot' }]],
      ['followup:resource-add', [G, { url: 'javascript:alert(1)', title: 'x' }]],
      ['followup:week-set-mine', [G, '2026-11-30', { rating: 6 }]],
      ['followup:week-set-mine', [G, '30/11/2026', { rating: 3 }]],
      ['followup:week-set-coach', [G, '2026-11-30', { skipped: true, rating: 3 }]],
      ['followup:agendas', [G, Array(101).fill(G)]],
      ['followup:agenda-save', [G, { visibleToPlayers: true, items: [{ kind: 'text', label: '' }] }]],
      ['followup:agenda-save', [G, { visibleToPlayers: true, items: [{ kind: 'point', pointId: G, noteId: G }] }]],
      ['followup:agenda-save', [G, { visibleToPlayers: true, items: Array(41).fill({ kind: 'text', label: 'x' }) }]],
      ['followup:agenda-set-visible', [G, 'yes']],
      ['followup:agenda-save', [G, { visibleToPlayers: true, items: [{ kind: 'point', pointId: G, watchBefore: true }] }]],
      ['followup:resource-add', [G, { url: 'https://x.io', title: 'x', durationMin: 601 }]],
      ['followup:attendance', [G, 'not-a-uuid']],
      ['followup:resource-seen', [G]],
      ['followup:kpi-series', [G, 'bad id!']],
      ['followup:kpi-series', [G, 'team1', { weeks: 99 }]],
    ]
    for (const [channel, args] of bad) {
      await expect(call(channel, ...args), `${channel} ${JSON.stringify(args).slice(0, 80)}`).rejects.toThrow(/Invalid input/)
    }
  })
})
