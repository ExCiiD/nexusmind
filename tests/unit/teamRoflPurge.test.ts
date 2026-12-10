import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { currentPatchOf, purgePlan, secretMatches } from '../../supabase/functions/team-rofl-purge/purgeCore'

const G = '1000000a-0000-0000-0000-00000000000b'
const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`

describe('team-rofl-purge (Cyber RF4)', () => {
  it('reads the current patch from Data Dragon\'s versions list', () => {
    expect(currentPatchOf(['16.24.1', '16.23.1'])).toBe('16.24')
    expect(currentPatchOf(['lolpatch_7.20', '16.3.1'])).toBe('16.3')
    expect(currentPatchOf([])).toBeNull()
    expect(currentPatchOf({ x: 1 })).toBeNull()
  })

  it('removes files by batches of 100, then the rows, each once', () => {
    const rows = [
      ...Array.from({ length: 150 }, (_, i) => ({ name: `${G}/${id(i)}.rofl`, session_game_id: id(i), reason: 'age' })),
      { name: `${G}/${id(999)}.rofl`, session_game_id: null, reason: 'orphan' },
      { name: null, session_game_id: id(1000), reason: 'no-file' },
      { name: `${G}/${id(1)}.rofl`, session_game_id: id(1), reason: 'patch' },
    ]
    const plan = purgePlan(rows)
    expect(plan.fileBatches.map((b) => b.length)).toEqual([100, 51])
    expect(plan.rowIds).toHaveLength(151)
    expect(plan.rowIds).toContain(id(1000))
  })

  it('never passes a path it did not get from the bucket\'s naming', () => {
    const plan = purgePlan([{ name: '../backups/x', session_game_id: 'nope', reason: 'orphan' }, { name: `${G}/${id(1)}.rofl`, session_game_id: id(1), reason: 'age' }])
    expect(plan.fileBatches).toEqual([[`${G}/${id(1)}.rofl`]])
    expect(plan.rowIds).toEqual([id(1)])
  })

  it('answers only the pg_cron call that carries the secret', () => {
    const secret = 'a'.repeat(32)
    expect(secretMatches(secret, secret)).toBe(true)
    expect(secretMatches('b'.repeat(32), secret)).toBe(false)
    expect(secretMatches(null, secret)).toBe(false)
    expect(secretMatches('short', 'short')).toBe(false)
    expect(secretMatches(secret, undefined)).toBe(false)
  })

  it('the function removes files before rows and checks the secret first', () => {
    const src = readFileSync(join(__dirname, '../../supabase/functions/team-rofl-purge/index.ts'), 'utf-8')
    expect(src.indexOf('secretMatches(')).toBeLessThan(src.indexOf('createClient('))
    expect(src.indexOf(".storage.from('team-rofls').remove")).toBeLessThan(src.indexOf(".from('team_session_rofls').delete"))
  })
})
