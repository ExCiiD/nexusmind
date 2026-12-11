import { describe, expect, it } from 'vitest'
import fixture from './fixtures/objective-rules-real-game.json'
import { detectMistakes } from '../../electron/main/mistakeDetector'
import { peerOccurrences, type PeerTag } from '../../electron/main/teamLabPeer'
import { labCoverage, parseTeamLabRoster, peerTargets, teamLabPayload, sideOfMatch, type TeamLabPlayer } from '../../src/lib/teamMistakeLabCore'

/**
 * 11/12 « Labo d'équipe : tout le roster » (DECISIONS 10/12, migration 20261211120000): a teammate's app detects the
 * other roster players' mistakes from the same match and timeline. On a real ranked game (tests/unit/fixtures), each
 * participant gets a made-up puuid.
 */
const PU = (n: number) => `p${String(n).padStart(2, '0')}`.repeat(10)
const match = JSON.parse(JSON.stringify(fixture.match)) as any
// The trimmed fixture has no puuid nor champion name.
for (const p of match.info.participants) { p.puuid = PU(p.participantId); p.championName ??= `Champ${p.participantId}` }
match.metadata = { matchId: 'EUW1_7000000001' }
match.info.gameStartTimestamp = Date.now() - 86_400_000
const timeline = fixture.timeline as any
const tag = (slug: string): PeerTag => ({ id: `t-${slug}`, slug, label: slug, category: 'macro', color: null })

describe('peerOccurrences (a teammate\'s app)', () => {
  it('finds for a teammate exactly what that player\'s own app detects', () => {
    let total = 0
    for (const pid of [1, 2, 3, 4, 5]) {
      const own = detectMistakes(timeline, match, { puuids: [PU(pid)], teamContext: true })
      const peer = peerOccurrences(match, timeline, [PU(pid)], true, tag)
      expect(peer.map((o) => `${o.tag.slug}@${o.gameTimeSec}`)).toEqual(own.map((c) => `${c.tagSlug}@${Math.floor(c.gameTimeSec)}`))
      total += peer.length
    }
    expect(total).toBeGreaterThan(0)
  })

  it('sends auto-detected lines only, without video, with a tier from the same timeline', () => {
    const all = [1, 2, 3, 4, 5].flatMap((pid) => peerOccurrences(match, timeline, [PU(pid)], true, tag))
    expect(all.every((o) => o.autoDetected === true && o.recordingId === null)).toBe(true)
    expect(all.some((o) => o.tier != null)).toBe(true)
  })

  it('a tag this PC does not know is left out; a player not in the match gives nothing', () => {
    expect(peerOccurrences(match, timeline, [PU(1)], true, () => undefined)).toEqual([])
    expect(peerOccurrences(match, timeline, ['zz'.repeat(15)], true, tag)).toEqual([])
  })

  it('the payload of a teammate\'s game carries their puuid and side, with no video', () => {
    const roster: TeamLabPlayer[] = [1, 2, 3, 4, 5].map((n) => ({ key: `u${n}`, userId: `u${n}`, name: `P${n}`, puuids: [PU(n)], detect: true }))
    const side = sideOfMatch(match, [PU(3)])!
    const p = teamLabPayload('EUW1_7000000001', side, roster, peerOccurrences(match, timeline, [PU(3)], true, tag), false)
    expect(p?.game.puuid).toBe(PU(3))
    expect(p?.game.hasVideo).toBe(false)
    expect(p?.mistakes.every((m) => m.autoDetected && !m.hasVideo)).toBe(true)
  })
})

describe('peerTargets', () => {
  const allies = [1, 2, 3, 4, 5].map(PU)
  const roster: TeamLabPlayer[] = [
    { key: 'me', userId: 'me', name: 'Me', puuids: [PU(1)], detect: true },
    { key: 'a', userId: 'a', name: 'A', puuids: [PU(2)], detect: true },
    { key: 'b', userId: 'b', name: 'B', puuids: [PU(3)], detect: false },
    { key: 'guest:g', userId: null, name: 'G', puuids: [PU(4)], detect: false },
    { key: 'c', userId: 'c', name: 'C', puuids: [PU(9)], detect: true },
    { key: 'd', userId: 'd', name: 'D', puuids: [PU(5)] },
  ]
  it('the other roster players on my side who allow it; never me, a guest, a refusal, an old server', () => {
    expect(peerTargets(allies, roster, 'me').map((p) => p.key)).toEqual(['a'])
  })
})

describe('roster parse and coverage', () => {
  it('detect is kept when the server sends it, absent otherwise', () => {
    const r = parseTeamLabRoster({ min: 5, me: 'a', players: [{ key: 'a', userId: 'a', name: 'A', puuids: [], detect: false }, { key: 'b', userId: 'b', name: 'B', puuids: [] }] })!
    expect(r.players[0].detect).toBe(false)
    expect('detect' in r.players[1]).toBe(false)
  })
  it('a refusal is told apart from « no game »; an old server never says refused', () => {
    const c = labCoverage([
      { key: 'a', userId: 'a', name: 'A', detect: false },
      { key: 'b', userId: 'b', name: 'B', detect: true },
      { key: 'c', userId: 'c', name: 'C' },
    ], [])
    expect(c.absent.map((x) => x.why)).toEqual(['refused', 'noGames', 'noGames'])
  })
  it('a player covered by a teammate\'s detection counts as covered', () => {
    expect(labCoverage([{ key: 'b', userId: 'b', name: 'B', detect: true }], [{ userId: 'b', matchId: 'm' }]).covered).toEqual(['B'])
  })
})
