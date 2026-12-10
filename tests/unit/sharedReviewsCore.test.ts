import { describe, it, expect, vi } from 'vitest'
import { clockToSec, isReviewTask, localRefOf, metaOfMatchData, secLabel, shareErrorKey, toSharedNotes, youtubeVideoOf } from '../../src/lib/sharedReviewsCore'
import { addCoachNote, deleteCoachNote, listCoachNotes, listMySharedReviews, listSharedReviews, shareReview, unshareReview, updateCoachNote } from '../../src/lib/sharedReviewsDb'

describe('youtubeVideoOf', () => {
  it('reads watch, youtu.be, shorts and the start', () => {
    expect(youtubeVideoOf('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=90')).toEqual({ id: 'dQw4w9WgXcQ', start: 90 })
    expect(youtubeVideoOf('https://youtu.be/dQw4w9WgXcQ')).toEqual({ id: 'dQw4w9WgXcQ', start: null })
    expect(youtubeVideoOf('https://youtube.com/shorts/dQw4w9WgXcQ?t=1m30s')).toEqual({ id: 'dQw4w9WgXcQ', start: 90 })
  })
  it('refuses what the server refuses: another host, another length, no id', () => {
    expect(youtubeVideoOf('https://vimeo.com/123456789')).toBeNull()
    expect(youtubeVideoOf('https://www.youtube.com/watch?v=abc123')).toBeNull() // 6 characters: not a video id
    expect(youtubeVideoOf('https://www.youtube.com/channel/UCabc')).toBeNull()
    expect(youtubeVideoOf('javascript:alert(1)')).toBeNull()
    expect(youtubeVideoOf('')).toBeNull()
  })
})

describe('clockToSec / secLabel', () => {
  it('round-trips', () => {
    expect(clockToSec('2:14')).toBe(134)
    expect(clockToSec('1:02:03')).toBe(3723)
    expect(clockToSec('2:75')).toBeNull()
    expect(clockToSec('abc')).toBeNull()
    expect(secLabel(134)).toBe('2:14')
    expect(secLabel(3723)).toBe('1:02:03')
  })
})

describe('toSharedNotes', () => {
  it('external review: the video time, kinds kept, empty notes dropped, video order', () => {
    const out = toSharedNotes([
      { time: '6:40', note: ' Face-check ', videoTime: 400.8, kind: 'mistake' },
      { time: '2:14', note: 'Push mid', videoTime: 134, kind: 'moment' },
      { time: '3:00', note: '   ' },
      { time: '9:00', note: 'Clock only' },
    ])
    expect(out).toEqual([
      { time: '2:14', note: 'Push mid', sec: 134, kind: 'moment' },
      { time: '9:00', note: 'Clock only', sec: 540 },
      { time: '6:40', note: 'Face-check', sec: 400, kind: 'mistake' },
    ].sort((a, b) => a.sec - b.sec))
  })
  it('game review: a game clock becomes a video second with the recording offset; a video time wins', () => {
    const out = toSharedNotes([{ time: '10:00', note: 'a' }, { time: '1:00', note: 'b', videoTime: 75 }, { time: '0:10', note: 'c' }], { gameOffsetSec: 30 })
    expect(out).toEqual([{ time: '0:10', note: 'c', sec: 0 }, { time: '1:00', note: 'b', sec: 75 }, { time: '10:00', note: 'a', sec: 570 }])
  })
  it('an implausible offset (> 10 min) is ignored, like eventSync', () => {
    expect(toSharedNotes([{ time: '10:00', note: 'a' }], { gameOffsetSec: 2000 })[0].sec).toBe(600)
  })
  it('a note without a readable time has no second; texts and counts are cut at the server limits', () => {
    const many = Array.from({ length: 320 }, (_, i) => ({ time: 'x', note: 'n'.repeat(2100) + i }))
    const out = toSharedNotes(many)
    expect(out).toHaveLength(300)
    expect(out[0].note).toHaveLength(2000)
    expect(out[0]).not.toHaveProperty('sec')
  })
  it('a plain note has no kind key', () => {
    expect(toSharedNotes([{ time: '1:00', note: 'a', auto: true }])[0]).toEqual({ time: '1:00', note: 'a', sec: 60 })
  })
})

describe('localRefOf / metaOfMatchData / shareErrorKey', () => {
  it('local refs', () => {
    expect(localRefOf('cmabc_12-x')).toBe('cmabc_12-x')
    expect(localRefOf('../x')).toBeNull()
    expect(localRefOf('x'.repeat(65))).toBeNull()
  })
  it('meta keeps known display facts only', () => {
    expect(metaOfMatchData({ champion: 'Ahri', opponentChampion: 'Syndra', win: true, kills: 8, deaths: 3, assists: 9, duration: 1724, puuid: 'secret', role: 'MID' }))
      .toEqual({ champion: 'Ahri', opponentChampion: 'Syndra', role: 'MID', win: true, kills: 8, deaths: 3, assists: 9, durationSec: 1724 })
    expect(metaOfMatchData(null)).toBeNull()
    expect(metaOfMatchData({ foo: 1 })).toBeNull()
  })
  it('errors', () => {
    expect(shareErrorKey(new Error("Error invoking remote method 'shared-reviews:send': Error: RATE_LIMITED"))).toBe('shareCoach.errors.rateLimited')
    expect(shareErrorKey(new Error('TASK_NOT_OPEN'))).toBe('shareCoach.errors.taskNotOpen')
    expect(shareErrorKey(new Error('INVALID'))).toBe('shareCoach.errors.invalid')
    expect(shareErrorKey(new Error('FORBIDDEN'))).toBe('shareCoach.errors.forbidden')
    expect(shareErrorKey(new Error('NOT_MIGRATED'))).toBe('shareCoach.errors.unavailable')
    expect(shareErrorKey(new Error('boom'))).toBe('shareCoach.errors.generic')
  })
})

describe('sharedReviewsDb', () => {
  const input = {
    groupId: 'g1', taskId: 't1', source: 'external' as const, localRef: 'r1', title: 'T', youtubeVideoId: 'dQw4w9WgXcQ', videoStart: null,
    notes: [{ time: '1:00', note: 'a', sec: 60 }], analysis: 'x', matchId: null, meta: null,
  }
  it('shareReview calls share_review with every parameter', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { id: 's1', created: true, taskDone: true, notified: 2 }, error: null })
    const out = await shareReview({ rpc } as never, input)
    expect(rpc).toHaveBeenCalledWith('share_review', {
      p_group: 'g1', p_task: 't1', p_source: 'external', p_local_ref: 'r1', p_title: 'T', p_video: 'dQw4w9WgXcQ', p_start: null,
      p_notes: input.notes, p_analysis: 'x', p_match_id: null, p_meta: null,
    })
    expect(out).toEqual({ id: 's1', created: true, taskDone: true, notified: 2 })
  })
  it('maps the server codes', async () => {
    const err = (code: string, message = 'x') => ({ rpc: vi.fn().mockResolvedValue({ data: null, error: { code, message } }) }) as never
    await expect(shareReview(err('54000'), input)).rejects.toThrow('RATE_LIMITED')
    await expect(shareReview(err('P0002', 'task not open'), input)).rejects.toThrow('TASK_NOT_OPEN')
    await expect(shareReview(err('22023'), input)).rejects.toThrow('INVALID')
    await expect(shareReview(err('42501', 'not a player'), input)).rejects.toThrow('FORBIDDEN')
    await expect(shareReview(err('PGRST202', 'Could not find the function'), input)).rejects.toThrow('NOT_MIGRATED')
    await expect(unshareReview(err('P0002', 'not found'), 's1')).rejects.toThrow('NOT_FOUND')
  })
  it('lists map rows, and the table missing (before the migration) gives nothing', async () => {
    const row = { id: 's1', group_id: 'g1', sender_id: 'u1', source: 'game', local_ref: 'g7', title: 'T', youtube_video_id: 'dQw4w9WgXcQ', video_start: 90, notes: null, analysis: null, match_id: 'EUW1_1', meta: null, task_id: null, created_at: 'c', updated_at: 'u' }
    const chain = (result: unknown) => { const c: Record<string, unknown> = {}; for (const m of ['select', 'eq', 'order', 'limit']) c[m] = vi.fn().mockReturnValue(c); c.then = (r: (v: unknown) => void) => r(result); return c }
    const out = await listSharedReviews({ from: vi.fn(() => chain({ data: [row], error: null })) } as never, 'g1')
    expect(out[0]).toMatchObject({ id: 's1', groupId: 'g1', senderId: 'u1', source: 'game', notes: [], analysis: '', videoStart: 90 })
    expect(await listSharedReviews({ from: vi.fn(() => chain({ data: null, error: { code: '42P01', message: 'relation does not exist' } })) } as never, 'g1')).toEqual([])
    const mine = await listMySharedReviews({ from: vi.fn(() => chain({ data: [{ id: 's1', group_id: 'g1', task_id: 't1', updated_at: 'u' }], error: null })) } as never, 'u1', 'game', 'g7')
    expect(mine).toEqual([{ id: 's1', groupId: 'g1', taskId: 't1', updatedAt: 'u' }])
  })
  it('unshareReview calls unshare_review', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: null })
    await unshareReview({ rpc } as never, 's1')
    expect(rpc).toHaveBeenCalledWith('unshare_review', { p_id: 's1' })
  })
})

describe('coach notes (sharedReviewsDb)', () => {
  it('add / update floor the second and call the RPCs', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: 'n1', error: null })
    expect(await addCoachNote({ rpc } as never, 'r1', { sec: 125.8, kind: 'mistake', note: 'Ward' })).toBe('n1')
    expect(rpc).toHaveBeenCalledWith('add_shared_review_note', { p_review: 'r1', p_sec: 125, p_kind: 'mistake', p_note: 'Ward' })
    await updateCoachNote({ rpc } as never, 'n1', { sec: -3, kind: null, note: 'x' })
    expect(rpc).toHaveBeenLastCalledWith('update_shared_review_note', { p_id: 'n1', p_sec: 0, p_kind: null, p_note: 'x' })
    await deleteCoachNote({ rpc } as never, 'n1')
    expect(rpc).toHaveBeenLastCalledWith('delete_shared_review_note', { p_id: 'n1' })
  })
  it('maps the limits and the rights', async () => {
    const err = (code: string) => ({ rpc: vi.fn().mockResolvedValue({ data: null, error: { code, message: 'x' } }) }) as never
    await expect(addCoachNote(err('54000'), 'r1', { sec: 1, kind: null, note: 'a' })).rejects.toThrow('RATE_LIMITED')
    await expect(addCoachNote(err('42501'), 'r1', { sec: 1, kind: null, note: 'a' })).rejects.toThrow('FORBIDDEN')
    await expect(deleteCoachNote(err('P0002'), 'n1')).rejects.toThrow('NOT_FOUND')
  })
  it('lists by review ids (none: no request; before the migration: nothing)', async () => {
    const chain = (result: unknown) => { const c: Record<string, unknown> = {}; for (const m of ['select', 'in', 'order']) c[m] = vi.fn().mockReturnValue(c); c.then = (r: (v: unknown) => void) => r(result); return c }
    const from = vi.fn(() => chain({ data: [{ id: 'n1', review_id: 'r1', author_id: 'c1', sec: 12, kind: null, note: 'a', created_at: 'c', updated_at: 'u' }], error: null }))
    expect(await listCoachNotes({ from } as never, [])).toEqual([])
    expect(from).not.toHaveBeenCalled()
    expect(await listCoachNotes({ from } as never, ['r1', 'r1'])).toEqual([{ id: 'n1', reviewId: 'r1', authorId: 'c1', sec: 12, kind: null, note: 'a', createdAt: 'c', updatedAt: 'u' }])
    expect(await listCoachNotes({ from: vi.fn(() => chain({ data: null, error: { code: '42P01', message: 'relation does not exist' } })) } as never, ['r1'])).toEqual([])
  })
})

describe('isReviewTask (audit v2: only review-type tasks in the picker)', () => {
  it('keeps the tasks a review answers', () => {
    for (const title of ['Review la game 3 de la finale LEC', 'Envoyer ta review du scrim', 'Revoir le teamfight du drake', 'Reviewer la VOD du scrim', 'Analyse ta game Ahri', 'Regarde le replay de Caps'])
      expect(isReviewTask({ kind: null, title })).toBe(true)
    expect(isReviewTask({ kind: 'pov_request', title: 'Upload sur YouTube la POV' })).toBe(true)
  })
  it('leaves the others out', () => {
    for (const title of ['Remplir les dispos', 'Préparer 2 compos anti-engage', 'Installer Ascend sur le PC de Lumi', 'Revoirien', 'Previewer le patch', 'Uploader les VOD du bloc de scrims du weekend', 'POV de la game 2', 'Exporter le replay'])
      expect(isReviewTask({ kind: null, title })).toBe(false)
    expect(isReviewTask({ kind: 'review_request', title: 'Review demandée par Nyra' })).toBe(false)
  })
})
