import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import fixture from './fixtures/objective-rules-real-game.json'
import { detectMistakes } from '../../electron/main/mistakeDetector'
import { BUILT_IN_MISTAKE_TAGS } from '../../src/lib/mistakeTagCatalog'

/**
 * Cyber TL1 (11/12): a teammate's copy in the Team Lab carries only the detectors' slugs, and the label and category
 * stored come from the server's table (private.team_lab_detector_tags in 20261211120000_team_lab_peer_detection.sql).
 * This keeps that table in step with the app: same slugs as the detectors, same label and category as the catalogue.
 */
const sql = readFileSync(new URL('../../supabase/migrations/20261211120000_team_lab_peer_detection.sql', import.meta.url), 'utf8')
const block = sql.slice(sql.indexOf('insert into private.team_lab_detector_tags'), sql.indexOf('on conflict (slug) do update set label'))
const table = [...block.matchAll(/\('([a-z0-9-]+)', '((?:[^']|'')+)', '([a-z]+)'\)/g)].map((m) => ({ slug: m[1], label: m[2].replace(/''/g, "'"), category: m[3] }))

// The detectors' slugs (electron/main/mistakeDetector.ts MistakeCandidate + mistakeRules.ts AdvancedTag).
const DETECTOR_SLUGS = ['unused-gold', 'dove-tower', 'late-back', 'overstay', 'death-before-objective', 'no-ward-pre-obj', 'forgot-trinket',
  'solo-baron-died', 'caught-out', 'bad-trade', 'bad-positioning', 'bad-lane-opening', 'cs-deficit', 'xp-deficit', 'behind-on-levels-death',
  'dead-during-objective']

describe('the Team Lab\'s detector tags (server) match the app', () => {
  it('the server\'s table has exactly the detectors\' slugs', () => {
    expect(table.map((r) => r.slug).sort()).toEqual([...DETECTOR_SLUGS].sort())
  })
  it('each label and category is the catalogue\'s', () => {
    for (const r of table) {
      const c = BUILT_IN_MISTAKE_TAGS.find((x) => x.slug === r.slug)
      expect(c, r.slug).toBeTruthy()
      expect({ label: r.label, category: r.category }).toEqual({ label: c!.label, category: c!.category })
    }
  })
  it('every slug the detectors produce on a real game is in the table', () => {
    const match = JSON.parse(JSON.stringify(fixture.match)) as any
    for (const p of match.info.participants) p.puuid = `p${p.participantId}`.padEnd(30, 'x')
    const slugs = new Set<string>()
    for (const p of match.info.participants) for (const c of detectMistakes(fixture.timeline as any, match, { puuids: [p.puuid], teamContext: true })) slugs.add(c.tagSlug)
    expect(slugs.size).toBeGreaterThan(0)
    for (const s of slugs) expect(table.map((r) => r.slug), s).toContain(s)
  })
})
