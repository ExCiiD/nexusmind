// Pure rules of the draft-holder Edge Function (Drafter Ascend, lot 2 follow-up), tested by
// tests/unit/draftHolderEdge.test.ts. No Deno or network API here.

export const MAX_BODY_CHARS = 512
export const SERIES_ID = /^[A-Za-z0-9_-]{8,32}$/
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/** Constant-time comparison of the dedicated secret. A secret under 32 characters is never accepted. */
export function secretMatches(given: string | null, expected: string | undefined): boolean {
  if (!given || !expected || expected.length < 32) return false
  const a = new TextEncoder().encode(given)
  const b = new TextEncoder().encode(expected)
  let diff = a.length ^ b.length
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0)
  return diff === 0
}

/** « Bearer <jwt> » → the token, or null. */
export function bearerOf(header: string | null): string | null {
  const m = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/.exec(header ?? '')
  return m && m[1].length <= 4000 ? m[1] : null
}

/** The one action: { seriesId, holderUid } and nothing else. */
export function parseBody(raw: string): { seriesId: string; holderUid: string } | null {
  if (raw.length > MAX_BODY_CHARS) return null
  let b: unknown
  try { b = JSON.parse(raw) } catch { return null }
  if (!b || typeof b !== 'object' || Array.isArray(b)) return null
  const o = b as Record<string, unknown>
  const keys = Object.keys(o)
  if (keys.length !== 2 || !keys.includes('seriesId') || !keys.includes('holderUid')) return null
  if (typeof o.seriesId !== 'string' || !SERIES_ID.test(o.seriesId)) return null
  if (typeof o.holderUid !== 'string' || !UUID.test(o.holderUid)) return null
  return { seriesId: o.seriesId, holderUid: o.holderUid }
}

/** The second proof: the JWT's owner is the person who becomes holder. */
export const subMatches = (sub: string | null | undefined, holderUid: string): boolean => !!sub && sub === holderUid

/** Error text of set_draft_holder → HTTP status. */
export function statusOfRpcError(message: string | undefined): number {
  const m = message ?? ''
  if (m.includes('NOT_FOUND')) return 404
  if (m.includes('SERIES_ENDED')) return 409
  if (m.includes('NOT_A_MEMBER')) return 403
  return 500
}

/**
 * Fixed-window limiter, per series and for the whole function. Held in the isolate's memory: a best-effort brake (a
 * cold isolate starts again at zero), on top of the secret and the JWT. 20 changes a minute is far above real use
 * (a hand-over is a person clicking).
 */
export class RateLimiter {
  private windowStart = 0
  private total = 0
  private perKey = new Map<string, number>()
  constructor(private readonly maxTotal = 20, private readonly maxPerKey = 5, private readonly windowMs = 60_000) {}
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
