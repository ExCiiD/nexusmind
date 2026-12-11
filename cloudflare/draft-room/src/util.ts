// Small crypto helpers shared by the worker and the room.

export async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export function randomToken(bytes = 24): string {
  const a = crypto.getRandomValues(new Uint8Array(bytes))
  let s = ''
  for (const b of a) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** Constant-time string comparison (length is not secret here: both sides are fixed-size hex or secrets of one length). */
export function constantTimeEqual(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a)
  const eb = new TextEncoder().encode(b)
  let d = ea.length ^ eb.length
  const n = Math.max(ea.length, eb.length)
  for (let i = 0; i < n; i++) d |= (ea[i] ?? 0) ^ (eb[i] ?? 0)
  return d === 0
}

/** Uniform integer in [0, n) from crypto.getRandomValues (rejection sampling, no modulo bias). */
export function secureRand(n: number): number {
  if (n <= 1) return 0
  const limit = Math.floor(0x1_0000_0000 / n) * n
  const buf = new Uint32Array(1)
  for (;;) {
    crypto.getRandomValues(buf)
    if (buf[0] < limit) return buf[0] % n
  }
}

/** Fixed one-second window counter kept in the socket attachment (it survives hibernation). */
export interface RateState {
  windowStart: number
  count: number
}
export const RATE_LIMIT = 10
export const RATE_ABUSE = 30

export function rateCheck(r: RateState, now: number): { r: RateState; verdict: 'ok' | 'limited' | 'abuse' } {
  const next = now - r.windowStart >= 1000 ? { windowStart: now, count: 1 } : { windowStart: r.windowStart, count: r.count + 1 }
  return { r: next, verdict: next.count > RATE_ABUSE ? 'abuse' : next.count > RATE_LIMIT ? 'limited' : 'ok' }
}
