import { ipcMain } from 'electron'
import { getPrisma } from '../database'
import { cachedStaffXp, schedulePublishLocalXp } from '../staffXp'
import { sessionSummaryOf } from '../sessionUnits'
import { getAutoYoutube, getClockFormat, getMicProcessing, getPlayerFilters, getReviewPanel, setAutoYoutube, setClockFormat, setMicProcessing, setPlayerFilters, setReviewPanel } from './preferences.ipc'
import { DEFAULT_MIC_PROCESSING } from '../../../src/lib/micProcessingPref'
import { DEFAULT_PLAYER_FILTERS } from '../../../src/lib/playerFilters'
import { DEFAULT_REVIEW_PANEL } from '../../../src/lib/reviewPanelPref'
import { DEFAULT_AUTO_YOUTUBE } from '../../../src/lib/autoYoutubePref'
import { DEFAULT_CLOCK_FORMAT } from '../../../src/lib/clockFormatPref'
import { invalidateMediaAccessCache } from '../mediaAccess'
import { z } from 'zod'
import { validatedHandle, userUpdateSchema } from './validate'
import { getAccountByRiotId, getAccountByPuuid, getSummonerByPuuid } from '../riotClient'

const GARENA_REGIONS = new Set(['VN2', 'SG2', 'TH2', 'TW2', 'PH2'])

export function registerAuthHandlers() {
  ipcMain.handle('auth:connect-riot', async (_event, gameName: string, tagLine: string, region: string, displayName?: string) => {
    const account = await getAccountByRiotId(gameName, tagLine, region)

    let profileIconId = 0
    try {
      const summoner = await getSummonerByPuuid(account.puuid, region)
      profileIconId = summoner.profileIconId
    } catch (err) {
      if (!GARENA_REGIONS.has(region)) throw err
      console.warn(`[auth] Summoner endpoint unavailable for ${region} (Garena server) — continuing`)
    }
    const prisma = getPrisma()

    // Deactivate any currently active user
    await prisma.user.updateMany({ where: { isActive: true }, data: { isActive: false } })

    let user = await prisma.user.findUnique({ where: { puuid: account.puuid } })
    let isNewUser = false

    if (!user) {
      isNewUser = true
      user = await prisma.user.create({
        data: {
          displayName: displayName?.trim() || account.gameName,
          summonerName: account.gameName,
          puuid: account.puuid,
          tagLine: account.tagLine,
          region,
          profileIconId,
          isActive: true,
          nextAssessmentAt: new Date(),
          // Mic on by default (migration 20261119130000_mic_on_by_default).
          recordAudioMic: true,
        },
      })
    } else {
      user = await prisma.user.update({
        where: { puuid: account.puuid },
        data: {
          displayName: displayName?.trim() || user.displayName || account.gameName,
          summonerName: account.gameName,
          tagLine: account.tagLine,
          region,
          profileIconId,
          isActive: true,
        },
      })
    }

    return { ...user, isNewUser }
  })

  // Soft disconnect: marks the user as inactive without deleting any data
  ipcMain.handle('auth:disconnect', async () => {
    const prisma = getPrisma()
    await prisma.user.updateMany({ where: { isActive: true }, data: { isActive: false } })
  })

  // Reactivate a saved account by id (no re-entry required, refreshes Riot data)
  ipcMain.handle('auth:reactivate', async (_event, userId: string) => {
    const prisma = getPrisma()
    const existing = await prisma.user.findUnique({ where: { id: userId } })
    if (!existing) throw new Error('Account not found')

    let profileIconId = existing.profileIconId
    try {
      const summoner = await getSummonerByPuuid(existing.puuid, existing.region)
      profileIconId = summoner.profileIconId
    } catch {
      // Ignore Garena / network errors — use cached icon
    }

    // Refresh Riot identity data. By puuid (#38): after a rename the stored name no longer resolves.
    let summonerName = existing.summonerName
    let tagLine = existing.tagLine
    try {
      const account = existing.puuid
        ? await getAccountByPuuid(existing.puuid, existing.region)
        : await getAccountByRiotId(existing.summonerName, existing.tagLine, existing.region)
      summonerName = account.gameName
      tagLine = account.tagLine
    } catch {
      // Use cached data if Riot is unreachable
    }

    // Deactivate any currently active user, then activate the selected one
    await prisma.user.updateMany({ where: { isActive: true }, data: { isActive: false } })

    const user = await prisma.user.update({
      where: { id: userId },
      data: { summonerName, tagLine, profileIconId, isActive: true },
    })

    return user
  })

  // Returns all saved accounts (active or not) for the account picker screen
  ipcMain.handle('auth:list-saved-accounts', async () => {
    const prisma = getPrisma()
    return prisma.user.findMany({
      orderBy: { updatedAt: 'desc' },
      select: {
        id: true,
        displayName: true,
        summonerName: true,
        tagLine: true,
        region: true,
        profileIconId: true,
        isActive: true,
        mainRole: true,
        createdAt: true,
        updatedAt: true,
        _count: { select: { sessions: true } },
      },
    })
  })

  ipcMain.handle('badges:get', async () => {
    const prisma = getPrisma()
    const user = await prisma.user.findFirst({ where: { isActive: true } })
    if (!user) return []
    const badges = await prisma.badge.findMany({ where: { userId: user.id } })
    return badges.map((b) => b.badgeId)
  })

  /**
   * Profile page: the activity counters player titles are earned from
   * (src/lib/profile.ts). Counts only — no row data leaves the main process.
   * Recordings/clips/bookmarks carry no userId, so "this user's" means
   * linked to one of their games, plus orphan recordings (no game) which on
   * a single-user desktop install can only be theirs.
   */
  ipcMain.handle('profile:get-stats', async () => {
    const prisma = getPrisma()
    const user = await prisma.user.findFirst({ where: { isActive: true } })
    if (!user) return null
    const ownGame = { session: { userId: user.id } }
    const ownRecording = { OR: [{ game: ownGame }, { gameId: null }] }
    const [games, reviews, sessions, recordings, clips, bookmarks, mistakes, externalReviews, assessments] = await Promise.all([
      prisma.game.count({ where: ownGame }),
      prisma.review.count({ where: { game: ownGame } }),
      // 30/11: real sessions and day sessions (sessionUnitsCore.ts), never the off-session container itself.
      sessionSummaryOf(user.id).then((s) => s.sessions),
      prisma.recording.count({ where: ownRecording }),
      prisma.clip.count({ where: { recording: ownRecording } }),
      prisma.bookmark.count({ where: { recording: ownRecording } }),
      prisma.mistake.count({ where: { game: ownGame, autoDetected: false } }),
      prisma.externalReview.count({ where: { userId: user.id } }),
      prisma.assessment.count({ where: { userId: user.id } }),
    ])
    return {
      games, reviews, sessions, recordings, clips, bookmarks, mistakes, externalReviews, assessments,
      xp: user.xp + cachedStaffXp(user.id),
      streakDays: user.streakDays,
      memberSince: user.createdAt.toISOString(),
    }
  })

  ipcMain.handle('user:get', async () => {
    const prisma = getPrisma()
    const user = await prisma.user.findFirst({ where: { isActive: true } })
    if (!user) return null
    // The player's timeline filters (21/11/2026), from the synced UserPreference table.
    // 06/12 « XP du staff sur le serveur »: the level counts the local XP and the staff XP the server paid (last read).
    schedulePublishLocalXp()
    return {
      ...user,
      xp: user.xp + cachedStaffXp(user.id),
      playerFilters: await getPlayerFilters().catch(() => null),
      reviewPanel: await getReviewPanel().catch(() => null),
      autoYoutubeUpload: await getAutoYoutube().catch(() => null),
      // Lot 25: 12 h / 24 h, same synced storage.
      clockFormat: await getClockFormat().catch(() => null),
      // 10/12: the recorded mic's gate + compressor, same synced storage.
      micProcessing: await getMicProcessing().catch(() => null),
    }
  })

  // Unknown keys are stripped by the schema, so only whitelisted, correctly
  // typed fields can ever reach prisma.user.update.
  validatedHandle('user:update', z.tuple([userUpdateSchema]), async (_event, safeData) => {
    const prisma = getPrisma()
    const user = await prisma.user.findFirst({ where: { isActive: true } })
    if (!user) throw new Error('No user found')

    if (Object.keys(safeData).length === 0) throw new Error('No allowed fields provided')

    // The timeline filters live in the synced UserPreference table (User is not synced); null = back to the default.
    const { playerFilters, reviewPanel, autoYoutubeUpload, clockFormat, micProcessing, ...columns } = safeData
    let filters: unknown = undefined
    if (playerFilters !== undefined) filters = await setPlayerFilters(playerFilters === null ? DEFAULT_PLAYER_FILTERS : { ...DEFAULT_PLAYER_FILTERS, ...playerFilters })
    // The review panel's place (21/11/2026), same synced storage; null = back to the default.
    let panel: unknown = undefined
    if (reviewPanel !== undefined) panel = await setReviewPanel(reviewPanel === null ? DEFAULT_REVIEW_PANEL : reviewPanel)
    // « Upload YouTube automatique » (21/11/2026), same synced storage; null = back to the default (off).
    let autoYt: unknown = undefined
    if (autoYoutubeUpload !== undefined) autoYt = await setAutoYoutube(autoYoutubeUpload === null ? DEFAULT_AUTO_YOUTUBE : autoYoutubeUpload)
    // Lot 25: the clock format; null = back to the default (the language's).
    let clock: unknown = undefined
    if (clockFormat !== undefined) clock = await setClockFormat(clockFormat ?? DEFAULT_CLOCK_FORMAT)
    // 10/12: the mic processing; null = back to the default (on, medium).
    let mic: unknown = undefined
    if (micProcessing !== undefined) mic = await setMicProcessing(micProcessing === null ? DEFAULT_MIC_PROCESSING : micProcessing)
    const updated = Object.keys(columns).length ? await prisma.user.update({ where: { id: user.id }, data: columns }) : user
    if ('recordingPath' in safeData || 'externalRecordingPath' in safeData) invalidateMediaAccessCache()
    return {
      ...updated,
      playerFilters: filters ?? await getPlayerFilters().catch(() => null),
      reviewPanel: panel ?? await getReviewPanel().catch(() => null),
      autoYoutubeUpload: autoYt ?? await getAutoYoutube().catch(() => null),
      clockFormat: clock ?? await getClockFormat().catch(() => null),
      micProcessing: mic ?? await getMicProcessing().catch(() => null),
    }
  })
}
