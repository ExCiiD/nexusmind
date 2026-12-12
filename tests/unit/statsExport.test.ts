import { describe, expect, it } from 'vitest'
import { datasetCsv, datasetJson, datasetTsv, exportBaseName, sheetValue } from '../../src/lib/statsExport/data'
import { assertSafeColumns, isExportScreen, publicCard, withKpis } from '../../src/lib/statsExport/rules'
import { cardSvg, chartSvg, fit, safeFont, safeImage, CARD_SIZE } from '../../src/lib/statsExport/card'
import { reportHtml, printCell } from '../../src/lib/statsExport/pdf'
import { suggestCaption } from '../../src/lib/statsExport/caption'
import { delta } from '../../src/lib/statsExport/fmt'
import { buildCollectiveSource } from '../../src/lib/statsExport/sources/collective'
import { buildPersonalSource } from '../../src/lib/statsExport/sources/personal'
import type { CardSpec, ExportSource } from '../../src/lib/statsExport/types'
import type { ViewStats } from '../../src/lib/collectiveStatsView'
import type { InsightGame } from '../../src/lib/statsInsights'

const tr = (k: string, o?: Record<string, unknown>) => (o && 'count' in o ? `${k}:${o.count}` : k)

const src: ExportSource = {
  screen: 'collective', title: 'Stats collectives', subject: { kind: 'team', name: 'Ascend Esport', tag: 'AE' }, period: '30 j',
  filters: [{ label: 'Sources', value: 'toutes' }], kpis: [{ label: 'Winrate', value: '54 %' }],
  datasets: [{
    id: 'players', label: 'Joueurs', grain: 'Une ligne par joueur',
    columns: [{ key: 'player', label: 'Joueur', kind: 'text' }, { key: 'kda', label: 'KDA', kind: 'num2' }, { key: 'winRate', label: 'WR %', kind: 'pct' }],
    rows: [{ player: '=HYPERLINK("x")', kda: 3.2444, winRate: 59 }, { player: 'Vexa; "J"', kda: null, winRate: 51.25 }],
  }],
  charts: [{ id: 'wr', title: 'Winrate par semaine', min: 0, max: 100, points: [{ label: '2 nov.', value: 47, text: '47 %' }, { label: '9 nov.', value: 61, text: '61 %' }] }],
  cards: [],
}

describe('statsExport data', () => {
  it('writes a French CSV: BOM, CRLF, ; separator, decimal comma, filters as comments, formula injection blocked', () => {
    const csv = datasetCsv(src, src.datasets[0], 'fr')
    expect(csv.startsWith('﻿')).toBe(true)
    expect(csv).toContain('\r\n')
    expect(csv).toContain('"# Sources : toutes"')
    expect(csv).toContain('"# Ascend Esport · Stats collectives"')
    expect(csv).toContain('"Joueur";"KDA";"WR %"')
    expect(csv).toContain(`"'=HYPERLINK(""x"")";"3,24";"59"`)
    expect(csv).toContain('"Vexa; ""J""";"";"51,3"')
    expect(csv).toContain('Riot Games')
  })
  it('writes an English CSV with , and a decimal point, and keeps only the chosen columns in order', () => {
    const csv = datasetCsv(src, src.datasets[0], 'en', ['winRate', 'player'], false)
    expect(csv.split('\r\n')[0]).toBe('﻿"Joueur","WR %"')
    expect(csv).toContain('"51.3"')
    expect(csv).not.toContain('KDA')
  })
  it('JSON keeps numbers as numbers and the filters in meta', () => {
    const j = JSON.parse(datasetJson(src, src.datasets[0]))
    expect(j.rows[0].kda).toBeCloseTo(3.2444)
    expect(j.rows[1].kda).toBeNull()
    expect(j.meta.filters[0].value).toBe('toutes')
    expect(j.meta.columns.map((c: { key: string }) => c.key)).toEqual(['player', 'kda', 'winRate'])
  })
  it('TSV flattens tabs and line breaks', () => {
    const d = { ...src.datasets[0], rows: [{ player: 'a\tb\nc', kda: 1, winRate: 2 }] }
    expect(datasetTsv(d, 'fr').split('\n')[1]).toBe('a b c\t1\t2')
  })
  it('sheet values and printed cells', () => {
    expect(sheetValue('int', 12.6, 'fr')).toBe('13')
    expect(sheetValue('bool', true, 'fr')).toBe('1')
    expect(printCell('duration', 1781, 'fr')).toBe('29:41')
    expect(printCell('pct', 54, 'fr')).toBe('54 %')
    expect(printCell('text', null, 'en')).toBe('—')
  })
  it('file names keep letters, digits, spaces and dashes only', () => {
    expect(exportBaseName({ ...src, subject: { kind: 'team', name: 'A/E <x>' } }, 'Joueurs')).toBe('Ascend - AE x - Stats collectives - Joueurs')
  })
  it('signed deltas', () => {
    expect(delta(6.4, 5.9, 1, 'fr')).toEqual({ text: '+0,5', up: true })
    expect(delta(44, 58, 0, 'en', ' pts')).toEqual({ text: '−14 pts', up: false })
    expect(delta(1, null, 1, 'fr')).toBeNull()
  })
})

describe('statsExport rules', () => {
  it('no draft-preparation screen can export (rule 2)', () => {
    expect(isExportScreen('collective')).toBe(true)
    for (const s of ['draftPrep', 'draftAnswers', 'draftComps', 'opponentDossier']) expect(isExportScreen(s)).toBe(false)
  })
  it('refuses raw Riot data or prep columns (rule 4)', () => {
    expect(() => assertSafeColumns(['player', 'kda'])).not.toThrow()
    expect(() => assertSafeColumns(['puuid'])).toThrow()
    expect(() => assertSafeColumns(['timeline'])).toThrow()
    expect(() => assertSafeColumns(['draftPrep'])).toThrow()
  })
  it('hides opponents in a public card unless ticked (rule 3)', () => {
    const card: CardSpec = { id: 'x', label: 'x', kicker: 'k', title: 't', table: { columns: ['a', 'b'], rows: [{ name: 'Faker#KR1', sub: 'Mid', cells: ['1'], opponent: true }, { name: 'Kaito', cells: ['2'] }] } }
    expect(publicCard(card, false, 'Adversaire').table!.rows.map((r) => r.name)).toEqual(['Adversaire', 'Kaito'])
    expect(publicCard(card, true, 'Adversaire').table!.rows[0].name).toBe('Faker#KR1')
  })
  it('keeps the KPIs the person picked', () => {
    const card: CardSpec = { id: 'x', label: 'x', kicker: 'k', title: 't', kpis: [{ label: 'a', value: '1' }, { label: 'b', value: '2' }, { label: 'c', value: '3' }] }
    expect(withKpis(card, [0, 2]).kpis!.map((k) => k.label)).toEqual(['a', 'c'])
    expect(withKpis(card, null).kpis!.length).toBe(3)
  })
})

describe('statsExport card and report', () => {
  const card: CardSpec = {
    id: 'team', label: 'Équipe', kicker: 'Stats <d’équipe>', title: 'ASCEND & CO', tag: 'AE',
    hero: { value: '54%', label: 'Winrate', sub: 'sur 63 parties', delta: { text: '+4 pts', up: true } },
    kpis: [{ label: 'KDA', value: '3,7' }, { label: 'Gold / min', value: '1 996' }],
    table: { columns: ['Joueur', 'KDA'], rows: [{ name: 'Kaito', role: 'TOP', cells: ['3,24'], best: [0] }] },
    strip: [true, false, true],
  }
  it('draws both formats at their size, escaped, with the site mark and no external URL', () => {
    for (const f of ['square', 'landscape'] as const) {
      const svg = cardSvg(card, f, {}, { winLoss: 'Les parties', best: 'meilleur', site: 'asc3nd.app' })
      expect(svg).toContain(`width="${CARD_SIZE[f].w}" height="${CARD_SIZE[f].h}"`)
      expect(svg).toContain('ASCEND &amp; CO')
      expect(svg).toContain('STATS &lt;D’ÉQUIPE&gt;')
      expect(svg).toContain('asc3nd.app')
      expect(svg).not.toMatch(/href="https?:/)
    }
  })
  it('a bars card and a lone chart (light theme recoloured)', () => {
    const svg = cardSvg({ id: 'p', label: 'p', kicker: 'k', title: 'CS / min', hero: { value: '6,6', label: '', sub: '5,7', delta: { text: '+0,9', up: true } }, bars: src.charts[0] }, 'square', {}, { winLoss: '', best: '', site: 'asc3nd.app' })
    expect(svg).toContain('61 %')
    const light = chartSvg(src.charts[0], 'light')
    expect(light).toContain('#B97E12')
    expect(light).not.toContain('#E5A93C')
  })
  it('embeds only data: pictures and fonts (Cyber SE-2)', () => {
    expect(safeImage('https://evil.example/x.png')).toBeUndefined()
    expect(safeImage('data:image/png;base64,AAAA')).toBe('data:image/png;base64,AAAA')
    expect(safeFont('https://x/f.woff2')).toBeUndefined()
    expect(safeFont('data:font/woff2;base64,AAAA')).toBeTruthy()
    const svg = cardSvg({ id: 'c', label: 'c', kicker: 'k', title: 't', role: 'TOP', champions: [{ key: 'X', name: 'X', line: '' }] }, 'square', { mark: 'https://evil.example/m.svg', fontSans: 'https://evil.example/f.woff2', roles: { top: 'http://evil.example/r.svg' }, champions: { X: 'https://evil.example/c.png' } }, { winLoss: '', best: '', site: 'asc3nd.app' })
    expect(svg).not.toContain('evil.example')
    expect(reportHtml(src, 'fr', { at: 0 })).toContain("default-src 'none'")
  })
  it('fit cuts long names', () => {
    expect(fit('Un nom beaucoup trop long pour la carte', 26, 120)).toMatch(/…$/)
    expect(fit('Kaito', 26, 300)).toBe('Kaito')
  })
  it('the report is one escaped document with the Riot notice and no script', () => {
    const html = reportHtml({ ...src, subject: { kind: 'team', name: '<script>x</script>' } }, 'fr', { at: Date.UTC(2026, 11, 12) })
    expect(html).not.toContain('<script>')
    expect(html).toContain('&lt;script&gt;')
    expect(html).toContain('Riot Games')
    expect(html).toContain('Winrate par semaine')
  })
  it('cuts a wide table into column groups that repeat the first column', () => {
    const cols = Array.from({ length: 29 }, (_, i) => ({ key: `c${i}`, label: `C${i}`, kind: 'int' as const }))
    const html = reportHtml({ ...src, datasets: [{ id: 'w', label: 'W', grain: 'g', columns: cols, rows: [{ c0: 1 }] }], charts: [] }, 'fr', { at: 0 })
    expect(html.match(/<table/g)?.length).toBe(3)
    expect(html.match(/>C0<\/th>/g)?.length).toBe(3)
  })
  it('caption from the facts', () => {
    expect(suggestCaption({ ...src, captionFacts: ['54 % sur 63 parties', ''] }, 'On continue.')).toBe('54 % sur 63 parties. On continue. #LeagueOfLegends')
  })
})

const player = (id: string, name: string, role: string, kda: number) => ({
  memberId: id, displayName: name, role, gamesPlayed: 10, wins: 6, winRate: 60,
  averages: { kda, kills: 3, deaths: 2, assists: 5, cs: 200, csPerMin: 7, damage: 20000, damagePerMin: 700, damageTaken: 15000, ccTime: 10, visionScore: 25, wardsPlaced: 10, wardsKilled: 3, controlWards: 2, gold: 12000, goldPerMin: 400, xpPerMin: 500, damagePerGold: 1.6 },
  shares: { damagePct: 20, goldPct: 20, visionPct: 20, damageTakenPct: 20, ccPct: 20, kpPct: 60 },
  byChampion: [{ championKey: 'LeeSin', games: 4, wins: 3, winRate: 75 }],
})

describe('statsExport sources', () => {
  it('collective: tables, charts, cards from the view; opponent column flagged; no raw columns', () => {
    const stats = {
      matchCount: 2, candidateCount: 2, membersResolved: 2, membersWithGames: 2, fetchedAt: 0,
      players: [player('a', 'Kaito', 'TOP', 3.2), player('b', 'Vexa', 'JUNGLE', 3.8)],
      teamKpis: { winRate: 50, wins: 1, losses: 1, kda: 3.5, perGame: null, goldPerMin: 1996, damagePerMin: 3000, visionPerGame: 190 },
      games: [
        { key: '1', matchId: 'EUW1_1', source: 'scrim', playedAt: Date.UTC(2026, 10, 3), durationSec: 1800, side: 'blue', win: true, sessionId: null, unplanned: false, roster: [{ memberId: 'a', role: 'TOP' }], hasTimeline: true, events: [{ kind: 'dragon', atSec: 600, ours: true }, { kind: 'grubs', atSec: 400, ours: true, count: 3 }], goldDiff: Array.from({ length: 20 }, (_, i) => i * 100), teamGold: [], opponentName: 'Kryptos' },
        { key: '2', matchId: null, source: 'flex', playedAt: Date.UTC(2026, 10, 12), durationSec: 1500, side: 'red', win: false, sessionId: null, unplanned: false, roster: [], hasTimeline: false, events: [], goldDiff: [], teamGold: [], opponentName: null },
      ],
    } as unknown as ViewStats
    const s = buildCollectiveSource({ stats, teamName: 'Ascend Esport', teamTag: 'AE', filters: [], period: '30 j', champName: (k) => k }, tr, 'fr')
    expect(s.datasets.map((d) => d.id)).toEqual(['players', 'games', 'champions', 'weeks'])
    const games = s.datasets[1]
    expect(games.columns.find((c) => c.key === 'opponent')?.opponent).toBe(true)
    expect(games.rows[0]).toMatchObject({ dragons: 1, grubs: 3, goldDiff10: 1000, goldDiff15: 1500, players: 'Kaito (Top)' })
    expect(games.rows[1].dragons).toBeNull()
    for (const d of s.datasets) expect(() => assertSafeColumns(d.columns.map((c) => c.key))).not.toThrow()
    expect(s.cards.map((c) => c.id)).toEqual(expect.arrayContaining(['team', 'player-a', 'player-b']))
    expect(s.cards[0].table!.rows.find((r) => r.name === 'Vexa')!.best).toContain(0)
    expect(s.charts.map((c) => c.id)).toEqual(expect.arrayContaining(['wr-source', 'wr-side', 'wr-weeks']))
  })
  it('personal: the week, its delta, the strip and the record', () => {
    const now = Date.UTC(2026, 11, 12, 20)
    const g = (daysAgo: number, win: boolean, k = 5, d = 2): InsightGame => ({ matchId: `m${daysAgo}${k}`, champion: 'LeeSin', kills: k, deaths: d, assists: 6, cs: 180, visionScore: 30, duration: 1800, win, gameEndAt: new Date(now - daysAgo * 86_400_000).toISOString() })
    const games = [g(1, true), g(2, false), g(3, true, 14, 1), g(9, false), g(10, false)]
    const s = buildPersonalSource({ games, name: 'ExCiiD', role: 'Jungle', champName: (k) => (k === 'LeeSin' ? 'Lee Sin' : k), now }, tr, 'fr')
    const week = s.cards.find((c) => c.id === 'week')!
    expect(week.strip).toEqual([true, false, true])
    expect(s.kpis[0].delta?.up).toBe(true)
    expect(s.cards.find((c) => c.id === 'record')!.hero!.value).toBe('14/1/6')
    expect(s.datasets[0].rows).toHaveLength(5)
    expect(s.datasets[1].rows[0]).toMatchObject({ champion: 'Lee Sin', games: 5 })
  })
})
