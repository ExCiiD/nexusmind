/**
 * The server bounds the engine version a team game's summary may claim (Cyber MW2, 03/12): the constant of
 * private.max_objective_rules_version() must follow OBJECTIVE_RULES_SPEC.version, or every summary of a newer engine would
 * be refused. It was set to 6 by 20261203150000_team_summary_minimap_writer.sql and is raised to 7 by
 * 20261205190000_objective_rules_v7.sql (05/12: the prio reads the corner of the side lanes).
 */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { OBJECTIVE_RULES_SPEC, hasCurrentObjectiveRules, isReadableObjectiveRules } from '../../src/lib/microReview/objectiveRules'
import { keepsStoredSummary } from '../../src/lib/analystCore'

const read = (path: string) => readFileSync(join(__dirname, '../..', path), 'utf8')
const sql = read('supabase/migrations/20261203150000_team_summary_minimap_writer.sql')
const v7 = read('supabase/migrations/20261205190000_objective_rules_v7.sql')
const v7Rollback = read('supabase/rollback/20261205190000_rollback.sql')
const capOf = (text: string) => Number(text.match(/function private\.max_objective_rules_version\(\)[\s\S]*?\$\$ select (\d+) \$\$/)?.[1])

describe('team summary writer migration (03/12)', () => {
  it('the newest engine version the server accepts is the engine’s own (latest migration)', () => {
    expect(capOf(v7)).toBe(OBJECTIVE_RULES_SPEC.version)
  })
  it('the migration before it accepted one version less, and the rollback goes back to it', () => {
    expect(capOf(sql)).toBe(6)
    expect(capOf(v7Rollback)).toBe(capOf(sql))
    expect(v7).toMatch(/apply AFTER 20261203150000_team_summary_minimap_writer\.sql/)
    // The constant only: the writer RPC itself is not redefined.
    expect(v7).not.toMatch(/set_team_game_timeline_summary\s*\(/)
    expect(v7).toMatch(/revoke all on function private\.max_objective_rules_version\(\) from public, anon, authenticated/)
  })
  it('is applied after the linked accounts migration and reads that table only when it exists', () => {
    expect(sql).toMatch(/apply AFTER 20261202160000_member_linked_accounts\.sql/)
    expect(sql).toMatch(/to_regclass\('public\.member_riot_accounts'\)/)
    expect(sql).toMatch(/256 \* 1024/)
  })
})

describe('rules version 7 while the server may still be at 6 (05/12)', () => {
  const block = (v: number) => ({ v, roles: [], objectives: [] })
  it('a version 6 block is still shown, and read again where the raw timeline is', () => {
    expect(isReadableObjectiveRules(block(6))).toBe(true)
    expect(isReadableObjectiveRules(block(7))).toBe(true)
    expect(hasCurrentObjectiveRules(block(6))).toBe(false)
    expect(hasCurrentObjectiveRules(block(7))).toBe(true)
    // Older shapes and versions from the future are not shown.
    expect(isReadableObjectiveRules(block(5))).toBe(false)
    expect(isReadableObjectiveRules(block(8))).toBe(false)
    expect(isReadableObjectiveRules(null)).toBe(false)
    expect(OBJECTIVE_RULES_SPEC.readableFrom).toBe(6)
  })
  it('a PC without the minimap never replaces a summary read on the minimap, whatever the engine version', () => {
    const summary = (positions: string, v: number) => ({ players: { positions, objectiveRules: block(v) } })
    // The RPC would let this one through (newer engine): the client keeps the stored reading.
    expect(keepsStoredSummary(summary('minimap', 6), summary('timeline', 7), false)).toBe(true)
    expect(keepsStoredSummary(summary('minimap', 7), summary('timeline', 7), false)).toBe(true)
    // A minimap reading replaces anything; a timeline one replaces a timeline one or nothing.
    expect(keepsStoredSummary(summary('minimap', 6), summary('minimap', 7), false)).toBe(false)
    expect(keepsStoredSummary(summary('timeline', 6), summary('timeline', 7), false)).toBe(false)
    expect(keepsStoredSummary(null, summary('timeline', 7), false)).toBe(false)
    // The staff's « Relire » forces it (p_force).
    expect(keepsStoredSummary(summary('minimap', 6), summary('timeline', 7), true)).toBe(false)
  })
})
