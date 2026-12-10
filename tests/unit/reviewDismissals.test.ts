import { readFileSync } from 'fs'
import { join } from 'path'
import { describe, expect, it, vi } from 'vitest'
import { momentsOf, type Moment } from '../../src/pages/TeamSessions/sessions/sessionsView'
import { canDismissMoment, dismissInputOf, hideDismissed, playedGamesOf, removedMoments, ruleOfMoment } from '../../src/pages/TeamSessions/sessions/dismissals'
import {
  REPORT_THRESHOLD, cleanReason, dismissMoment, dismissalReportMarkdown, dismissedKeyOf, listDismissedKeys, normalizeReason, summarizeDismissals,
  restoreDismissal, undoDismissal, type DismissalRow,
} from '../../src/lib/reviewDismissalsCore'
import type { SessionsReview } from '../../src/lib/sessionsReviewCore'

const ROOT = join(__dirname, '..', '..')
const MIGRATION = readFileSync(join(ROOT, 'supabase/migrations/20261205235000_team_review_dismissals.sql'), 'utf8')
const ROLLBACK = readFileSync(join(ROOT, 'supabase/rollback/20261205235000_rollback.sql'), 'utf8')

const NOW = Date.UTC(2026, 11, 5, 12)
const G1 = '11111111-1111-4111-8111-111111111111'
const G2 = '22222222-2222-4222-8222-222222222222'
const ME = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const MATE = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const ref = (gameId: string, gameIndex: number) => ({ sessionId: 's1', gameIndex, gameId, playedAt: NOW })
const death = (gameId: string, atSec: number, early: boolean) => ({
  ...ref(gameId, gameId === G1 ? 1 : 2), matchId: 'EUW1_1', atSec, tMs: atSec * 1000, clock: '', x: 1000, y: 2000, zone: 'bot-river' as const,
  early, isolated: true, reason: 'alone' as const, otherChampion: 'Vi', assisters: 0, vodSeekSec: atSec - 10,
})

/** A session of 2 games: I played G1 only; my mate played both; a guest played G2. */
function review(): SessionsReview {
  return {
    source: 'all', period: 'split', window: { from: null, to: NOW }, fetchedAt: '',
    sessions: [{ id: 's1', title: 'Scrim', eventKind: 'scrim', startsAt: NOW, games: 2, sources: ['scrim'] }],
    games: [],
    team: {
      figures: {} as never, n: {} as never,
      events: {
        deaths: [],
        fights: [{ ...ref(G2, 2), atSec: 900, kills: 3, deaths: 0, objective: null, delaySec: null, objectives: [], enemyCampsTaken: 0, platesTaken: 0, converted: false }],
        lostFights: [{ ...ref(G1, 1), startSec: 1215, atSec: 1240, type: 'teamfight', kills: 2, deaths: 4, lanes: [], involvedOurs: 5, involvedTheirs: 5, lostBy: 'objective', enemyPlates: 0, enemyObjective: true, x: null, y: null }],
        setups: [{ ...ref(G1, 1), kind: 'baron', atSec: 1325, wardsPlaced: 0, wardsCleared: 0, wardsKnown: true, outcome: 'lost', prio: null }],
        crossmap: [{ ...ref(G1, 1), atSec: 1327, kind: 'baron', verdict: 'no-trade', reason: null, value: null, objectiveValue: null }],
      },
    },
    players: [
      { memberId: ME, guestId: null, displayName: 'Nyra', role: 'MID', total: {} as never, radar: [], highlights: {} as never, games: [ref(G1, 1)], n: {} as never,
        events: { deaths: [death(G1, 300, true)], kills: [], objectives: [], crossmap: [], badWards: [] } },
      { memberId: MATE, guestId: null, displayName: 'Rook', role: 'ADC', total: {} as never, radar: [], highlights: {} as never, games: [ref(G1, 1), ref(G2, 2)], n: {} as never,
        events: { deaths: [death(G1, 760, false), death(G2, 400, true)], kills: [], objectives: [], crossmap: [], badWards: [] } },
      { memberId: 'guest:gt', guestId: 'gt', displayName: 'Talon', role: 'SUP', total: {} as never, radar: [], highlights: {} as never, games: [ref(G2, 2)], n: {} as never,
        events: { deaths: [death(G2, 500, false)], kills: [], objectives: [], crossmap: [], badWards: [] } },
    ],
  } as unknown as SessionsReview
}

const all = momentsOf(review())
const find = (p: (m: Moment) => boolean) => all.find(p)!

describe('« À revoir » removals · who may remove a moment', () => {
  const played = playedGamesOf(review(), ME)
  const player = { me: ME, isStaff: false, played }
  it('reads the games I played from the review', () => {
    expect([...played]).toEqual([G1])
  })
  it('the staff (coachs adjoints compris) removes any moment', () => {
    for (const m of all) expect(canDismissMoment(m, { me: 'coach', isStaff: true, played: new Set() })).toBe(true)
  })
  it('a player removes their own death and the team moments of their games', () => {
    expect(canDismissMoment(find((m) => m.memberId === ME), player)).toBe(true)
    expect(canDismissMoment(find((m) => m.kind === 'teamfight'), player)).toBe(true)
    expect(canDismissMoment(find((m) => m.kind === 'objective'), player)).toBe(true)
  })
  it('never a mate’s or a guest’s death, nor a moment of a game they did not play', () => {
    expect(canDismissMoment(find((m) => m.memberId === MATE && m.gameId === G1), player)).toBe(false)
    expect(canDismissMoment(find((m) => m.memberId === 'guest:gt'), player)).toBe(false)
    expect(canDismissMoment(find((m) => m.kind === 'fight'), player)).toBe(false) // G2: not played
    expect(canDismissMoment(find((m) => m.memberId === ME), { me: null, isStaff: false, played })).toBe(false)
  })
})

describe('« À revoir » removals · masking', () => {
  it('hides a removed moment for everyone, only that one', () => {
    const target = find((m) => m.kind === 'objective')
    const left = hideDismissed(all, new Set([dismissedKeyOf(target.gameId, target.id)]))
    expect(left).toHaveLength(all.length - 1)
    expect(left.some((m) => m.id === target.id)).toBe(false)
    expect(hideDismissed(all, new Set())).toEqual(all)
  })
  it('does not hide the same key on another game', () => {
    const m = find((x) => x.kind === 'teamfight')
    expect(hideDismissed([m], new Set([dismissedKeyOf(G2, m.id)]))).toHaveLength(1)
  })
})

/** The key check of public.dismiss_team_review_moment, in TypeScript (kept with the SQL by the test below). */
function serverAccepts(i: ReturnType<typeof dismissInputOf>): boolean {
  if (['isolated', 'early'].includes(i.kind)) {
    if (!i.subject || !/^(guest:[A-Za-z0-9_-]{1,64}|[0-9a-fA-F-]{36})$/.test(i.subject)) return false
    const prefix = `d:${i.subject}:${i.gameId}:`
    return i.momentKey.startsWith(prefix) && /^[0-9]{1,5}(\.[0-9]{1,3})?$/.test(i.momentKey.slice(prefix.length))
  }
  if (i.subject !== null) return false
  const prefix = `${i.kind === 'fight' ? 'f' : i.kind === 'objective' ? 'o' : 'l'}:${i.gameId}:`
  const rest = i.momentKey.slice(prefix.length)
  return i.momentKey.startsWith(prefix) && (i.kind === 'objective' ? /^[a-z]{1,16}:[0-9]{1,5}(\.[0-9]{1,3})?$/ : /^[0-9]{1,5}(\.[0-9]{1,3})?$/).test(rest)
}

describe('« À revoir » removals · what is journaled', () => {
  it('gives every moment kind its rule, tag and version, in the server’s formats', () => {
    for (const m of all) {
      const r = ruleOfMoment(m)
      expect(r.rule).toMatch(/^[a-z][A-Za-z0-9_.-]{0,63}$/)
      if (r.ruleTag) expect(r.ruleTag).toMatch(/^[A-Za-z0-9_.:-]{1,64}$/)
      expect(r.ruleVersion).toMatch(/^[A-Za-z0-9_.:/-]{1,64}$/)
    }
    expect(ruleOfMoment(find((m) => m.kind === 'objective'))).toMatchObject({ rule: 'objective.setupLost', ruleTag: 'baron:no-trade' })
    expect(ruleOfMoment(find((m) => m.kind === 'teamfight'))).toMatchObject({ rule: 'lostFight.teamfight', ruleTag: 'objective' })
    expect(ruleOfMoment(find((m) => m.memberId === ME)).rule).toBe('death.early')
  })
  it('sends a key the server accepts for every moment À revoir builds', () => {
    for (const m of all) expect(serverAccepts(dismissInputOf(m, null))).toBe(true)
    expect(serverAccepts({ ...dismissInputOf(find((m) => m.kind === 'fight'), null), gameId: G1 })).toBe(false)
  })
  it('keeps the subject and the reason as given, and a blank reason as none', () => {
    const i = dismissInputOf(find((m) => m.memberId === ME), '  on était 3  ')
    expect(i).toMatchObject({ gameId: G1, subject: ME, kind: 'early', atSec: 300 })
    expect(cleanReason(i.reason)).toBe('on était 3')
    expect(cleanReason('   ')).toBeNull()
    expect(cleanReason('x'.repeat(900))).toHaveLength(500)
  })
})

describe('« À revoir » removals · client calls', () => {
  const sbOf = (data: unknown, error: unknown = null) => ({ rpc: vi.fn(async () => ({ data, error })) })
  it('calls the RPCs with the server’s argument names', async () => {
    const sb = sbOf({ id: 'd1', status: 'dismissed' })
    const r = await dismissMoment(sb as never, dismissInputOf(find((m) => m.memberId === ME), ''))
    expect(r).toEqual({ id: 'd1', status: 'dismissed' })
    expect(sb.rpc).toHaveBeenCalledWith('dismiss_team_review_moment', expect.objectContaining({ p_game: G1, p_kind: 'early', p_subject: ME, p_reason: null, p_at_sec: 300 }))
    const keys = await listDismissedKeys(sbOf([{ id: 'd1', game_id: G1, moment_key: 'k', mine: true }]) as never, 'g')
    expect(keys).toEqual([{ id: 'd1', gameId: G1, momentKey: 'k', mine: true }])
    expect(await undoDismissal(sbOf(true) as never, 'd1')).toBe(true)
  })
  it('names the refusals', async () => {
    await expect(dismissMoment(sbOf(null, { code: '42501', message: 'FORBIDDEN' }) as never, dismissInputOf(all[0], null))).rejects.toThrow('FORBIDDEN')
    await expect(dismissMoment(sbOf(null, { code: 'PGRST202', message: 'x' }) as never, dismissInputOf(all[0], null))).rejects.toThrow('NOT_AVAILABLE')
    await expect(listDismissedKeys(sbOf(null, { code: 'P0002', message: 'NOT_FOUND' }) as never, 'g')).rejects.toThrow('NOT_FOUND')
  })
})

describe('« À revoir » removals · report', () => {
  const row = (p: Partial<DismissalRow>): DismissalRow => ({
    moment_kind: 'isolated', rule: 'death.isolated', rule_tag: 'alone', rule_version: 'players.v2', match_id: 'EUW1_9', at_sec: 754,
    dismissed_role: 'player', reason: null, created_at: '2026-12-05T10:00:00Z', ...p,
  })
  it('groups reasons once normalized and counts the removals without one', () => {
    const rows = [
      row({ reason: 'On était 3 !' }), row({ reason: 'on etait 3' }), row({ reason: '  ' }), row({}),
      row({ rule: 'objective.setupLost', moment_kind: 'objective', rule_tag: 'baron:no-trade', rule_version: 'objectiveRules.v7', reason: 'baron pas dispo' }),
    ]
    const [death, obj] = summarizeDismissals(rows)
    expect(death).toMatchObject({ rule: 'death.isolated', total: 4, noReason: 2, ready: false })
    expect(death.reasons).toEqual([{ text: 'On était 3 !', count: 2 }])
    expect(obj).toMatchObject({ rule: 'objective.setupLost', total: 1, noReason: 0 })
    expect(normalizeReason('Été, ÉTÉ!')).toBe('ete ete')
  })
  it('counts the threshold on the newest version only', () => {
    const old = Array.from({ length: 40 }, () => row({ rule_version: 'players.v1' }))
    const cur = Array.from({ length: REPORT_THRESHOLD - 1 }, () => row({ rule_version: 'players.v2' }))
    let [s] = summarizeDismissals([...old, ...cur])
    expect(s).toMatchObject({ latestVersion: 'players.v2', latestCount: REPORT_THRESHOLD - 1, ready: false, total: 40 + REPORT_THRESHOLD - 1 })
    ;[s] = summarizeDismissals([...old, ...cur, row({ rule_version: 'players.v2' })])
    expect(s.ready).toBe(true)
    // v10 is newer than v9 (numbers, not text).
    ;[s] = summarizeDismissals([row({ rule_version: 'objectiveRules.v9' }), row({ rule_version: 'objectiveRules.v10' })])
    expect(s.latestVersion).toBe('objectiveRules.v10')
  })
  it('writes the Markdown report without any user id', () => {
    const md = dismissalReportMarkdown([row({ reason: 'on était 3 | pas isolé' }), row({ dismissed_role: 'assistant_coach' })], { now: new Date(NOW) })
    expect(md).toContain('# Rapport des suppressions « À revoir »')
    expect(md).toContain('**Total : 2 suppressions**, dont 1 sans raison (50 %)')
    expect(md).toContain('en attente (2/30)')
    expect(md).toContain('on était 3 \\| pas isolé')
    expect(md).toContain('assistant_coach 1')
    expect(md).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/)
    expect(dismissalReportMarkdown([], { now: new Date(NOW) })).toContain('Aucune suppression')
  })
})

describe('« À revoir » removals · migration', () => {
  it('writes only through the two definer RPCs, with a pinned search_path', () => {
    expect(MIGRATION).not.toMatch(/for (insert|update|delete|all)\b/i)
    expect(MIGRATION).toMatch(/revoke all on table public\.team_review_dismissals from public, anon, authenticated;/)
    expect(MIGRATION).toMatch(/grant select on table public\.team_review_dismissals to authenticated;/)
    const definers = MIGRATION.match(/security definer\s+set search_path = ''/g) ?? []
    expect(definers).toHaveLength(4)
    // Cyber D5: every body is delimited by $$ (String.replace once turned one into $).
    expect(MIGRATION.match(/\$\$/g) ?? []).toHaveLength(8)
    expect(MIGRATION).not.toMatch(/(^|[^$])\$;\s*$/m)
    expect(MIGRATION).not.toMatch(/\bas \$\s*$/m)
    for (const fn of ['dismiss_team_review_moment(uuid, text, text, text, text, text, int, text, text)', 'undo_team_review_dismissal(uuid)', 'restore_team_review_moment(uuid)', 'team_review_dismissed_keys(uuid)']) {
      expect(MIGRATION).toContain(`revoke all on function public.${fn} from public, anon;`)
      expect(MIGRATION).toContain(`grant execute on function public.${fn} to authenticated;`)
    }
  })
  it('checks staff or a player of the game, a player’s own death only, and lets the author undo for 15 min', () => {
    expect(MIGRATION).toContain('private.is_group_staff(v_group, v_uid)')
    expect(MIGRATION).toContain('private.played_team_game(p_game, v_uid)')
    expect(MIGRATION).toMatch(/v_subject_user is null or v_subject_user <> v_uid/)
    expect(MIGRATION).toContain("match_json -> 'info' ->> 'gameDuration'")
    expect(MIGRATION).toMatch(/dismissed_by = v_uid and restored_at is null and created_at > now\(\) - interval '15 minutes'/)
  })
  it('keeps the SQL formats and the client in step', () => {
    for (const k of ['isolated', 'early', 'teamfight', 'skirmish', 'fight', 'objective']) expect(MIGRATION).toContain(`'${k}'`)
    expect(MIGRATION).toContain("'^[a-z][A-Za-z0-9_.-]{0,63}$'")
    expect(MIGRATION).toContain('char_length(reason) between 1 and 500')
  })
  it('rolls everything back', () => {
    for (const x of ['public.team_review_dismissed_keys(uuid)', 'public.restore_team_review_moment(uuid)', 'public.undo_team_review_dismissal(uuid)', 'public.dismiss_team_review_moment(uuid, text, text, text, text, text, int, text, text)', 'table if exists public.team_review_dismissals'])
      expect(ROLLBACK).toContain(x)
  })
})

describe('« À revoir » removals · Cyber D1 / D2 / D3', () => {
  it('D1: objective kinds from the engine only, and a cap per author', () => {
    expect(MIGRATION).toContain("'^(dragon|elder|grubs|herald|baron):")
    expect(MIGRATION).toMatch(/dismissed_by = v_uid and game_id = p_game\) >= 100/)
    expect(MIGRATION).toMatch(/created_at > now\(\) - interval '24 hours'\) >= 300/)
    expect(MIGRATION).toContain("raise exception 'TOO_MANY' using errcode = '54000'")
    // Every objective kind momentsOf builds is in the list.
    for (const k of ['dragon', 'elder', 'grubs', 'herald', 'baron']) expect(MIGRATION).toContain(k)
  })
  it('D2: the staff restores; the row stays, the keys and the unique index skip it', () => {
    const fn = MIGRATION.slice(MIGRATION.indexOf('function public.restore_team_review_moment'))
    expect(fn).toMatch(/set restored_by = v_uid, restored_at = now\(\)/)
    expect(fn).toMatch(/private\.is_group_staff\(d\.group_id, v_uid\)/)
    expect(MIGRATION).toMatch(/where game_id is not null and restored_at is null;/)
    expect(MIGRATION).toMatch(/and d\.restored_at is null/)
  })
  it('D2: lists the removed moments with their removal id', () => {
    const m = find((x) => x.kind === 'objective')
    expect(removedMoments(all, [{ id: 'd9', gameId: m.gameId, momentKey: m.id, mine: false }])).toEqual([{ moment: m, id: 'd9' }])
  })
  it('D2: calls the restore RPC and names TOO_MANY', async () => {
    const sb = { rpc: vi.fn(async () => ({ data: true, error: null })) }
    expect(await restoreDismissal(sb as never, 'd1')).toBe(true)
    expect(sb.rpc).toHaveBeenCalledWith('restore_team_review_moment', { p_id: 'd1' })
    const busy = { rpc: vi.fn(async () => ({ data: null, error: { code: '54000', message: 'TOO_MANY' } })) }
    await expect(dismissMoment(busy as never, dismissInputOf(all[0], null))).rejects.toThrow('TOO_MANY')
  })
  it('D2 / D4: the report counts restored removals apart and splits players and staff', () => {
    const r = (p: Partial<DismissalRow>): DismissalRow => ({ moment_kind: 'fight', rule: 'fight.noConversion', rule_tag: null, rule_version: 'conversion.90s', match_id: 'EUW1_1', at_sec: 60, dismissed_role: 'player', reason: null, created_at: '2026-12-05T10:00:00Z', ...p })
    const [s] = summarizeDismissals([r({}), r({ dismissed_role: 'coach' }), r({ restored_at: '2026-12-05T11:00:00Z' })])
    expect(s).toMatchObject({ total: 2, restored: 1, byPlayers: 1, byStaff: 1, latestCount: 2 })
    const md = dismissalReportMarkdown([r({}), r({ restored_at: '2026-12-05T11:00:00Z' })], { now: new Date(NOW) })
    expect(md).toContain('Remises par le staff (le moment était bon) : 1')
    expect(md).toContain('jamais des instructions')
  })
})
