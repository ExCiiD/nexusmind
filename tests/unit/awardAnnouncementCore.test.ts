import { describe, expect, it } from 'vitest'
import { announcedWeekKey, awardAnnouncementText, awardCardPath, CARD_WAIT_MS, isAwardCardSize, shouldAnnounce, winnersOf } from '../../src/lib/awardAnnouncementCore'
import { weekRange } from '../../src/lib/weeklyAwardsCore'

// 05/12: the Discord bot's weekly award post, one per winner, with the card their own app drew.
describe('award announcement', () => {
  const rows = [
    { kind: 'mvp' as const, winnerPuuid: 'kzy', value: 48.5, games: 3 },
    { kind: 'grinder' as const, winnerPuuid: 'ayura', value: 75, games: 64 },
    { kind: 'addicted' as const, winnerPuuid: 'ayura', value: 64, games: 63 },
  ]

  it('groups the awards by winner', () => {
    const w = winnersOf(rows)
    expect(w.map((x) => [x.puuid, x.kinds])).toEqual([['kzy', ['mvp']], ['ayura', ['grinder', 'addicted']]])
    expect(winnersOf([{ kind: 'mvp', winnerPuuid: null, value: null, games: null }])).toEqual([])
  })

  it("writes the user's sentence", () => {
    const [kzy, ayura] = winnersOf(rows)
    expect(awardAnnouncementText('Suoma', kzy)).toBe("🏆 **Suoma** est le **MVP** de la semaine ! Il a atteint une moyenne de **48,5 pts** sur 3 parties d'équipe !")
    expect(awardAnnouncementText('Ayura', ayura)).toBe('🏆 **Ayura** est le **Grinder + Addicted** de la semaine ! Il a obtenu **+75 LP** et a joué **64 parties** !')
    const all = winnersOf(rows.map((r) => ({ ...r, winnerPuuid: 'x' })))[0]
    expect(awardAnnouncementText('A_b', all)).toBe("🏆 **A\\_b** est le **MVP + Grinder + Addicted** de la semaine ! Il a obtenu **+75 LP**, a atteint une moyenne de **48,5 pts** sur 3 parties d'équipe et a joué **64 parties** !")
  })

  it('posts with the card at once, without it after the wait', () => {
    const now = Date.parse('2026-12-08T10:00:00Z')
    const week = announcedWeekKey(now)
    expect(week).toBe('2026-11-30')
    const end = weekRange(week).end
    expect(shouldAnnounce(end - 1, week, true)).toBe(false)
    expect(shouldAnnounce(end + 1, week, true)).toBe(true)
    expect(shouldAnnounce(end + 1, week, false)).toBe(false)
    expect(shouldAnnounce(end + CARD_WAIT_MS, week, false)).toBe(true)
    expect(awardCardPath('g', week, 'p')).toBe('g/2026-11-30/p.png')
  })
})

// 10/12 (« l'image doit être UNIQUEMENT la carte »): 480 wide, the card's 840 plus its frame's crown; the bot posts nothing else.
describe('award card picture size', () => {
  it('the card alone (840) or with its crown (up to 960), 480 wide', () => {
    expect(isAwardCardSize(480, 840)).toBe(true)
    expect(isAwardCardSize(480, 874)).toBe(true)
    expect(isAwardCardSize(480, 960)).toBe(true)
    expect(isAwardCardSize(480, 961)).toBe(false)
    expect(isAwardCardSize(480, 839)).toBe(false)
    expect(isAwardCardSize(960, 840)).toBe(false)
  })
})
