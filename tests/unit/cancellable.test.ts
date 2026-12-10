import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CancelledError, StallTimeoutError, guardDeps, isCancelled, isStallTimeout, raceCancellable } from '../../src/lib/cancellable'

const never = <T>() => new Promise<T>(() => { /* never settles: a stuck IPC call */ })

describe('raceCancellable (10/12 « chargement infini »)', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('resolves with the answer', async () => {
    await expect(raceCancellable(Promise.resolve(42), { stallMs: 1000 }).promise).resolves.toBe(42)
  })

  it('a stuck call ends with a stall timeout instead of hanging', async () => {
    const p = raceCancellable(never<number>(), { stallMs: 1000 }).promise
    const check = expect(p).rejects.toBeInstanceOf(StallTimeoutError)
    await vi.advanceTimersByTimeAsync(1001)
    await check
  })

  it('progress restarts the stall clock', async () => {
    const race = raceCancellable(never<number>(), { stallMs: 1000 })
    let failed = false
    race.promise.catch(() => { failed = true })
    for (let i = 0; i < 5; i++) { await vi.advanceTimersByTimeAsync(800); race.alive() }
    expect(failed).toBe(false)
    await vi.advanceTimersByTimeAsync(1001)
    expect(failed).toBe(true)
  })

  it('« Annuler » ends the wait at once', async () => {
    const c = new AbortController()
    const p = raceCancellable(never<number>(), { signal: c.signal, stallMs: 60_000 }).promise
    c.abort()
    await expect(p).rejects.toBeInstanceOf(CancelledError)
  })

  it('an already aborted signal rejects right away', async () => {
    const c = new AbortController(); c.abort()
    const err = await raceCancellable(Promise.resolve(1), { signal: c.signal }).promise.catch((e) => e)
    expect(isCancelled(err)).toBe(true)
  })

  it('guardDeps: after a cancel, no new read starts and a running one stops being awaited', async () => {
    const c = new AbortController()
    const read = vi.fn(() => never<string>())
    const deps = guardDeps({ read, label: 'x' }, c.signal)
    expect(deps.label).toBe('x')
    const running = deps.read()
    c.abort()
    await expect(running).rejects.toBeInstanceOf(CancelledError)
    expect(() => deps.read()).toThrow(CancelledError)
    expect(read).toHaveBeenCalledTimes(1)
  })
})

describe('useBackgroundJobsStore.runStats: cancel and timeout never leave a spinner', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

  const setup = async () => {
    const cancelWork = vi.fn(() => Promise.resolve({ ok: true as const, found: true }))
    vi.stubGlobal('window', { api: { cancelWork } })
    vi.resetModules()
    const mod = await import('../../src/store/useBackgroundJobsStore')
    return { store: mod.useBackgroundJobsStore, stallMs: mod.JOB_STALL_MS, cancelWork }
  }

  it('cancel: status leaves « running » at once and the main work is stopped', async () => {
    const { store, cancelWork } = await setup()
    const onDone = vi.fn()
    const done = store.getState().runStats({ key: 'k', label: 'L', workKey: 'collective:t1', run: () => never(), onDone })
    expect(store.getState().statsLive.k.status).toBe('running')
    const job = store.getState().jobs.find((j) => j.scoutId === 'k')!
    store.getState().cancelJob(job.id)
    await done
    expect(store.getState().statsLive.k.status).not.toBe('running')
    expect(cancelWork).toHaveBeenCalledWith('collective:t1')
    expect(onDone).toHaveBeenCalledWith(expect.objectContaining({ cancelled: true }))
    expect(store.getState().jobs).toHaveLength(0)
  })

  it('timeout: a call that never answers ends in error after the stall delay, and can be started again', async () => {
    const { store, stallMs, cancelWork } = await setup()
    const onDone = vi.fn()
    const done = store.getState().runStats({ key: 'k', label: 'L', workKey: 'collective:t1', run: () => never(), onDone })
    await vi.advanceTimersByTimeAsync(stallMs + 1)
    await done
    expect(store.getState().statsLive.k.status).toBe('error')
    expect(isStallTimeout(onDone.mock.calls[0][0].error)).toBe(true)
    expect(cancelWork).toHaveBeenCalledWith('collective:t1')
    // Not deduped onto the dead job: a new « Actualiser » runs.
    const run = vi.fn(() => Promise.resolve({ ok: 1 }))
    await store.getState().runStats({ key: 'k', label: 'L', run })
    expect(run).toHaveBeenCalled()
    expect(store.getState().statsLive.k.status).toBe('done')
  })

  it('progress keeps a long compute alive past the stall delay', async () => {
    const { store, stallMs } = await setup()
    let report: (d: number, t: number) => void = () => {}
    let finish: (v: unknown) => void = () => {}
    const done = store.getState().runStats({ key: 'k', label: 'L', run: (p) => { report = p; return new Promise((r) => { finish = r }) } })
    for (let i = 1; i <= 3; i++) { await vi.advanceTimersByTimeAsync(stallMs - 1000); report(i, 10) }
    finish({ ok: true })
    await done
    expect(store.getState().statsLive.k.status).toBe('done')
  })
})

describe('scout / auto-fill jobs: a stuck Riot call never blocks the job (10/12)', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

  it('runScoutOne: « Annuler » ends a stuck scoutMember call, without a failure toast', async () => {
    vi.stubGlobal('window', { api: { scoutMember: () => never() } })
    vi.resetModules()
    const { useBackgroundJobsStore: store } = await import('../../src/store/useBackgroundJobsStore')
    const onDone = vi.fn()
    const member = { id: 'm1', displayName: 'P1', ign: 'P1', tagLine: 'EUW', region: 'euw1' } as never
    const done = store.getState().runScoutOne({ label: 'L', member, scope: 'recent' as never, onDone })
    await vi.advanceTimersByTimeAsync(0)
    const job = store.getState().jobs[0]
    store.getState().cancelJob(job.id)
    await done
    expect(store.getState().jobs).toHaveLength(0)
    expect(onDone).toHaveBeenCalledWith(expect.objectContaining({ failed: false }))
  })

  it('runScoutOne: a stuck call is given up after the stall delay', async () => {
    vi.stubGlobal('window', { api: { scoutMember: () => never() } })
    vi.resetModules()
    const mod = await import('../../src/store/useBackgroundJobsStore')
    const onDone = vi.fn()
    const member = { id: 'm1', displayName: 'P1', ign: 'P1', tagLine: 'EUW', region: 'euw1' } as never
    const done = mod.useBackgroundJobsStore.getState().runScoutOne({ label: 'L', member, scope: 'recent' as never, onDone })
    await vi.advanceTimersByTimeAsync(mod.JOB_STALL_MS + 1)
    await done
    expect(mod.useBackgroundJobsStore.getState().jobs).toHaveLength(0)
    expect(onDone).toHaveBeenCalledWith(expect.objectContaining({ failed: true, errorMessage: 'TIMEOUT' }))
  })
})
