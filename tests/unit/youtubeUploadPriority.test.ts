/**
 * 03/12 · a 13 s clip took over 3 minutes to reach YouTube (Chief): a clip goes before a whole game's recording in the
 * queue, slips in between two pieces of a recording already uploading, a manual share goes before the automatic
 * queue, and the screens show what an upload waits behind and its speed.
 */
import { describe, it, expect } from 'vitest'
import { byPriority, clipToSlipIn, enqueue, nextDue, queueView, type AutoUploadItem } from '../../electron/main/youtubeQueueCore'
import { createManualFirstGate } from '../../electron/main/youtubeUploadGate'
import { formatMbPerSec, parseQueue } from '../../src/lib/youtubeQueue'

const T0 = Date.UTC(2026, 11, 3, 18, 0, 0)

describe('queue priority', () => {
  it('a clip queued after two games goes first; then the oldest first', () => {
    let q = enqueue([], 'recording', 'g1', T0)
    q = enqueue(q, 'recording', 'g2', T0 + 1)
    q = enqueue(q, 'clip', 'c1', T0 + 2)
    q = enqueue(q, 'clip', 'c2', T0 + 3)
    expect(nextDue(q, T0 + 10)?.id).toBe('c1')
    expect([...q].sort(byPriority).map((i) => i.id)).toEqual(['c1', 'c2', 'g1', 'g2'])
  })

  it('a clip not due yet (retry later) does not block the games', () => {
    const q: AutoUploadItem[] = enqueue(enqueue([], 'recording', 'g1', T0), 'clip', 'c1', T0 + 1)
      .map((i) => (i.id === 'c1' ? { ...i, nextAt: T0 + 60_000 } : i))
    expect(nextDue(q, T0 + 10)?.id).toBe('g1')
  })

  it('a clip slips in only while a recording is uploading', () => {
    let q = enqueue(enqueue([], 'recording', 'g1', T0), 'clip', 'c1', T0 + 1)
    expect(clipToSlipIn(q, T0 + 10)).toBeNull()
    q = q.map((i) => (i.id === 'g1' ? { ...i, state: 'uploading' as const } : i))
    expect(clipToSlipIn(q, T0 + 10)?.id).toBe('c1')
    // A clip already uploading is not slipped in twice.
    q = q.map((i) => (i.id === 'c1' ? { ...i, state: 'uploading' as const } : i))
    expect(clipToSlipIn(q, T0 + 10)).toBeNull()
  })
})

describe('what the screens show', () => {
  it('queued items say what they wait behind; the uploading one shows its speed', () => {
    let q = enqueue(enqueue([], 'recording', 'g1', T0, 'Ahri vs Zed'), 'recording', 'g2', T0 + 1)
    q = q.map((i) => (i.id === 'g1' ? { ...i, state: 'uploading' as const } : i))
    const v = queueView(q, [], () => 45, () => 2_202_009)
    expect(v.find((i) => i.targetId === 'g1')).toMatchObject({ status: 'uploading', percent: 45, bytesPerSec: 2_202_009, behind: null })
    expect(v.find((i) => i.targetId === 'g2')).toMatchObject({ status: 'queued', behind: { kind: 'recording', title: 'Ahri vs Zed' } })
  })

  it('a clip slipped in front of a recording is the one moving', () => {
    let q = enqueue(enqueue([], 'recording', 'g1', T0, 'Game'), 'clip', 'c1', T0 + 1, 'Pentakill')
    q = enqueue(q, 'clip', 'c2', T0 + 2)
    q = q.map((i) => (i.id === 'g1' || i.id === 'c1' ? { ...i, state: 'uploading' as const } : i))
    const v = queueView(q, [], () => 10)
    expect(v.map((i) => i.targetId)).toEqual(['c1', 'c2', 'g1'])
    expect(v.find((i) => i.targetId === 'c2')?.behind).toEqual({ kind: 'clip', title: 'Pentakill' })
  })

  it('the renderer reads the speed and what it waits behind; the speed reads « 2,1 » in French', () => {
    const [up, waiting] = parseQueue([
      { id: 'recording:g1', kind: 'recording', targetId: 'g1', status: 'uploading', percent: 45, bytesPerSec: 2_202_009 },
      { id: 'clip:c1', kind: 'clip', targetId: 'c1', status: 'queued', behind: { kind: 'recording', title: 'Game' } },
    ])
    expect(up.bytesPerSec).toBe(2_202_009)
    expect(waiting.behind).toEqual({ kind: 'recording', title: 'Game' })
    expect(parseQueue([{ id: 'clip:x', kind: 'clip', targetId: 'x', status: 'queued', behind: { kind: 'video' }, bytesPerSec: -1 }])[0])
      .toMatchObject({ behind: null, bytesPerSec: null })
    expect(formatMbPerSec(2_202_009, 'fr')).toBe('2,1')
    expect(formatMbPerSec(2_202_009, 'en')).toBe('2.1')
    expect(formatMbPerSec(null, 'fr')).toBeNull()
  })
})

describe('a manual share goes before the automatic queue', () => {
  it('the automatic upload waits between two pieces while a manual one runs', async () => {
    let t = 0
    const gate = createManualFirstGate(() => t)
    expect(await gate.idle()).toBe(0)
    let finish!: () => void
    const manual = gate.run(() => new Promise<void>((r) => { finish = r }))
    expect(gate.active()).toBe(1)
    let resumed = false
    const auto = gate.idle().then((ms) => { resumed = true; return ms })
    await Promise.resolve()
    expect(resumed).toBe(false)
    t = 4_000
    finish()
    await manual
    expect(await auto).toBe(4_000)
    expect(gate.active()).toBe(0)
  })

  it('a stopped automatic upload does not keep waiting', async () => {
    const gate = createManualFirstGate()
    let finish!: () => void
    const manual = gate.run(() => new Promise<void>((r) => { finish = r }))
    const abort = new AbortController()
    const waiting = gate.idle(abort.signal)
    abort.abort()
    await expect(waiting).resolves.toBeGreaterThanOrEqual(0)
    finish()
    await manual
  })

  it('a failed manual upload still lets the queue go on', async () => {
    const gate = createManualFirstGate()
    await expect(gate.run(() => Promise.reject(new Error('QUOTA_EXCEEDED')))).rejects.toThrow('QUOTA_EXCEEDED')
    expect(gate.active()).toBe(0)
    expect(await gate.idle()).toBe(0)
  })
})
