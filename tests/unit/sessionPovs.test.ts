/**
 * 03/12 · POV of the team session games (piste 1) and « Revoir » on a teammate's POV (A): the link parsing, the moment
 * to open, the player addresses, the publication, and the upload queue's session items.
 */
import { describe, it, expect, vi } from 'vitest'
import {
  deleteMyPov, getPovConsent, listSessionPovs, myPovGroups, povEmbedUrl, povStartSec, povWatchUrl, publishPov, setPovConsent, youtubeIdOf,
} from '../../src/lib/sessionPovsCore'
import { dropSessionMark, eligibleItems, enqueue, parseQueue, sessionUploadAudio } from '../../electron/main/youtubeQueueCore'

function chain(result: unknown) {
  const c: Record<string, unknown> = {}
  for (const k of ['select', 'eq', 'in', 'order']) c[k] = vi.fn().mockReturnValue(c)
  c.maybeSingle = vi.fn().mockResolvedValue(result)
  c.then = (resolve: (v: unknown) => void) => resolve(result)
  return c
}

describe('links and moments', () => {
  it('youtubeIdOf reads watch, youtu.be, embed, shorts and nocookie links, nothing else', () => {
    for (const url of ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'https://youtu.be/dQw4w9WgXcQ', 'https://www.youtube.com/watch?feature=x&v=dQw4w9WgXcQ',
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?start=3', 'https://youtube.com/shorts/dQw4w9WgXcQ']) expect(youtubeIdOf(url), url).toBe('dQw4w9WgXcQ')
    for (const bad of ['https://evil.com/watch?v=dQw4w9WgXcQ', 'https://www.youtube.com/watch?v=short', 'javascript:alert(1)', null]) expect(youtubeIdOf(bad), String(bad)).toBeNull()
  })

  it('povStartSec: game time minus the recording offset (eventSync), never negative, rounded', () => {
    expect(povStartSec(600, 12.4)).toBe(588)
    expect(povStartSec(600, -45)).toBe(645) // recording started in the loading screen
    expect(povStartSec(600, null)).toBe(600)
    expect(povStartSec(5, 30)).toBe(0)
  })

  it('the in-app player is youtube-nocookie at that moment; the fallback opens youtube.com; a bad id throws', () => {
    expect(povEmbedUrl('dQw4w9WgXcQ', 588.4)).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?start=588&autoplay=1&rel=0')
    expect(povWatchUrl('dQw4w9WgXcQ', 588)).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=588s')
    expect(() => povEmbedUrl('"><script>', 1)).toThrow('INVALID')
    expect(() => povWatchUrl('abc', 1)).toThrow('INVALID')
  })
})

describe('consent and publication', () => {
  it('no sharing row: off, with sound (DECISIONS 03/12)', async () => {
    const sb = { from: vi.fn(() => chain({ data: null, error: null })) } as never
    expect(await getPovConsent(sb, 'g', 'me')).toEqual({ enabled: false, audio: true })
  })

  it('setPovConsent upserts my row with only the fields given', async () => {
    const upsert = vi.fn().mockResolvedValue({ error: null })
    const sb = { from: vi.fn(() => ({ upsert })) } as never
    await setPovConsent(sb, 'g', 'me', { enabled: true })
    expect(upsert).toHaveBeenCalledWith({ group_id: 'g', user_id: 'me', share_session_povs: true }, { onConflict: 'group_id,user_id' })
    await setPovConsent(sb, 'g', 'me', {})
    expect(upsert).toHaveBeenCalledTimes(1)
  })

  it('publishPov: my row, the 11-character id only, an implausible offset dropped', async () => {
    const upsert = vi.fn().mockResolvedValue({ error: null })
    const sb = { from: vi.fn(() => ({ upsert })) } as never
    await publishPov(sb, 'me', { sessionGameId: 'sg', youtubeVideoId: 'dQw4w9WgXcQ', videoOffsetSec: 12.345, withAudio: true })
    expect(upsert).toHaveBeenLastCalledWith({ session_game_id: 'sg', user_id: 'me', youtube_video_id: 'dQw4w9WgXcQ', video_offset_sec: 12.35, with_audio: true }, { onConflict: 'session_game_id,user_id' })
    await publishPov(sb, 'me', { sessionGameId: 'sg', youtubeVideoId: 'dQw4w9WgXcQ', videoOffsetSec: 2400, withAudio: false })
    expect(upsert.mock.calls[1][0]).toMatchObject({ video_offset_sec: null })
    await expect(publishPov(sb, 'me', { sessionGameId: 'sg', youtubeVideoId: 'https://x', videoOffsetSec: 0, withAudio: true })).rejects.toThrow('INVALID')
  })

  it('myPovGroups and listSessionPovs map the rows (a malformed id is left out)', async () => {
    const groups = { from: vi.fn(() => chain({ data: [{ group_id: 'g1', share_session_povs: true, session_pov_audio: false }], error: null })) } as never
    expect([...(await myPovGroups(groups, 'me'))]).toEqual([['g1', { enabled: true, audio: false }]])
    const sb = {
      from: vi.fn((t: string) => (t === 'team_session_games'
        ? chain({ data: [{ id: 'sg1' }], error: null })
        : chain({ data: [
          { session_game_id: 'sg1', user_id: 'u1', youtube_video_id: 'dQw4w9WgXcQ', video_offset_sec: '-12.50', with_audio: true, updated_at: 't' },
          { session_game_id: 'sg1', user_id: 'u2', youtube_video_id: 'bad', video_offset_sec: null, with_audio: false, updated_at: 't' },
        ], error: null }))),
    } as never
    expect(await listSessionPovs(sb, 's1')).toEqual([{ sessionGameId: 'sg1', userId: 'u1', youtubeVideoId: 'dQw4w9WgXcQ', videoOffsetSec: -12.5, withAudio: true, updatedAt: 't' }])
  })

  it('deleteMyPov targets my own row', async () => {
    const del = chain({ error: null })
    const sb = { from: vi.fn(() => ({ delete: () => del })) } as never
    await deleteMyPov(sb, 'me', 'sg1')
    expect(del.eq).toHaveBeenCalledWith('user_id', 'me')
  })
})

describe('upload queue: session POV items', () => {
  it('a session POV goes up even with the automatic upload off; the others wait for it', () => {
    let q = enqueue([], 'recording', 'r1', 1)
    q = enqueue(q, 'recording', 'r2', 2, null, { audio: 'all' })
    expect(eligibleItems(q, false).map((i) => i.id)).toEqual(['r2'])
    expect(eligibleItems(q, true).map((i) => i.id)).toEqual(['r1', 'r2'])
  })

  it('an item already queued becomes a session POV; the stricter sound wins', () => {
    let q = enqueue([], 'recording', 'r1', 1, null, { audio: 'all' })
    q = enqueue(q, 'recording', 'r1', 2, null, { audio: 'none' })
    expect(q).toHaveLength(1)
    expect(q[0].session).toEqual({ audio: 'none' })
    q = enqueue(q, 'recording', 'r1', 3)
    expect(q[0].session).toEqual({ audio: 'none' })
  })

  it('PV5: an item the automatic upload queued too keeps its own "no sound" when it becomes a session POV', () => {
    let q = enqueue([], 'recording', 'r1', 1) // automatic upload
    q = enqueue(q, 'recording', 'r1', 2, null, { audio: 'all' }) // then a session POV
    expect(q[0]).toMatchObject({ auto: true, session: { audio: 'all' } })
    expect(sessionUploadAudio(q[0], 'all', { enabled: true, audio: 'none' })).toBe('none')
    expect(sessionUploadAudio(q[0], 'all', { enabled: false, audio: 'none' })).toBe('all')
    expect(sessionUploadAudio(q[0], 'none', { enabled: true, audio: 'all' })).toBe('none')
    // A session POV only: the automatic setting does not apply; queued by the automatic upload afterwards, it does.
    let s2 = enqueue([], 'recording', 'r2', 1, null, { audio: 'all' })
    expect(sessionUploadAudio(s2[0], 'all', { enabled: true, audio: 'none' })).toBe('all')
    s2 = enqueue(s2, 'recording', 'r2', 2)
    expect(s2[0].auto).toBe(true)
  })

  it('PV4: consent gone while it waited, a session-only item leaves the queue, an automatic one stays as automatic', () => {
    let q = enqueue([], 'recording', 'r1', 1, null, { audio: 'all' })
    q = enqueue(q, 'recording', 'r2', 2)
    q = enqueue(q, 'recording', 'r2', 3, null, { audio: 'none' })
    expect(dropSessionMark(q, 'recording', 'r1').map((i) => i.id)).toEqual(['r2'])
    const after = dropSessionMark(q, 'recording', 'r2')
    expect(after.find((i) => i.id === 'r2')).toMatchObject({ auto: true })
    expect(after.find((i) => i.id === 'r2')?.session).toBeUndefined()
  })

  it('parseQueue keeps the session mark across a restart, and only its two sound values', () => {
    const q = parseQueue([
      { kind: 'recording', id: 'r1', session: { audio: 'none' } },
      { kind: 'recording', id: 'r2', session: { audio: 'loud' } },
      { kind: 'recording', id: 'r3' },
    ])
    expect(q.map((i) => i.session)).toEqual([{ audio: 'none' }, { audio: 'all' }, undefined])
    // Items stored before 03/12 (no mark) came from the automatic upload.
    expect(q.map((i) => !!i.auto)).toEqual([false, false, true])
    expect(parseQueue([{ kind: 'recording', id: 'r4', session: { audio: 'all' }, auto: true }])[0].auto).toBe(true)
  })
})
