/**
 * 10/12 (demo): « key 'assistant.intro.weekly (fr)' returned an object instead of string » on the Session page. Every
 * key the assistant hands to t() must resolve to a string in fr and en: the literal keys of its screens, of its builder
 * and of the harness mocks, and every key its builder makes from a template (intro and rule variants, titles, metrics…).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import fr from '../../src/i18n/locales/fr.json'
import en from '../../src/i18n/locales/en.json'
import { RULES } from '../../electron/main/assistant/rules'
import { pickVariant } from '../../electron/main/assistant/report'
import { assistantIntroKey } from '../../src/components/Assistant/types'

const root = join(__dirname, '../..')
const locales = { fr, en } as Record<string, unknown>

function lookup(locale: unknown, key: string): unknown {
  return key.split('.').reduce<unknown>((node, part) => (node && typeof node === 'object' ? (node as Record<string, unknown>)[part] : undefined), locale)
}
/** What t(key) returns: the string, or its plural forms (key_one / key_other) when called with a count. */
function resolves(locale: unknown, key: string): boolean {
  const v = lookup(locale, key)
  if (typeof v === 'string') return true
  if (v !== undefined) return false
  const parent = key.split('.').slice(0, -1).join('.'), leaf = key.split('.').pop()!
  return typeof lookup(locale, `${parent}.${leaf}_other`) === 'string'
}
function expectString(key: string) {
  for (const [lang, locale] of Object.entries(locales)) expect(resolves(locale, key), `${key} (${lang})`).toBe(true)
}

const files = [
  ...readdirSync(join(root, 'src/components/Assistant')).map((f) => `src/components/Assistant/${f}`),
  ...readdirSync(join(root, 'electron/main/assistant')).filter((f) => f.endsWith('.ts')).map((f) => `electron/main/assistant/${f}`),
  'src/pages/DetailedStats/StatsSections.tsx', 'src/pages/Dashboard/DashboardPage.tsx', 'src/pages/Plan/MyPlanPage.tsx',
  '.harness/mockApi.ts', '.harness/mockPages.ts',
]
/** Whole literal keys (no template part): 'assistant.x.y', "assistant.x.y" or `assistant.x.y`. */
const literalKeys = [...new Set(files.flatMap((f) =>
  [...readFileSync(join(root, f), 'utf8').matchAll(/['"`](assistant\.[A-Za-z0-9_.]+)['"`]/g)].map((m) => m[1])))]

describe('assistant i18n keys resolve to a string (fr and en)', () => {
  it('finds the keys to check', () => {
    expect(literalKeys.length).toBeGreaterThan(20)
  })
  it('every literal key of the screens, the builder and the mocks (the intro as the screens read it)', () => {
    // 'assistant.intro.notEnough' is a template base in report.ts (a variant is appended): read like the screens do.
    for (const key of literalKeys) expectString(key.startsWith('assistant.intro.') ? assistantIntroKey(key) : key)
  })
  it('the mocks give the intro with its variant, like the builder', () => {
    for (const f of ['.harness/mockApi.ts', '.harness/mockPages.ts']) {
      const keys = [...readFileSync(join(root, f), 'utf8').matchAll(/key: '(assistant\.intro\.[^']+)'/g)].map((m) => m[1])
      for (const key of keys) expect(key, f).toMatch(/\.v\d+$/)
    }
  })
  it('a key without its variant reads the first one instead of an object', () => {
    expect(assistantIntroKey('assistant.intro.weekly')).toBe('assistant.intro.weekly.v1')
    expect(assistantIntroKey('assistant.intro.weekly.v2')).toBe('assistant.intro.weekly.v2')
    expectString(assistantIntroKey('assistant.intro.weekly'))
  })
  it('intro: every moment and « notEnough » have the 3 variants the builder picks from', () => {
    for (const moment of ['post_game', 'session', 'weekly', 'notEnough']) for (let v = 1; v <= 3; v++) expectString(`assistant.intro.${moment}.v${v}`)
    for (let i = 0; i < 200; i++) expect(pickVariant(`intro:weekly:${i}`, 3)).toBeGreaterThanOrEqual(1)
    for (let i = 0; i < 200; i++) expect(pickVariant(`intro:weekly:${i}`, 3)).toBeLessThanOrEqual(3)
  })
  it('rules: every variant of every rule, and its « why »', () => {
    for (const rule of RULES) {
      for (let v = 1; v <= rule.variants; v++) expectString(`assistant.rules.${rule.id}.v${v}`)
      expectString(`assistant.why.${rule.why.key}`)
    }
  })
  it('template families: titles, empty states, metrics, drills, every leaf a string', () => {
    for (const family of ['title', 'empty', 'metrics', 'drills', 'why', 'actions', 'drivers', 'bestWorst', 'weekly', 'feedback']) {
      for (const [lang, locale] of Object.entries(locales)) {
        const node = lookup(locale, `assistant.${family}`) as Record<string, unknown>
        expect(node && typeof node, `assistant.${family} (${lang})`).toBe('object')
        for (const [k, v] of Object.entries(node)) expect(typeof v, `assistant.${family}.${k} (${lang})`).toBe('string')
      }
    }
  })
})
