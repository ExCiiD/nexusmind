import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import {
  STAFF_XP_ACTIONS, STAFF_XP_CHANNELS, STAFF_XP_GLOBAL_DAILY_CAP, STAFF_XP_SERVER_CHANNELS, decideAwards, decideRevokes, isFailedResult, textKey,
  type LedgerRow, type StaffXpActionId,
} from '../../src/lib/staffXpCore'

const root = join(__dirname, '..', '..')
const read = (p: string) => readFileSync(join(root, p), 'utf8')
function filesUnder(dir: string): string[] {
  return readdirSync(join(root, dir)).flatMap((f) => {
    const p = `${dir}/${f}`
    return statSync(join(root, p)).isDirectory() ? filesUnder(p) : p.endsWith('.ts') ? [p] : []
  })
}

const row = (action: string, objectId: string, xp: number, createdAt = new Date(2026, 11, 6, 12), revokedAt: Date | null = null): LedgerRow =>
  ({ action, objectId, xp, createdAt, revokedAt })
const earn = (channel: string, args: unknown[], result?: unknown) => STAFF_XP_CHANNELS[channel]?.earn?.(args, result) ?? null

describe('staff XP table', () => {
  it('every action is sane: positive XP, a cap, and both labels', () => {
    const fr = JSON.parse(read('src/i18n/locales/fr.json')).staffXp.actions
    const en = JSON.parse(read('src/i18n/locales/en.json')).staffXp.actions
    for (const [id, a] of Object.entries(STAFF_XP_ACTIONS)) {
      expect(a.xp, id).toBeGreaterThan(0)
      expect(a.xp, id).toBeLessThanOrEqual(50)
      expect(a.dailyCap, id).toBeGreaterThanOrEqual(1)
      expect(fr[id], `fr ${id}`).toBeTruthy()
      expect(en[id], `en ${id}`).toBeTruthy()
    }
  })

  it('every rewarded channel is registered by the main process (a renamed channel would silently pay nothing)', () => {
    const src = filesUnder('electron/main').map(read).join('\n')
    for (const channel of Object.keys(STAFF_XP_CHANNELS)) expect(src.includes(`'${channel}'`), channel).toBe(true)
  })

  it('every local action can be earned by at least one local channel', () => {
    const src = read('src/lib/staffXpCore.ts')
    const rules = src.slice(src.indexOf('export const STAFF_XP_CHANNELS'))
    const local = Object.entries(STAFF_XP_ACTIONS).filter(([, a]) => a.where === 'local').map(([id]) => id)
    expect(local.filter((id) => !rules.includes(`'${id}'`))).toEqual([])
  })

  it('every server channel is registered by the main process too', () => {
    const src = filesUnder('electron/main').map(read).join('\n')
    for (const channel of STAFF_XP_SERVER_CHANNELS) expect(src.includes(`'${channel}'`), channel).toBe(true)
  })

  it('a rare, long action pays more than a frequent, quick one', () => {
    expect(STAFF_XP_ACTIONS.devplan_create.xp).toBeGreaterThan(STAFF_XP_ACTIONS.devplan_checkin.xp)
    expect(STAFF_XP_ACTIONS.trial_evaluation.xp).toBeGreaterThan(STAFF_XP_ACTIONS.trial_update.xp)
    expect(STAFF_XP_ACTIONS.tournament_create.xp).toBeGreaterThan(STAFF_XP_ACTIONS.tournament_other_match.xp)
    expect(STAFF_XP_ACTIONS.micro_correction.xp).toBeLessThan(STAFF_XP_ACTIONS.scrim_prep.xp)
  })

  it('an active staff week lands in the player-week range (600-1 000 XP)', () => {
    // Coach + manager of one team, an ordinary week (docs/notes/XP_STAFF_BAREME_06-12.md § Calibrage).
    const week: Array<[StaffXpActionId, number]> = [
      ['event_create', 6], ['match_create', 3], ['scrim_prep', 3], ['scrim_result', 3], ['announcement_create', 1],
      ['task_create', 5], ['task_done', 3], ['micro_correction', 40], ['staff_note', 3], ['game_comment', 4],
      ['devplan_create', 1], ['devplan_checkin', 3], ['objective_assign', 2], ['vod_session_create', 1], ['vod_comment', 1],
      ['followup_agenda', 1], ['followup_point', 4], ['followup_note', 1], ['followup_week_coach', 1],
      ['team_session_start', 2], ['team_session_objectives', 2], ['team_session_end', 2], ['team_session_review', 2],
      ['trial_create', 1], ['trial_evaluation', 1], ['report_share', 1],
    ]
    const total = week.reduce((s, [a, n]) => s + STAFF_XP_ACTIONS[a].xp * n, 0)
    expect(total).toBeGreaterThanOrEqual(600)
    expect(total).toBeLessThanOrEqual(1000)
  })
})

describe('channel rules', () => {
  it('creates pay on the returned id', () => {
    expect(earn('team:create', [{}], { id: 't1' })).toEqual({ action: 'team_create', objectIds: ['t1'] })
    expect(earn('draft:create', [{}], { id: 'd1' })).toEqual({ action: 'draft_plan', objectIds: ['d1'] })
    expect(earn('lft:export-png', [{}], { copied: true, filePath: null })?.action).toBe('lft_export')
  })

  it('a solo moment dismissal pays once per game and moment', () => {
    expect(earn('microreview:dismiss-moment', [{ gameId: 'g', momentKey: 'm' }])).toEqual({ action: 'moment_dismiss_solo', objectIds: ['g:m'] })
  })

  it('imports pay per game, and nothing when nothing was added', () => {
    expect(earn('session:import-games', [[]], [{ id: 'g1', matchId: 'EUW1_1' }, { id: 'g2', matchId: 'EUW1_2' }]))
      .toEqual({ action: 'game_import', objectIds: ['EUW1_1', 'EUW1_2'] })
    expect(earn('session:import-games', [[]], [])).toBeNull()
    expect(earn('replay:import-rofl', ['g', 'ranked'], { ok: false, reason: 'not-found' })).toBeNull()
    expect(earn('external:import', [null], { seriesId: 's', added: 0, skipped: [] })).toBeNull()
  })

  it('deletes name the actions they take back', () => {
    expect(STAFF_XP_CHANNELS['team:delete'].revoke?.(['t1'], undefined)).toEqual({ actions: ['team_create'], objectIds: ['t1'] })
  })

  it('failure results pay nothing', () => {
    expect(isFailedResult({ ok: false })).toBe(true)
    expect(isFailedResult({ canceled: true })).toBe(true)
    expect(isFailedResult({ error: 'x' })).toBe(true)
    expect(isFailedResult('id')).toBe(false)
    expect(isFailedResult(undefined)).toBe(false)
    expect(isFailedResult({ ok: true })).toBe(false)
  })

  it('textKey is stable and case-insensitive', () => {
    expect(textKey('  Hello ')).toBe(textKey('hello'))
    expect(textKey('a')).not.toBe(textKey('b'))
  })
})

describe('ledger decisions', () => {
  it('once per object', () => {
    expect(decideAwards({ action: 'task_create', objectIds: ['t1'] }, [row('task_create', 't1', 4)], [])).toEqual([])
    expect(decideAwards({ action: 'task_create', objectIds: ['t1'] }, [], [])).toEqual([{ action: 'task_create', objectId: 't1', xp: 4 }])
    // A taken-back entry still blocks the same object.
    expect(decideAwards({ action: 'task_create', objectIds: ['t1'] }, [row('task_create', 't1', 4, undefined, new Date())], [])).toEqual([])
  })

  it('per-action daily cap, counting taken-back entries', () => {
    const today = Array.from({ length: 10 }, (_, i) => row('task_create', `t${i}`, 4, undefined, i % 2 ? new Date() : null))
    expect(decideAwards({ action: 'task_create', objectIds: ['new'] }, [], today)).toEqual([])
    expect(decideAwards({ action: 'event_create', objectIds: ['e'] }, [], today)).toHaveLength(1)
  })

  it('a multi-object grant stops at the cap', () => {
    const got = decideAwards({ action: 'game_import', objectIds: Array.from({ length: 15 }, (_, i) => `m${i}`) }, [], [])
    expect(got).toHaveLength(STAFF_XP_ACTIONS.game_import.dailyCap)
  })

  it('global daily cap, the last award cut to fit', () => {
    const today = [row('devplan_create', 'p1', 40), row('x', 'y', STAFF_XP_GLOBAL_DAILY_CAP - 40 - 10)]
    expect(decideAwards({ action: 'trial_evaluation', objectIds: ['c1'] }, [], today)).toEqual([{ action: 'trial_evaluation', objectId: 'c1', xp: 10 }])
    expect(decideAwards({ action: 'trial_evaluation', objectIds: ['c1'] }, [], [...today, row('z', 'z', 10)])).toEqual([])
  })

  it('a delete within 24 h takes back, later it does not', () => {
    const now = new Date(2026, 11, 7, 11)
    const fresh = row('event_create', 'e1', 8, new Date(2026, 11, 6, 12))
    const old = row('event_create', 'e2', 8, new Date(2026, 11, 6, 10))
    const gone = row('event_create', 'e3', 8, new Date(2026, 11, 7, 10), new Date())
    expect(decideRevokes([fresh, old, gone], now)).toEqual([fresh])
  })
})
