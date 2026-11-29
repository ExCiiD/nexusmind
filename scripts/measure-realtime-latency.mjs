#!/usr/bin/env node
/**
 * Measures the delay between a change by one member and the event at another member (29/11/2026, Realtime for the
 * shared team data, docs/contracts/realtime.md § Mesures).
 *
 * Two modes:
 * - `read` (default, writes nothing, any time): the parts that do not need a change. The REST round trip of a
 *   reload (anonymous read, RLS returns no row), and the time a Realtime channel takes to join and get the server's
 *   postgres_changes confirmation, as the hub does it.
 * - `e2e` (writes one row, ONLY with the user's go, after the migration): member B subscribes to `groups` on
 *   `user-shared:<uid>` as the app does; member A adds then removes a zero-width space at the end of their own
 *   display name in that group (nothing visible), N times. Each write stamps groups.members_changed_at (trigger of the
 *   migration, Cyber M1), which is the Lobby's signal; the script prints the delay A's write → B's event.
 *   Needs two signed-in test accounts of the same group:
 *     MEASURE_TOKEN_A, MEASURE_TOKEN_B (access tokens), MEASURE_GROUP (group id), MEASURE_UID_A (A's user id).
 *
 * Reads SUPABASE_URL / SUPABASE_ANON_KEY (or the MAIN_VITE_ names of the desktop build) from the environment or the repository's .env.
 * Usage: node scripts/measure-realtime-latency.mjs [read|e2e] [rounds]
 */
import { readFileSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createClient } from '@supabase/supabase-js'

const repo = join(dirname(fileURLToPath(import.meta.url)), '..')
const env = { ...process.env }
if (existsSync(join(repo, '.env'))) {
  for (const line of readFileSync(join(repo, '.env'), 'utf-8').split(/\r?\n/)) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim())
    if (m && env[m[1]] === undefined) env[m[1]] = m[2].replace(/^["']|["']$/g, '')
  }
}
const url = env.SUPABASE_URL ?? env.MAIN_VITE_SUPABASE_URL
const anon = env.SUPABASE_ANON_KEY ?? env.MAIN_VITE_SUPABASE_ANON_KEY
if (!url || !anon) { console.error('SUPABASE_URL / SUPABASE_ANON_KEY missing'); process.exit(2) }
const mode = process.argv[2] ?? 'read'
const rounds = Number(process.argv[3] ?? 10)

const stats = (xs) => {
  const s = [...xs].sort((a, b) => a - b)
  return { n: s.length, min: Math.round(s[0]), median: Math.round(s[Math.floor(s.length / 2)]), max: Math.round(s.at(-1)) }
}

async function joinTime(client, name, table, filter) {
  const t0 = performance.now()
  return new Promise((resolve) => {
    const ch = client.channel(name)
    const done = (ok, detail) => { const ms = performance.now() - t0; client.removeChannel(ch); resolve({ ok, ms, detail }) }
    ch.on('postgres_changes', { event: 'INSERT', schema: 'public', table, ...(filter ? { filter } : {}) }, () => {})
    ch.on('system', {}, (p) => { if (p?.extension === 'postgres_changes') done(p.status === 'ok', p.message) })
    ch.subscribe((s) => { if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT') done(false, s) })
    setTimeout(() => done(false, 'no answer in 15 s'), 15_000)
  })
}

if (mode === 'read') {
  const sb = createClient(url, anon, { auth: { persistSession: false } })
  const rest = []
  for (let i = 0; i < rounds; i++) {
    const t0 = performance.now()
    await sb.from('group_members').select('group_id').limit(1)
    rest.push(performance.now() - t0)
  }
  console.log('REST round trip of a reload (anonymous, no row):', stats(rest.slice(1)), '(first call, TLS included:', Math.round(rest[0]), 'ms)')
  const joins = []
  for (let i = 0; i < Math.min(rounds, 5); i++) {
    const r = await joinTime(sb, `measure-${i}-${Date.now()}`, 'notifications', 'user_id=eq.00000000-0000-0000-0000-000000000000')
    joins.push(r)
  }
  console.log('Realtime join + postgres_changes confirmation (published table):', stats(joins.map((j) => j.ms)), joins.every((j) => j.ok) ? 'all ok' : JSON.stringify(joins.map((j) => j.detail)))
  const shared = await joinTime(sb, `measure-shared-${Date.now()}`, 'groups', 'id=eq.00000000-0000-0000-0000-000000000000')
  console.log('Shared table groups today:', shared.ok ? `published, ${Math.round(shared.ms)} ms` : `not published yet (${shared.detail})`)
  await sb.removeAllChannels()
  process.exit(0)
}

if (mode === 'e2e') {
  const { MEASURE_TOKEN_A: ta, MEASURE_TOKEN_B: tb, MEASURE_GROUP: gid, MEASURE_UID_A: uidA } = env
  if (!ta || !tb || !gid || !uidA) { console.error('MEASURE_TOKEN_A, MEASURE_TOKEN_B, MEASURE_GROUP, MEASURE_UID_A needed'); process.exit(2) }
  const mk = (token) => {
    const c = createClient(url, anon, { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${token}` } } })
    c.realtime.setAuth(token)
    return c
  }
  const a = mk(ta), b = mk(tb)
  const { data: me } = await a.from('group_members').select('display_name').eq('group_id', gid).eq('user_id', uidA).single()
  let waiting = null
  const ch = b.channel(`user-shared:measure-${Date.now()}`)
  ch.on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'groups' }, (p) => { if (p.new?.id === gid) waiting?.(performance.now()) })
  await new Promise((resolve) => { ch.on('system', {}, (p) => { if (p?.status === 'ok') resolve() }); ch.subscribe() })
  const delays = []
  for (let i = 0; i < rounds; i++) {
    const got = new Promise((resolve) => { waiting = resolve; setTimeout(() => resolve(null), 10_000) })
    const t0 = performance.now()
    // A real change (a write that changes nothing stamps nothing): a trailing zero-width space, removed on the next round.
    const name = i % 2 === 0 ? `${me.display_name}\u200b` : me.display_name
    await a.from('group_members').update({ display_name: name }).eq('group_id', gid).eq('user_id', uidA)
    const t1 = await got
    if (t1) delays.push(t1 - t0)
    await new Promise((r) => setTimeout(r, 500))
  }
  if (rounds % 2 === 1) await a.from('group_members').update({ display_name: me.display_name }).eq('group_id', gid).eq('user_id', uidA)
  console.log('A writes → B gets the event:', stats(delays), `(${rounds - delays.length} lost)`)
  console.log('Add the screen side: 1 s debounce + one reload round trip (read mode).')
  await b.removeAllChannels()
  process.exit(0)
}
console.error('mode: read | e2e')
process.exit(2)
