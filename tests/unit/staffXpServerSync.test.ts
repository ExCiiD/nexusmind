/**
 * public.staff_xp_actions (supabase/migrations/20261206180000_staff_xp_server.sql) must be STAFF_XP_ACTIONS'
 * server half, value for value, and the SQL guardrails the same numbers as the TypeScript ones. Changing a value
 * means a new migration that updates the table, and this test pointing at it.
 */
import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { STAFF_XP_ACTIONS, STAFF_XP_GLOBAL_DAILY_CAP, STAFF_XP_SERVER_CHANNELS, STAFF_XP_CHANNELS } from '../../src/lib/staffXpCore'

const root = join(__dirname, '..', '..')
const MIGRATION = 'supabase/migrations/20261206180000_staff_xp_server.sql'
const sql = readFileSync(join(root, MIGRATION), 'utf8')

/** Every (action, xp, cap) the migrations write into staff_xp_actions, the latest value winning. */
function serverTable(): Map<string, { xp: number; dailyCap: number }> {
  const out = new Map<string, { xp: number; dailyCap: number }>()
  const files = readdirSync(join(root, 'supabase/migrations')).filter((f) => f.endsWith('.sql') && f >= '20261206180000').sort()
  for (const f of files) {
    const text = readFileSync(join(root, 'supabase/migrations', f), 'utf8')
    for (const block of text.matchAll(/insert into public\.staff_xp_actions[^;]*?values([\s\S]*?)on conflict/gi)) {
      for (const m of block[1].matchAll(/\('([a-z_]+)',\s*(\d+),\s*(\d+)\)/g)) out.set(m[1], { xp: Number(m[2]), dailyCap: Number(m[3]) })
    }
  }
  return out
}

describe('staff XP: server table = staffXpCore', () => {
  it('same server actions, same XP, same caps', () => {
    const server = serverTable()
    const ts = Object.entries(STAFF_XP_ACTIONS).filter(([, a]) => a.where === 'server')
    expect([...server.keys()].sort()).toEqual(ts.map(([id]) => id).sort())
    for (const [id, a] of ts) expect(server.get(id), id).toEqual({ xp: a.xp, dailyCap: a.dailyCap })
  })

  it('no local action on the server, and the local channels pay only local actions', () => {
    const server = serverTable()
    for (const [id, a] of Object.entries(STAFF_XP_ACTIONS)) if (a.where === 'local') expect(server.has(id), id).toBe(false)
    const src = readFileSync(join(root, 'src/lib/staffXpCore.ts'), 'utf8')
    const rules = src.slice(src.indexOf('export const STAFF_XP_CHANNELS'))
    for (const [id, a] of Object.entries(STAFF_XP_ACTIONS)) if (a.where === 'server') expect(rules.includes(`'${id}'`), id).toBe(false)
  })

  it('same guardrails: global daily cap, 24 h take-back', () => {
    expect(sql).toMatch(new RegExp(`v_global_cap constant int := ${STAFF_XP_GLOBAL_DAILY_CAP};`))
    expect(sql).toMatch(/created_at > now\(\) - interval '24 hours'/)
  })

  it('every server action is paid by some trigger', () => {
    const triggers = sql.slice(sql.indexOf('-- 4. One trigger function per table'))
    for (const [id, a] of Object.entries(STAFF_XP_ACTIONS)) if (a.where === 'server') expect(triggers.includes(`'${id}'`), id).toBe(true)
  })

  it('a channel is either paid by the server or locally, never both', () => {
    for (const c of STAFF_XP_SERVER_CHANNELS) expect(c in STAFF_XP_CHANNELS, c).toBe(false)
  })
})
