/**
 * Reads every row of a Supabase query, page by page (AUDIT_SUPABASE_PRO, 29/11/2026).
 *
 * The REST API returns at most `API_MAX_ROWS` rows per request whatever `.limit()` asks (the project's API
 * "Max rows" setting, 1 000 by default on every plan). A `.limit(20000)` therefore silently stopped at 1 000 rows:
 * the staff dashboard and the team report lost data past that point (a group already had 943 such rows on 29/11).
 *
 * Pages are read with `.range()`. The first one alone; if it is full, the next ones go `PARALLEL` at a time, so a
 * big group costs one round trip per batch instead of one per page. `max` keeps the old upper bound as a guard
 * against a runaway read. The query must have a stable order (a unique column last) or pages could overlap.
 */
export const API_MAX_ROWS = 1000
const PARALLEL = 4

export interface PageResult<T> { data: T[] | null; error: { message: string; code?: string } | null }

export async function fetchAllPages<T>(
  page: (from: number, to: number) => PromiseLike<PageResult<T>>,
  opts: { max: number; pageSize?: number },
): Promise<PageResult<T>> {
  const size = Math.max(1, Math.min(opts.pageSize ?? API_MAX_ROWS, API_MAX_ROWS))
  const out: T[] = []
  const read = async (from: number): Promise<{ rows: T[]; full: boolean } | { error: PageResult<T>['error'] }> => {
    const to = Math.min(from + size, opts.max) - 1
    const res = await page(from, to)
    if (res.error) return { error: res.error }
    const rows = res.data ?? []
    return { rows, full: rows.length >= to - from + 1 }
  }

  let next = 0
  let batch = 1
  while (next < opts.max) {
    const starts: number[] = []
    for (let i = 0; i < batch && next < opts.max; i++, next += size) starts.push(next)
    const results = await Promise.all(starts.map(read))
    for (const r of results) {
      if ('error' in r) return { data: null, error: r.error }
      out.push(...r.rows)
      if (!r.full) return { data: out, error: null }
    }
    batch = PARALLEL
  }
  return { data: out, error: null }
}
