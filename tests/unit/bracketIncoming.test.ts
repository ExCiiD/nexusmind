import { afterEach, describe, expect, it, vi } from 'vitest'
import { INCOMING_TTL_MS, clearIncomingBracket, incomingBracketsNow, setIncomingBracket, takenBracket } from '../../src/components/Tournaments/bracketIncoming'
import type { BracketPayload } from '../../src/lib/bracketDeepLinkCore'

const page = (url: string): BracketPayload => ({ v: 1, site: 'generic', url, tokens: [{ text: 'A', x: 0, y: 0, w: 5, h: 10 }] })

describe('pages received from the extension', () => {
  afterEach(() => { clearIncomingBracket(); vi.useRealTimers() })

  it('add up (a pool or a round per page); the same page counts once; null clears them', () => {
    setIncomingBracket(page('https://x.example/1'), 0)
    setIncomingBracket(page('https://x.example/2'), 1000)
    setIncomingBracket(page('https://x.example/1'), 2000)
    expect(incomingBracketsNow(2000).map((p) => p.url)).toEqual(['https://x.example/2', 'https://x.example/1'])
    clearIncomingBracket()
    expect(incomingBracketsNow()).toEqual([])
  })

  it('privacy policy 0.5 § 7: a page is kept 10 minutes at most', () => {
    vi.useFakeTimers()
    const t0 = Date.now()
    setIncomingBracket(page('https://x.example/1'), t0)
    setIncomingBracket(page('https://x.example/2'), t0 + 60_000)
    expect(incomingBracketsNow(t0 + INCOMING_TTL_MS - 1)).toHaveLength(2)
    expect(incomingBracketsNow(t0 + INCOMING_TTL_MS).map((p) => p.url)).toEqual(['https://x.example/2'])
    expect(incomingBracketsNow(t0 + 60_000 + INCOMING_TTL_MS)).toEqual([])
  })

  it('Cyber PP4: the 10 minutes count from the arrival in the main process, not from the take', () => {
    const p = page('https://x.example/1')
    const t0 = 1_000_000
    const taken = takenBracket({ payload: p, receivedAt: t0 }, t0 + 9 * 60_000)!
    expect(taken).toEqual({ payload: p, receivedAt: t0 })
    setIncomingBracket(taken.payload, taken.receivedAt, t0 + 9 * 60_000)
    expect(incomingBracketsNow(t0 + 9 * 60_000)).toHaveLength(1)
    expect(incomingBracketsNow(t0 + INCOMING_TTL_MS)).toEqual([])
    // A time in the future is clamped to now; a bare payload counts from now.
    expect(takenBracket({ payload: p, receivedAt: t0 + 5_000 }, t0)!.receivedAt).toBe(t0)
    expect(takenBracket(p, t0)).toEqual({ payload: p, receivedAt: t0 })
    expect(takenBracket(null)).toBeNull()
  })
})
