// Pure rules of the draft-record Edge Function (Drafter Ascend, lot 6), tested by tests/unit/draftRecordEdge.test.ts.
// No Deno or network API here.

export const MAX_BODY_CHARS = 100_000
export const SERIES_ID = /^[A-Za-z0-9_-]{8,32}$/

/** Constant-time comparison of the dedicated secret. A secret under 32 characters is never accepted. */
export function secretMatches(given: string | null, expected: string | undefined): boolean {
  if (!given || !expected || expected.length < 32) return false
  const a = new TextEncoder().encode(given)
  const b = new TextEncoder().encode(expected)
  let diff = a.length ^ b.length
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0)
  return diff === 0
}

/**
 * The one action: { seriesId, games } and nothing else. The shape of every game is checked by the database function
 * itself (record_draft_series), so this only keeps what is not a series or a list of at most 7 games out.
 */
export function parseBody(raw: string): { seriesId: string; games: unknown[] } | null {
  if (raw.length > MAX_BODY_CHARS) return null
  let b: unknown
  try { b = JSON.parse(raw) } catch { return null }
  if (!b || typeof b !== 'object' || Array.isArray(b)) return null
  const o = b as Record<string, unknown>
  const keys = Object.keys(o)
  if (keys.length !== 2 || !keys.includes('seriesId') || !keys.includes('games')) return null
  if (typeof o.seriesId !== 'string' || !SERIES_ID.test(o.seriesId)) return null
  if (!Array.isArray(o.games) || o.games.length < 1 || o.games.length > 7) return null
  return { seriesId: o.seriesId, games: o.games }
}

/** Error text of record_draft_series → HTTP status (the text is never sent back). */
export function statusOfRpcError(message: string | undefined): number {
  const m = message ?? ''
  if (m.includes('ALREADY_RECORDED')) return 409
  if (m.includes('NOT_FOUND')) return 404
  if (m.includes('INVALID_')) return 422
  return 500
}

/**
 * Fixed-window limiter, per series and for the whole function, held in the isolate's memory: a best-effort brake on top
 * of the secret. A series is filed once, so 5 tries a minute for one series is generous.
 */
export class RateLimiter {
  private windowStart = 0
  private total = 0
  private perKey = new Map<string, number>()
  constructor(private readonly maxTotal = 30, private readonly maxPerKey = 5, private readonly windowMs = 60_000) {}
  allow(key: string, now: number): boolean {
    if (now - this.windowStart >= this.windowMs) {
      this.windowStart = now
      this.total = 0
      this.perKey.clear()
    }
    const k = (this.perKey.get(key) ?? 0) + 1
    if (this.total + 1 > this.maxTotal || k > this.maxPerKey) return false
    this.total++
    this.perKey.set(key, k)
    return true
  }
}
