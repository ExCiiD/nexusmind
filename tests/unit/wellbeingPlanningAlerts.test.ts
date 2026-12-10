import { describe, it, expect, vi } from 'vitest'
import { addCheckin, answerRecovery, checkinLevel, getScaleMin, greyedEventIds, keepScrim, listEventAlerts, sharePreview, statesAtOrUnder } from '../../src/lib/wellbeingCore'
import { lowSuggestionsToShow, SNOOZE_MS } from '../../src/lib/wellbeingBannerCore'
import { directMessageText, DIRECT_MESSAGE_TYPES, parseWellbeingButton, wellbeingAnswerReply, wellbeingRecoveryButtons } from '../../src/lib/discordBotCore'
import type { WellbeingEventAlert } from '../../src/lib/wellbeing'
import type { AppNotification } from '../../src/lib/notifications'

const alert = (over: Partial<WellbeingEventAlert>): WellbeingEventAlert => ({
  id: 'a', groupId: 'g', eventId: 'e', userId: 'u', reportedAt: '2026-12-07T08:00:00Z', promptSentAt: null, deadlineAt: null,
  autoCancel: false, answer: null, keptBy: null, outcome: null, outcomeReason: null, ...over,
})

describe('check-in levels (0-5, DECISIONS 07/12)', () => {
  it('0 is critical, 1-2 low, 3+ nothing', () => {
    expect(checkinLevel({ energy: 3, mood: 0, sleep: 5 })).toBe('critical')
    expect(checkinLevel({ energy: 2, mood: 4, sleep: 5 })).toBe('low')
    expect(checkinLevel({ energy: 3, mood: 3, sleep: 3 })).toBeNull()
  })
  it('names the states at or under a value, in a fixed order', () => {
    expect(statesAtOrUnder({ energy: 0, mood: 2, sleep: 0 }, 0)).toEqual([{ state: 'energy', value: 0 }, { state: 'sleep', value: 0 }])
  })
})

describe('audit v2 B3: never lose a check-in', () => {
  it('a server on 1-5 refuses a 0: saved again with 1, and said', async () => {
    const insert = vi.fn()
      .mockResolvedValueOnce({ error: { code: '23514', message: 'check' } })
      .mockResolvedValueOnce({ error: null })
    expect(await addCheckin({ from: () => ({ insert }) } as never, { energy: 3, mood: 0, sleep: 4 })).toEqual({ zeroRaised: true })
    expect(insert).toHaveBeenLastCalledWith({ energy: 3, mood: 1, sleep: 4, note: null })
  })
  it('no retry without a 0, nor on another error', async () => {
    const insert = vi.fn().mockResolvedValue({ error: { code: '42501', message: 'denied' } })
    await expect(addCheckin({ from: () => ({ insert }) } as never, { energy: 3, mood: 0, sleep: 4 })).rejects.toBeTruthy()
    expect(insert).toHaveBeenCalledTimes(1)
  })
  it('the scale starts at 0 only when the server says so', async () => {
    expect(await getScaleMin({ rpc: vi.fn().mockResolvedValue({ data: { min: 0, max: 5 }, error: null }) } as never)).toBe(0)
    expect(await getScaleMin({ rpc: vi.fn().mockResolvedValue({ data: null, error: { code: 'PGRST202', message: 'missing' } }) } as never)).toBe(1)
  })
})

describe('sharePreview: what the staff of each group will see', () => {
  const groups = [{ id: 'g1', name: 'Shared', shared: true }, { id: 'g2', name: 'Private', shared: false }]
  it('a 0: details where shared, « possible indisponibilité » elsewhere', () => {
    const p = sharePreview({ energy: 3, mood: 0, sleep: 4 }, groups)
    expect(p[0]).toMatchObject({ tells: 'details', states: [{ state: 'mood', value: 0 }] })
    expect(p[1]).toMatchObject({ tells: 'unavailability', states: [] })
  })
  it('a low: only where shared', () => {
    const p = sharePreview({ energy: 2, mood: 3, sleep: 4 }, groups)
    expect(p.map((x) => x.tells)).toEqual(['details', 'nothing'])
  })
  it('nothing low: nothing anywhere', () => {
    expect(sharePreview({ energy: 4, mood: 4, sleep: 4 }, groups).every((x) => x.tells === 'nothing')).toBe(true)
  })
})

describe('greyedEventIds', () => {
  it('open and sub-needed alerts grey their event, recovered and cancelled ones do not', () => {
    const ids = greyedEventIds([alert({ eventId: 'e1' }), alert({ eventId: 'e2', outcome: 'sub_needed' }), alert({ eventId: 'e3', outcome: 'recovered' }), alert({ eventId: 'e4', outcome: 'cancelled' })])
    expect([...ids].sort()).toEqual(['e1', 'e2'])
  })
})

describe('alerts API', () => {
  it('lists a group\'s alerts through the neutral RPC (Cyber W1), and none before the migration', async () => {
    const rows = [{ id: 'a', group_id: 'g', event_id: 'e', user_id: 'u', reported_at: 'r', prompt_sent_at: null, deadline_at: null, auto_cancel: true, kept_by: null, outcome: null }]
    const rpc = vi.fn().mockResolvedValue({ data: rows, error: null })
    expect(await listEventAlerts({ rpc } as never, 'g')).toEqual([alert({ autoCancel: true, reportedAt: 'r' })])
    expect(rpc).toHaveBeenCalledWith('list_wellbeing_event_alerts', { p_group: 'g' })
    expect(await listEventAlerts({ rpc: vi.fn().mockResolvedValue({ data: null, error: { code: 'PGRST202', message: 'missing' } }) } as never, 'g')).toEqual([])
  })
  it('answers and keeps through their RPCs', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: 'recovered', error: null })
    expect(await answerRecovery({ rpc } as never, 'a', 'yes')).toBe('recovered')
    expect(rpc).toHaveBeenCalledWith('answer_wellbeing_recovery', { p_alert: 'a', p_answer: 'yes' })
    await keepScrim({ rpc } as never, 'a')
    expect(rpc).toHaveBeenLastCalledWith('keep_wellbeing_scrim', { p_alert: 'a' })
  })
})

describe('Planning banner: low-state suggestions', () => {
  const now = Date.parse('2026-12-07T12:00:00Z')
  const note = (id: string, over: Partial<AppNotification> & { data?: Record<string, unknown> }): AppNotification => ({
    id, type: 'wellbeing_low_suggestion', link: '/planning', read: false, createdAt: '2026-12-07T10:00:00Z', ...over,
    data: { groupId: 'g', playerId: 'p1', ...over.data },
  })
  it('this group\'s, recent, not snoozed, one per player', () => {
    const list = [
      note('n1', {}), note('n0', { createdAt: '2026-12-07T09:00:00Z' }),
      note('n2', { data: { groupId: 'other', playerId: 'p2' } }),
      note('n3', { data: { playerId: 'p3' }, createdAt: '2026-12-06T10:00:00Z' }),
      note('n4', { data: { playerId: 'p4' } }),
      note('n5', { data: { playerId: 'p5', scheduledAt: '2026-12-07T11:00:00Z' } }),
    ]
    expect(lowSuggestionsToShow(list, 'g', { n4: now + SNOOZE_MS }, now).map((n) => n.id)).toEqual(['n1'])
  })
})

describe('Discord: no health data, buttons', () => {
  it('sends the wellbeing notices by DM without any state', () => {
    for (const type of ['wellbeing_event_at_risk', 'wellbeing_recovery_check', 'wellbeing_sub_needed'] as const) {
      expect(DIRECT_MESSAGE_TYPES).toContain(type)
      const text = directMessageText({ type, data: { playerName: 'Kaito', eventTitle: 'Scrim', states: [{ state: 'mood', value: 0 }], scheduledAt: '2026-12-08T18:00:00Z' } })
      expect(text).not.toMatch(/mood|humeur|energy|sleep/i)
    }
    expect(DIRECT_MESSAGE_TYPES).not.toContain('wellbeing_low_suggestion')
    // Cyber W1: never whether the player feels better.
    for (const type of ['wellbeing_scrim_cancel_planned', 'wellbeing_event_cleared', 'wellbeing_scrim_auto_cancelled', 'wellbeing_sub_needed'] as const) {
      expect(directMessageText({ type, data: { playerName: 'Kaito', eventTitle: 'Scrim', cancelAt: '2026-12-08T17:00:00Z' } })).not.toMatch(/better|feel/i)
    }
  })
  it('round-trips the buttons and refuses anything else', () => {
    const id = '0b1e8f4a-1111-4222-8333-944445555666'
    const ids = (wellbeingRecoveryButtons(id)[0] as { components: Array<{ custom_id: string }> }).components.map((c) => c.custom_id)
    expect(ids.map(parseWellbeingButton)).toEqual([{ alertId: id, answer: 'yes' }, { alertId: id, answer: 'no' }, { alertId: id, answer: 'unsure' }])
    expect(parseWellbeingButton(`wbr:${id}:maybe`)).toBeNull()
    expect(parseWellbeingButton('wbr:not-a-uuid:yes')).toBeNull()
    expect(parseWellbeingButton(42)).toBeNull()
  })
  it('replies once saved', () => {
    expect(wellbeingAnswerReply('recovered', null)).toMatch(/better/)
    expect(wellbeingAnswerReply('sub_needed', null)).toMatch(/sub/)
    expect(wellbeingAnswerReply(null, 'ALERT_CLOSED')).toMatch(/closed/)
  })
})
