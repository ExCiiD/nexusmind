import { describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { relayAccessRequests } from '../../cloudflare/discord-bot/src/accessRequests'

type Row = Record<string, unknown> & { id: string; created_at: string }

/** Just enough of the PostgREST builder for relayAccessRequests: filters, order, limit, select after update. */
function fakeSupabase(rows: Row[], failPatch: (p: Record<string, unknown>) => boolean = () => false) {
  const reads: string[] = []
  const from = () => {
    const filters: ((r: Row) => boolean)[] = []
    let patch: Record<string, unknown> | null = null
    let columns = ''
    let max = Infinity
    const run = () => {
      if (patch && failPatch(patch)) return { data: null, error: { message: 'write failed' } }
      const hit = rows.filter((r) => filters.every((f) => f(r)))
      if (patch) hit.forEach((r) => Object.assign(r, patch))
      const sorted = [...hit].sort((a, b) => a.created_at.localeCompare(b.created_at)).slice(0, max)
      const picked = sorted.map((r) => Object.fromEntries(columns.split(',').map((c) => c.trim()).filter(Boolean).map((c) => [c, r[c]])))
      return { data: picked, error: null }
    }
    const q = {
      select(cols: string) { columns = cols; if (!patch) reads.push(cols); return q },
      update(p: Record<string, unknown>) { patch = p; return q },
      is(col: string, v: null) { filters.push((r) => (r[col] ?? null) === v); return q },
      eq(col: string, v: unknown) { filters.push((r) => r[col] === v); return q },
      not(col: string, _op: 'is', v: null) { filters.push((r) => (r[col] ?? null) !== v); return q },
      lt(col: string, v: string) { filters.push((r) => String(r[col]) < v); return q },
      order() { return q },
      limit(n: number) { max = n; return q },
      then(resolve: (v: unknown) => void) { resolve(run()) },
    }
    return q
  }
  return { sb: { from } as unknown as SupabaseClient, reads }
}

const NOW = new Date('2026-11-29T12:00:00Z')
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 86_400_000).toISOString()
const request = (id: string, over: Partial<Row> = {}): Row => ({
  id, created_at: daysAgo(0), riot_id: `P${id}#EUW`, region: 'euw', main_role: 'mid', contact: 'secret@example.com', message: 'private',
  notified_at: null, discord_message_id: null, ...over,
})

describe('relayAccessRequests', () => {
  it('posts each new request once, stores the message id, never reads the contact', async () => {
    const rows = [request('a'), request('b')]
    const { sb, reads } = fakeSupabase(rows)
    const posts: string[] = []
    const r = await relayAccessRequests(sb, { post: async (c) => { posts.push(c); return `10000000000000000${posts.length}` }, remove: async () => true }, NOW)
    expect(r).toEqual({ posted: 2, deleted: 0 })
    expect(rows.map((x) => x.discord_message_id)).toEqual(['100000000000000001', '100000000000000002'])
    expect(rows.every((x) => x.notified_at === NOW.toISOString())).toBe(true)
    expect(posts.join('\n')).not.toContain('secret@example.com')
    const columns = reads.flatMap((r) => r.split(',').map((c) => c.trim()))
    expect(columns).not.toContain('contact')
    expect(columns).not.toContain('message')
    const again = await relayAccessRequests(sb, { post: async () => { throw new Error('must not post twice') }, remove: async () => true }, NOW)
    expect(again.posted).toBe(0)
  })

  it('releases the claim when Discord refuses, so the next run retries', async () => {
    const rows = [request('a'), request('b')]
    const { sb } = fakeSupabase(rows)
    let calls = 0
    const r = await relayAccessRequests(sb, { post: async () => { calls++; return null }, remove: async () => true }, NOW)
    expect(r.posted).toBe(0)
    expect(calls).toBe(1)
    expect(rows.every((x) => x.notified_at === null)).toBe(true)
  })

  it('releases the claim when the post throws (network error)', async () => {
    const rows = [request('a')]
    const { sb } = fakeSupabase(rows)
    const r = await relayAccessRequests(sb, { post: async () => { throw new Error('network') }, remove: async () => true }, NOW)
    expect(r.posted).toBe(0)
    expect(rows[0].notified_at).toBeNull()
  })

  it('deletes the post and releases the claim when the message id cannot be saved (Cyber D1)', async () => {
    const rows = [request('a')]
    const { sb } = fakeSupabase(rows, (p) => 'discord_message_id' in p && p.discord_message_id !== null)
    const removed: string[] = []
    const r = await relayAccessRequests(sb, { post: async () => '444444444444444444', remove: async (id) => { removed.push(id); return true } }, NOW)
    expect(r.posted).toBe(0)
    expect(removed).toEqual(['444444444444444444'])
    expect(rows[0].notified_at).toBeNull()
    expect(rows[0].discord_message_id).toBeNull()
  })

  it('deletes its own posts from day 175 and clears the id, keeps younger ones', async () => {
    const rows = [
      request('old', { created_at: daysAgo(176), notified_at: daysAgo(176), discord_message_id: '111111111111111111' }),
      request('young', { created_at: daysAgo(100), notified_at: daysAgo(100), discord_message_id: '222222222222222222' }),
    ]
    const { sb } = fakeSupabase(rows)
    const removed: string[] = []
    const r = await relayAccessRequests(sb, { post: async () => '1', remove: async (id) => { removed.push(id); return true } }, NOW)
    expect(r.deleted).toBe(1)
    expect(removed).toEqual(['111111111111111111'])
    expect(rows.find((x) => x.id === 'old')?.discord_message_id).toBeNull()
    expect(rows.find((x) => x.id === 'young')?.discord_message_id).toBe('222222222222222222')
  })

  it('keeps the id when the deletion fails, so the database purge waits', async () => {
    const rows = [request('old', { created_at: daysAgo(176), notified_at: daysAgo(176), discord_message_id: '111111111111111111' })]
    const { sb } = fakeSupabase(rows)
    await relayAccessRequests(sb, { post: async () => '1', remove: async () => false }, NOW)
    expect(rows[0].discord_message_id).toBe('111111111111111111')
  })
})
