import { describe, expect, it } from 'vitest'
import { parseClientMessage, parseSeriesOptions } from '../../cloudflare/draft-room/src/protocol'
import { CHAMPS, opts } from '../../cloudflare/draft-room/test/kit'

const set = new Set(CHAMPS)
const parse = (o: unknown) => parseClientMessage(JSON.stringify(o), set)

describe('draft room · 11. protocol', () => {
  it('accepts every message of the closed list', () => {
    const good: unknown[] = [
      { type: 'hello', token: 'abc' },
      { type: 'hello', jwt: 'a.b.c', lastVersion: 4 },
      { type: 'ready' },
      { type: 'ready', acceptPenalties: true },
      { type: 'hover', champion: CHAMPS[0] },
      { type: 'lock' },
      { type: 'undo' },
      { type: 'penaltyAnswer', faitId: 'f1', punir: false },
      { type: 'chooseSide', side: 'red' },
      { type: 'declareWinner', winner: 'B' },
      { type: 'confirmWinner' },
      { type: 'lanes', ordre: CHAMPS.slice(0, 5) },
      { type: 'lanesDone' },
      { type: 'pause' },
      { type: 'resume' },
      { type: 'nextGame' },
      { type: 'closeSeries' },
      { type: 'revokeLink', link: 'spectateur' },
      { type: 'transferRequest', uid: 'member1' },
      { type: 'transferAnswer', accepter: true },
      { type: 'takeOver', jwt: 'a.b.c' },
    ]
    for (const m of good) expect(parse(m), JSON.stringify(m)).toMatchObject({ ok: true })
  })

  it('refuses a message over 2 KB', () => {
    expect(parseClientMessage(JSON.stringify({ type: 'hello', token: 'x'.repeat(2100) }), set)).toEqual({ ok: false, code: 'too_large' })
    // the limit counts bytes, not characters
    expect(parseClientMessage(JSON.stringify({ type: 'hello', token: 'é'.repeat(1100) }), set)).toEqual({ ok: false, code: 'too_large' })
  })

  it('refuses an unknown type, an extra field, and a missing or malformed one', () => {
    expect(parse({ type: 'sudo' })).toEqual({ ok: false, code: 'unknown_type' })
    expect(parse({ type: 'toString' })).toEqual({ ok: false, code: 'unknown_type' })
    expect(parse({ type: 'lock', extra: 1 })).toEqual({ ok: false, code: 'extra_field' })
    expect(parse({ type: 'hover', champion: CHAMPS[0], note: 'x' })).toEqual({ ok: false, code: 'extra_field' })
    expect(parse({ type: 'hover' })).toEqual({ ok: false, code: 'bad_field' })
    expect(parse({ type: 'hover', champion: 'bad key!' })).toEqual({ ok: false, code: 'bad_field' })
    expect(parse({ type: 'hover', champion: 'NotInTheList' })).toEqual({ ok: false, code: 'unknown_champion' })
    expect(parse({ type: 'chooseSide', side: 'green' })).toEqual({ ok: false, code: 'bad_field' })
    expect(parse({ type: 'lanes', ordre: CHAMPS.slice(0, 4) })).toEqual({ ok: false, code: 'bad_field' })
    expect(parse({ type: 'hello' })).toEqual({ ok: false, code: 'bad_field' })
    expect(parse({ type: 'hello', token: 'a', jwt: 'b' })).toEqual({ ok: false, code: 'bad_field' })
    expect(parseClientMessage('not json', set)).toEqual({ ok: false, code: 'bad_json' })
    expect(parseClientMessage('[1]', set)).toEqual({ ok: false, code: 'bad_message' })
    expect(parseClientMessage(new ArrayBuffer(4), set)).toEqual({ ok: false, code: 'bad_message' })
  })
})

describe('draft room · creation options', () => {
  it('accepts valid options and refuses out-of-range ones', () => {
    expect(parseSeriesOptions(opts())).toMatchObject({ ok: true })
    expect(parseSeriesOptions(opts({ timerSec: null }))).toMatchObject({ ok: true })
    expect(parseSeriesOptions(opts({ format: 'libre', games: 7 }))).toMatchObject({ ok: true })
    expect(parseSeriesOptions(opts({ format: 'libre', games: 8 }))).toMatchObject({ ok: false, field: 'games' })
    expect(parseSeriesOptions(opts({ timerSec: 19 }))).toMatchObject({ ok: false, field: 'timerSec' })
    expect(parseSeriesOptions(opts({ timerSec: 61 }))).toMatchObject({ ok: false, field: 'timerSec' })
    expect(parseSeriesOptions(opts({ teamAName: '' }))).toMatchObject({ ok: false, field: 'teamAName' })
    expect(parseSeriesOptions(opts({ teamBName: 'x'.repeat(41) }))).toMatchObject({ ok: false, field: 'teamBName' })
    expect(parseSeriesOptions(opts({ teamBName: '<b>x</b>' }))).toMatchObject({ ok: false, field: 'teamBName' })
    expect(parseSeriesOptions(opts({ champions: CHAMPS.slice(0, 149) }))).toMatchObject({ ok: false, field: 'champions' })
    expect(parseSeriesOptions(opts({ champions: [...CHAMPS.slice(0, 159), CHAMPS[0]] }))).toMatchObject({ ok: false, field: 'champions' })
    expect(parseSeriesOptions({ ...opts(), admin: true })).toMatchObject({ ok: false, code: 'extra_field' })
  })
})
