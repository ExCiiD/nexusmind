/**
 * The server bounds the engine version a team game's summary may claim (Cyber MW2, 03/12): the constant of
 * private.max_objective_rules_version() in supabase/migrations/20261203150000_team_summary_minimap_writer.sql must follow
 * OBJECTIVE_RULES_SPEC.version, or every summary of a newer engine would be refused.
 */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { OBJECTIVE_RULES_SPEC } from '../../src/lib/microReview/objectiveRules'

const sql = readFileSync(join(__dirname, '../../supabase/migrations/20261203150000_team_summary_minimap_writer.sql'), 'utf8')

describe('team summary writer migration (03/12)', () => {
  it('the newest engine version the server accepts is the engine’s own', () => {
    const m = sql.match(/function private\.max_objective_rules_version\(\)[\s\S]*?\$\$ select (\d+) \$\$/)
    expect(m).not.toBeNull()
    expect(Number(m![1])).toBe(OBJECTIVE_RULES_SPEC.version)
  })
  it('is applied after the linked accounts migration and reads that table only when it exists', () => {
    expect(sql).toMatch(/apply AFTER 20261202160000_member_linked_accounts\.sql/)
    expect(sql).toMatch(/to_regclass\('public\.member_riot_accounts'\)/)
    expect(sql).toMatch(/256 \* 1024/)
  })
})
