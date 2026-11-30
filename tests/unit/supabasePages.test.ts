import { describe, it, expect } from 'vitest'
import { fetchAllPages, API_MAX_ROWS } from '../../src/lib/supabasePages'

/** A fake table of `n` rows served like PostgREST: `.range(from, to)` capped at the API's per-request maximum. */
function table(n: number) {
  const calls: Array<[number, number]> = []
  const page = async (from: number, to: number) => {
    calls.push([from, to])
    const end = Math.min(to + 1, from + API_MAX_ROWS, n)
    return { data: Array.from({ length: Math.max(0, end - from) }, (_, i) => from + i), error: null }
  }
  return { page, calls }
}

describe('fetchAllPages', () => {
  it('reads a short table in one request', async () => {
    const t = table(943)
    const r = await fetchAllPages(t.page, { max: 20000 })
    expect(r.data).toHaveLength(943)
    expect(t.calls).toEqual([[0, 999]])
  })

  it('reads past the 1 000-row cap, in order, without duplicates', async () => {
    const t = table(4321)
    const r = await fetchAllPages(t.page, { max: 20000 })
    expect(r.data).toEqual(Array.from({ length: 4321 }, (_, i) => i))
  })

  it('stops at max (guard against a runaway read)', async () => {
    const t = table(50000)
    const r = await fetchAllPages(t.page, { max: 2500 })
    expect(r.data).toHaveLength(2500)
    expect(t.calls.at(-1)).toEqual([2000, 2499])
  })

  it('reads an exactly full page then an empty one', async () => {
    const t = table(1000)
    const r = await fetchAllPages(t.page, { max: 20000 })
    expect(r.data).toHaveLength(1000)
  })

  it('returns the first error', async () => {
    const r = await fetchAllPages(async () => ({ data: null, error: { message: 'boom' } }), { max: 20000 })
    expect(r).toEqual({ data: null, error: { message: 'boom' } })
  })
})
