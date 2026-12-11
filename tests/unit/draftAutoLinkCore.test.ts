import { describe, expect, it } from 'vitest'
import { type DraftGate, autoLinkErrorCode, countdownParts, formatCountdown, parseGate, toEventDraftLink, waitView } from '../../src/lib/draftAutoLinkCore'

// SPEC_DRAFTER_11-12.md 5.10: the link made with the event, the waiting room before the room exists.

const A = 'a'.repeat(32)
const B = 'b'.repeat(32)
const ROW = { id: 'abcdEFGH12345678', scheduled_at: '2026-12-20T19:00:00+00:00', opened_at: null, status: 'open', draft_series_links: { adverse_token: A, spectator_token: B } }

describe('draftAutoLinkCore · the event\'s link', () => {
  it('builds the two short links, token in the fragment', () => {
    const l = toEventDraftLink(ROW)
    expect(l).toEqual({
      seriesId: 'abcdEFGH12345678', adverseLink: `https://asc3nd.app/d/abcdEFGH12345678#${A}`, spectatorLink: `https://asc3nd.app/d/abcdEFGH12345678#${B}`,
      memberLink: 'https://app.asc3nd.app/draft/abcdEFGH12345678', scheduledAt: ROW.scheduled_at, openedAt: null, status: 'open',
    })
  })
  it('a player who is not holder (AL-3): no token, only his own link', () => {
    for (const hidden of [null, [], undefined]) {
      expect(toEventDraftLink({ ...ROW, draft_series_links: hidden })).toMatchObject({ adverseLink: null, spectatorLink: null, memberLink: 'https://app.asc3nd.app/draft/abcdEFGH12345678' })
    }
    expect(JSON.stringify(toEventDraftLink({ ...ROW, draft_series_links: null }))).not.toContain('#')
  })
  it('takes the links as an object or a one-row array, and the opening and end', () => {
    expect(toEventDraftLink({ ...ROW, draft_series_links: [ROW.draft_series_links] })?.adverseLink).toContain(A)
    expect(toEventDraftLink({ ...ROW, opened_at: '2026-12-20T19:02:00Z', status: 'ended' })).toMatchObject({ openedAt: '2026-12-20T19:02:00Z', status: 'ended' })
  })
  it('anything unexpected gives null (no half link on screen)', () => {
    for (const bad of [null, undefined, 'x', {}, { ...ROW, id: 'bad id' }, { ...ROW, scheduled_at: null }, { ...ROW, draft_series_links: 'x' },
      { ...ROW, draft_series_links: { adverse_token: 'short', spectator_token: B } }, { ...ROW, draft_series_links: { adverse_token: A } }]) {
      expect(toEventDraftLink(bad)).toBeNull()
    }
  })
  it('maps server errors to codes the screens translate', () => {
    expect(autoLinkErrorCode(new Error('Error invoking remote method: Error: DAILY_LIMIT'))).toBe('DAILY_LIMIT')
    expect(autoLinkErrorCode({ message: 'TOO_EARLY' })).toBe('TOO_EARLY')
    expect(autoLinkErrorCode(new Error('weird'))).toBe('UNREACHABLE')
  })
})

describe('draftAutoLinkCore · the gate and the countdown', () => {
  const W = { state: 'waiting', scheduledAt: '2026-12-20T19:00:00Z', serverTime: '2026-12-20T18:00:00Z', kind: 'scrim', teamAName: 'Ascend', teamBName: 'Rivals', member: false, holder: false, canOpen: false }
  it('reads the states the RPC answers', () => {
    expect(parseGate({ state: 'manual' })).toEqual({ state: 'manual' })
    expect(parseGate({ state: 'unknown' })).toEqual({ state: 'unknown' })
    expect(parseGate({ state: 'forbidden' })).toEqual({ state: 'forbidden' })
    expect(parseGate(W)).toEqual(W)
    expect(parseGate({ ...W, kind: null, member: 'yes' })).toMatchObject({ kind: null, member: false })
  })
  it('refuses anything else (the page then shows the room as before)', () => {
    for (const bad of [null, 'waiting', {}, { state: 'later' }, { ...W, scheduledAt: 5 }, { ...W, teamAName: undefined }]) expect(parseGate(bad)).toBeNull()
  })
  it('before the time: countdown, after it: late, opened: open', () => {
    const g = parseGate(W) as Extract<DraftGate, { state: 'waiting' | 'open' }>
    expect(waitView(g, Date.parse('2026-12-20T18:59:59Z'))).toBe('countdown')
    expect(waitView(g, Date.parse('2026-12-20T19:00:00Z'))).toBe('late')
    expect(waitView({ ...g, state: 'open' }, 0)).toBe('open')
  })
  it('formats the countdown', () => {
    expect(countdownParts(-5)).toEqual({ d: 0, h: 0, m: 0, s: 0 })
    expect(formatCountdown(65_000)).toBe('01:05')
    expect(formatCountdown(3 * 3600e3 + 4 * 60e3 + 5e3)).toBe('03:04:05')
    expect(formatCountdown(2 * 86400e3 + 4 * 3600e3 + 5 * 60e3 + 9e3)).toBe('2 j 04:05:09')
    expect(formatCountdown(86400e3, 'd')).toBe('1 d 00:00:00')
  })
})
