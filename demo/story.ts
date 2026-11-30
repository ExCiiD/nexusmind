/**
 * Site demo story (docs/contracts/site-demo.md § 2): Sora (Sora#DEMO, EUW, jungle) over five weeks. Win rate from
 * about 44 % in week 1 to about 58 % in week 5, fewer deaths, more vision, better review coverage. The team is
 * « Lucioles ». No rank anywhere (no official rank name, no emblem).
 *
 * Laid over the harness mocks (.harness/mockApi.ts and friends): only the keys that tell the story are replaced.
 */
declare const __APP_VERSION__: string

const DAY = 86_400_000
const WEEKS = 5
const PER_WEEK = 12
const CHAMPS = ['LeeSin', 'Viego', 'JarvanIV', 'Sejuani', 'Vi', 'LeeSin', 'Viego', 'Nocturne']
const OPPONENTS = ['Kindred', 'Nidalee', 'Elise', 'Graves', 'Kayn', 'Diana']

let seed = 11
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)

/** Week 0 is the oldest; the newest game is game 0 (the history is newest first). */
function buildGames() {
  const total = WEEKS * PER_WEEK
  return Array.from({ length: total }, (_, i) => {
    const week = WEEKS - 1 - Math.floor(i / PER_WEEK) // 4 = this week
    const p = week / (WEEKS - 1) // 0 → 1 over the five weeks
    const win = rnd() < 0.44 + 0.14 * p
    const min = 24 + Math.floor(rnd() * 13)
    const deaths = Math.max(1, Math.round((win ? 3.4 : 6.2) - 1.6 * p + rnd() * 2 - 1))
    const at = new Date(Date.now() - (i * (WEEKS * 7) / total) * DAY - 2 * 3_600_000)
    const reviewLevel = i === 0 ? 'none' : rnd() < 0.35 + 0.45 * p ? 'complete' : rnd() < 0.5 ? 'partial' : 'none'
    return {
      gameId: 'g' + i, matchId: 'DEMO_' + (1000 + total - i), champion: CHAMPS[Math.floor(rnd() * CHAMPS.length)],
      opponentChampion: OPPONENTS[i % OPPONENTS.length], role: 'JUNGLE',
      kills: (win ? 6 : 3) + Math.floor(rnd() * 5), deaths, assists: (win ? 8 : 5) + Math.floor(rnd() * 7),
      cs: Math.round(min * (5.4 + 0.8 * p + rnd() * 0.6)), visionScore: Math.round(min * (0.85 + 0.35 * p + rnd() * 0.2)),
      duration: min * 60 + Math.floor(rnd() * 59), win, gameEndAt: at.toISOString(), imported: true,
      reviewed: reviewLevel !== 'none', reviewLevel, watchedSec: reviewLevel === 'partial' ? 95 : 0,
      reviewStatus: reviewLevel === 'none' ? 'to_be_reviewed' : 'reviewed', accountName: 'Sora',
    }
  })
}

export function applyStory(mock: Record<string, any>) {
  const games = buildGames()
  const recent = games.slice(0, 20)
  const wins = games.filter((g) => g.win).length
  const complete = recent.filter((g) => g.reviewLevel === 'complete').length
  const partial = recent.filter((g) => g.reviewLevel === 'partial').length
  const avg = (xs: number[]) => Math.round((xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length)) * 100) / 100

  // A calm first screen: the session already has its objective, the team's announcements are read (they stay on the
  // team pages), so no bubble covers the dashboard on arrival.
  const call = (v: any, ...a: any[]) => (typeof v === 'function' ? v(...a) : v)
  const prevActive = mock.getActiveSession
  const prevAnnouncements = mock.announcementsList
  Object.assign(mock, {
    getActiveSession: async () => { const s = await call(prevActive); return s ? { ...s, needsObjective: false } : s },
    announcementsListMyDismissals: async () => {
      const me = call(mock.cloudStatus)?.user?.id ?? 'me'
      const groups: any[] = (await call(mock.collabListGroups)) ?? []
      const lists = await Promise.all(groups.map((g) => call(prevAnnouncements, g.id)))
      return lists.flat().filter(Boolean).map((a: any) => ({ announcementId: a.id, userId: me, dismissedAt: new Date().toISOString() }))
    },
  })

  // Each game its own moments: the harness answers the same three for every game. The worst one rotates through
  // the usual mistakes and costs less gold as the weeks go by (the story's progression).
  const prevMoments = mock.getGameMoments
  const WORST = ['no-ward-pre-obj', 'death-before-objective', 'caught-out', 'overstay', 'late-back', 'bad-positioning']
  Object.assign(mock, {
    getGameMoments: async (gameId: string) => {
      const block = await call(prevMoments, gameId)
      const n = Number(String(gameId).replace(/^g/, ''))
      const g = games[n]
      if (!block || !g) return block
      const p = (WEEKS - 1 - Math.floor(n / PER_WEEK)) / (WEEKS - 1)
      const k = (n * 7 + 3) % 11
      const scale = (1.35 - 0.6 * p) * (0.75 + (k % 5) * 0.1)
      const moments = block.moments.map((m: any, i: number) => {
        if (m.kind !== 'mistake') return m
        const gold = -Math.round((Math.abs(m.gold) * scale) / 10) * 10
        return { ...m, gold, tagSlug: i === 0 ? WORST[(n + k) % WORST.length] : WORST[(n + k + i * 2) % WORST.length], tSec: Math.min(g.duration - 60, m.tSec + ((n * 37) % 240) - 120) }
      })
      const lost = moments.filter((m: any) => m.kind === 'mistake').reduce((s: number, m: any) => s - m.gold, 0)
      return { ...block, moments, goldLost: lost }
    },
  })

  Object.assign(mock, {
    getMatchHistoryWithStatus: games,
    // Every game has its local row (its moments, gold curve and mistakes); the last one was played outside a session.
    getGameHistory: () => games.map((g, i) => ({ id: g.gameId, matchId: g.matchId, offSession: i === 0 })),
    getSessionStats: {
      totalGames: games.length, wins, losses: games.length - wins,
      avgKDA: avg(games.map((g) => (g.kills + g.assists) / g.deaths)),
      avgCSPerMin: avg(games.map((g) => g.cs / (g.duration / 60))),
      avgVisionScore: Math.round(avg(games.map((g) => g.visionScore))), objectiveSuccessRate: 68,
    },
    reviewRate: { total: recent.length, complete, partial, none: recent.length - complete - partial, score: complete + partial / 2, rate: (complete + partial / 2) / recent.length, ratePct: Math.round(((complete + partial / 2) / recent.length) * 100) },
    getNavBadges: { toReview: games.slice(0, 8).filter((g) => g.reviewLevel === 'none').length, mistakes30d: 27 },
    getProfileStats: { games: games.length, reviews: games.filter((g) => g.reviewed).length, sessions: 14, recordings: 41, clips: 12, bookmarks: 23, mistakes: 64, externalReviews: 1, assessments: 3, xp: 1450, streakDays: 3, memberSince: new Date(Date.now() - 36 * DAY).toISOString() },
    getAssistantReport: {
      moment: 'weekly', generatedAt: Date.now(), intro: { key: 'assistant.intro.weekly', params: {} }, insights: [], basisGames: PER_WEEK,
      summary: { games: PER_WEEK, wins: recent.slice(0, PER_WEEK).filter((g) => g.win).length, winrate: Math.round((recent.slice(0, PER_WEEK).filter((g) => g.win).length / PER_WEEK) * 100), previousGames: PER_WEEK, previousWinrate: Math.round((games.slice(PER_WEEK, 2 * PER_WEEK).filter((g) => g.win).length / PER_WEEK) * 100), reviewed: complete },
      drivers: null, bestWorst: null, experiment: null,
    },
    // The version the demo was built from (package.json, demo/vite.config.ts).
    getAppVersion: __APP_VERSION__,
    // No rank in the demo (site rule: no official rank name or emblem).
    teamMemberRanks: [],
    // Saved accounts / Riot lookup: the onboarding is not part of the demo.
    listSavedAccounts: [],
    lookupRiotAccount: () => Promise.resolve(null),
  })
}
