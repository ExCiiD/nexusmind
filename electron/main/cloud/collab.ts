import { getSupabase, getAccessToken, getSupabaseUrl, getSessionUserId, isCloudConfigured, requireSessionUserId, toCloudUser } from './supabase'
import { syncLinkedAccountsNow } from './linkedAccounts'
import { riotTransportMode } from '../riotTransport'
import { getLastCloudBackupAt } from './cloudBackup'
import * as access from '../../../src/lib/accessCore'
import { getPrisma } from '../database'
import { getAccountByPuuid, getAccountByRiotId } from '../riotClient'
import { riotIdRename } from '../../../src/lib/teamIdentity'
import * as core from '../../../src/lib/collabCore'
import * as cardSkins from '../../../src/lib/cardSkinsCore'
import type { CardChampion, CardSkinLocale } from '../../../src/lib/cardSkinsCore'
import * as dashboard from '../../../src/lib/staffDashboardCore'
import * as devPlan from '../../../src/lib/devPlanCore'
import * as calendar from '../../../src/lib/calendarCore'
import * as matchEvents from '../../../src/lib/matchEventCore'
import type { MatchDetailPatch, MatchEventInput, MatchInput } from '../../../src/lib/matchEvent'
import { importGroupOpponents } from './opponentImport'
import * as vodReview from '../../../src/lib/vodReviewCore'
import * as wellbeing from '../../../src/lib/wellbeingCore'
import * as teamOps from '../../../src/lib/teamOpsCore'
import * as sharedReviews from '../../../src/lib/sharedReviewsDb'
import type { CoachNoteInput, SharedReviewInput, SharedReviewSource } from '../../../src/lib/sharedReviews'
import * as announcements from '../../../src/lib/announcementsCore'
import * as report from '../../../src/lib/reportCore'
import type { TeamWeeklyReport } from '../../../src/lib/report'
import * as trials from '../../../src/lib/trialsCore'
import * as scrimsRead from '../../../src/lib/scrimsCore'
import * as discussion from '../../../src/lib/discussionCore'
import * as microReview from '../../../src/lib/microReviewCloudCore'
import type { MicroVerdictInput, TeamCodexRuleInput } from '../../../src/lib/microReview/types'
import type { DiscussionSubjectType } from '../../../src/lib/discussion'
import type { AssignedObjective, GroupKind, GroupLogoImage, GroupRole, GroupSharing, HandoverRole, StaffRole } from '../../../src/lib/collab'
import type { AxisStatus, NewAxisInput, NewDevPlanPeriod } from '../../../src/lib/devPlan'
import type { NewAvailabilityExceptionInput, NewAvailabilityRuleInput, NewEventInput, NewEventRequestInput, EventRequestStatus, EventResponseStatus, ScheduleEventInput } from '../../../src/lib/calendar'
import type { CoachLevel } from '../../../src/lib/collab'
import type { AssignmentStatus, NewVodAssignmentInput, NewVodCommentInput, NewVodSessionInput } from '../../../src/lib/vodReview'
import type { NewWellbeingCheckinInput } from '../../../src/lib/wellbeing'
import type { NewTaskInput, TaskStatus } from '../../../src/lib/teamOps'
import type { NewAnnouncementInput } from '../../../src/lib/announcements'
import type { NewTrialCandidateInput, NewTrialEvaluationInput, TrialStatus } from '../../../src/lib/trials'

/**
 * Desktop entry points for W3 collaboration. The data access itself lives in
 * `src/lib/collabCore.ts`, shared with the web app; this file only supplies
 * the signed-in client, the user id and the local player identity.
 */

async function me(): Promise<string> {
  // Local session, no server round trip (supabase.ts getSessionUserId).
  return requireSessionUserId()
}

async function localIdentity(): Promise<core.MemberIdentity> {
  const u = await getPrisma().user.findFirst({ where: { isActive: true } })
  if (!u) return { displayName: null, riotId: null }
  return {
    displayName: u.displayName || u.summonerName,
    riotId: u.tagLine ? `${u.summonerName}#${u.tagLine}` : u.summonerName,
    puuid: u.puuid || null,
  }
}

// ── My Riot ID on my memberships (#38) ─────────────────────────────────────
// A renamed player kept their old Riot ID locally and in their groups: their teammates' apps then looked the old
// name up (404) and lost their role, champions and rank. Once per run, this device reads its own current Riot ID
// from Riot by puuid, stores it, and publishes it (with the puuid) on the memberships that differ.
let identityPublishedFor: string | null = null

/**
 * Refreshes the active local profile's Riot ID from Riot (by puuid). Best effort: offline keeps the stored one.
 * #46: a profile without a puuid (older profiles) gets it first from its Riot ID, else it could never follow a
 * rename and was silently left out.
 */
export async function refreshOwnRiotId(): Promise<void> {
  const prisma = getPrisma()
  let u = await prisma.user.findFirst({ where: { isActive: true } })
  if (!u?.region) return
  if (!u.puuid && u.summonerName && u.tagLine) {
    try {
      const acct = await getAccountByRiotId(u.summonerName, u.tagLine, u.region)
      if (acct?.puuid) u = await prisma.user.update({ where: { id: u.id }, data: { puuid: acct.puuid } })
    } catch (err) {
      console.warn('[collab] could not resolve own puuid:', (err as Error)?.message)
    }
  }
  if (!u.puuid) return
  try {
    const acct = await getAccountByPuuid(u.puuid, u.region)
    const change = riotIdRename({ ign: u.summonerName, tagLine: u.tagLine, displayName: u.displayName }, acct)
    if (!change) return
    await prisma.user.update({
      where: { id: u.id },
      data: { summonerName: change.ign, tagLine: change.tagLine, ...(change.displayName !== undefined ? { displayName: change.displayName } : {}) },
    })
    console.log('[collab] Riot ID refreshed from Riot (renamed account)')
  } catch (err) {
    console.warn('[collab] could not refresh own Riot ID:', (err as Error)?.message)
  }
}

async function publishMyIdentityOnce(uid: string, groups: Awaited<ReturnType<typeof core.listMyGroups>>): Promise<void> {
  if (identityPublishedFor === uid) return
  identityPublishedFor = uid
  // 02/12: once per sign-in, the linked accounts too (they may have been linked while signed out).
  void syncLinkedAccountsNow()
  await refreshOwnRiotId()
  const id = await localIdentity()
  const stale = core.membershipsToRefresh(groups, uid, id)
  const verify = stale.length > 0 || core.needsPuuidVerification(groups, uid, id)
  if (!verify) return
  const sb = getSupabase()
  for (const groupId of stale) await core.updateMyMemberProfile(sb, uid, groupId, id).catch(() => {})
  // The server derives the puuid from the Riot ID just declared (never sent by this app, #38).
  await core.verifyMyMemberPuuid(sb).catch(() => null)
  invalidateGroupsCache()
}

// ── Profile look (Team → Roster player cards) ──────────────────────────────
// The profile icon and banner live in the renderer (per-device preference);
// it reports them here, and they are copied to every membership of the
// signed-in player: right away, after creating or joining a group, and on
// the next group listing after a sign-in. One try per look and account,
// retried after 10 minutes when it failed (offline, or the columns are not
// there yet).

type Look = { iconId: string; bannerId: string }
let myLook: Look | null = null
let lastLookTry: { key: string; at: number; ok: boolean } | null = null
const LOOK_RETRY_MS = 10 * 60_000

async function signedInUid(): Promise<string | null> {
  const token = await getAccessToken().catch(() => null)
  return token ? me().catch(() => null) : null
}

async function shareLook(uid: string, force = false): Promise<boolean> {
  if (!myLook) return false
  const key = `${uid}|${myLook.iconId}|${myLook.bannerId}`
  if (!force && lastLookTry?.key === key && (lastLookTry.ok || Date.now() - lastLookTry.at < LOOK_RETRY_MS)) return lastLookTry.ok
  const ok = await core.setMyLook(getSupabase(), uid, myLook).catch(() => false)
  lastLookTry = { key, at: Date.now(), ok }
  return ok
}

export async function setMyLook(look: Look): Promise<boolean> {
  myLook = look
  const uid = await signedInUid()
  return uid ? shareLook(uid) : false
}

/** #34: the group's owner, coach or manager unlink its Discord server (checked server side). */
export const discordUnlinkGuild = (groupId: string) => core.unlinkGroupDiscord(getSupabase(), groupId)

/** New team logo (or none) for a group; the previous file goes. */
export async function setGroupLogo(groupId: string, image: GroupLogoImage | null): Promise<string | null> {
  const sb = getSupabase()
  const prev = await sb.from('groups').select('logo_url').eq('id', groupId).maybeSingle()
  return changesGroups(core.setGroupLogo(sb, groupId, image, (prev.data as { logo_url?: string | null } | null)?.logo_url ?? null))
}

export async function listMemberLooks() {
  const uid = await signedInUid()
  return uid ? core.listMemberLooks(getSupabase(), uid) : []
}

/** Team Lobby card: my champion and skin, on all my memberships (null: the default champion). */
export async function setMyCardChampion(choice: CardChampion | null): Promise<boolean> {
  const uid = await signedInUid()
  return uid ? core.setMyCardChampion(getSupabase(), uid, choice).catch(() => false) : false
}

/** 05/12: my Lobby card's look, on all my memberships (teammates draw my award card with it). */
export async function setMyCardLook(look: import('../../../src/lib/cardLookCore').CardLook): Promise<boolean> {
  const uid = await signedInUid()
  return uid ? core.setMyCardLook(getSupabase(), uid, look).catch(() => false) : false
}

/** The skins of a champion with a hosted cut-out (manifest of ascend-cutouts, names from Data Dragon). */
export const listCardSkins = (championId: string, locale?: CardSkinLocale) => cardSkins.listCardSkins(fetch, championId, locale)

// ── Group list cache (item I, 19/11/2026) ─────────────────────────────────────
// Nine screens load the group list as they mount (12 requests at launch, L02). One list per user for 60 s, the
// in-flight request shared, cleared by every mutation below. Changes made by others show within the 60 s.
const GROUPS_TTL_MS = 60_000
let groupsCache: { uid: string; at: number; value: Promise<Awaited<ReturnType<typeof core.listMyGroups>>> } | null = null

/** Clears the group list cache (any group mutation). */
/**
 * 03/12/2026 (Lobby: a card without a verified puuid): « Vérifier » on my own card. Asks the server to check my declared
 * Riot ID against Riot now (verify-member-puuid only ever checks the caller's memberships). Null when it failed.
 */
let lastVerifyAt = 0
/** Cyber 03/12: one call per 30 s at most (each one asks Riot for every membership and linked account). */
export const VERIFY_MIN_GAP_MS = 30_000
export async function verifyMyPuuidNow(now: number = Date.now()): Promise<{ verified: number; conflicts: string[] } | null> {
  if (now - lastVerifyAt < VERIFY_MIN_GAP_MS) return null
  lastVerifyAt = now
  const res = await core.verifyMyMemberPuuid(getSupabase()).catch(() => null)
  invalidateGroupsCache()
  return res
}

export function invalidateGroupsCache(): void {
  groupsCache = null
}
/** Runs a group mutation, then clears the cache (also when it failed: the server may have changed anyway). */
const changesGroups = <T>(p: Promise<T>): Promise<T> => p.finally(invalidateGroupsCache)

/**
 * #46: at startup, the player's Riot ID and puuid are published on their memberships without waiting for a screen
 * to list the groups (a renamed player used to stay under their old name until they opened Coaching). Signed out,
 * offline or without a cloud: nothing, the next group listing does it.
 */
export function startIdentityRefresh(delayMs = 30_000): void {
  setTimeout(() => {
    void (async () => {
      if (!isCloudConfigured() || !(await getSessionUserId().catch(() => null))) return
      await listMyGroups()
    })().catch((err) => console.warn('[collab] startup identity refresh skipped:', (err as Error)?.message))
  }, delayMs)
}

/**
 * Perf gain 4 (docs/audits/AUDIT_PERF.md): the cloud status and my groups in one call at start-up, instead of the
 * renderer's cloud:status then collab:list-groups (2-3 round trips before Management, Lobby or Coaching can show).
 * `groups` is null when they could not be read (the screen keeps the last list it had).
 */
export async function bootstrap() {
  if (!isCloudConfigured()) return { status: { configured: false, user: null, riotMode: riotTransportMode(), lastBackupAt: null }, groups: [] }
  // AUTH_UNREACHABLE when the auth server could not be reached (not "signed out"): the caller falls back.
  const session = await access.sessionForStatus(getSupabase())
  const user = toCloudUser(session)
  const status = { configured: true, user, riotMode: riotTransportMode(), lastBackupAt: getLastCloudBackupAt() }
  const groups = user ? await listMyGroups().catch(() => null) : []
  return { status, groups }
}

export async function listMyGroups() {
  const uid = await me()
  const now = Date.now()
  if (groupsCache && groupsCache.uid === uid && now - groupsCache.at < GROUPS_TTL_MS) return groupsCache.value
  const value = core.listMyGroups(getSupabase(), uid)
  const entry = { uid, at: now, value }
  groupsCache = entry
  // A failed read is not cached: the next call retries.
  value.catch(() => { if (groupsCache === entry) groupsCache = null })
  const groups = await value
  if (groups.length > 0) {
    void shareLook(uid)
    void publishMyIdentityOnce(uid, groups).catch(() => {})
  }
  return groups
}

export async function createGroup(name: string, kind: GroupKind): Promise<string> {
  const sb = getSupabase()
  const id = await changesGroups(core.createGroup(sb, name, kind))
  const uid = await me()
  await core.updateMyMemberProfile(sb, uid, id, await localIdentity()).catch(() => {})
  invalidateGroupsCache()
  await shareLook(uid, true)
  await core.spreadMyCardChampion(sb, uid)
  return id
}

export const createInvite = (groupId: string, role: Exclude<GroupRole, 'owner'>, days: number) =>
  core.createInvite(getSupabase(), groupId, role, days)
export async function joinGroup(code: string, typedRiotId: string | null = null): Promise<string> {
  const local = await localIdentity()
  const id = await changesGroups(core.joinGroup(getSupabase(), code, local.riotId ? local : { ...local, riotId: typedRiotId }))
  const uid = await signedInUid()
  if (uid) {
    await shareLook(uid, true)
    await core.spreadMyCardChampion(getSupabase(), uid)
  }
  return id
}
export const leaveGroup = async (groupId: string) => changesGroups(core.leaveGroup(getSupabase(), await me(), groupId))
export const deleteGroup = (groupId: string) => changesGroups(core.deleteGroup(getSupabase(), groupId))
export const removeMember = (groupId: string, userId: string) => changesGroups(core.removeMember(getSupabase(), groupId, userId))
export const setCaptain = (groupId: string, userId: string, isCaptain: boolean) => changesGroups(core.setCaptain(getSupabase(), groupId, userId, isCaptain))
export const setMemberRole = (groupId: string, userId: string, role: Exclude<GroupRole, 'owner'>) => changesGroups(core.setMemberRole(getSupabase(), groupId, userId, role))
export const listMyTeamPackGroups = () => core.listMyTeamPackGroups(getSupabase())
export const transferGroupOwnership = (groupId: string, userId: string, myNewRole: HandoverRole) => changesGroups(core.transferGroupOwnership(getSupabase(), groupId, userId, myNewRole))
export const setMemberStaffRoles = (groupId: string, userId: string, roles: StaffRole[]) => changesGroups(core.setMemberStaffRoles(getSupabase(), groupId, userId, roles))
export const setMyAlsoPlays = (groupId: string, plays: boolean) => changesGroups(core.setMyAlsoPlays(getSupabase(), groupId, plays))
// Lot 25: the owner's staff tags.
export const setMemberCoachLevel = (groupId: string, userId: string, level: CoachLevel) => changesGroups(core.setMemberCoachLevel(getSupabase(), groupId, userId, level))
export const setReferentManager = (groupId: string, userId: string | null) => changesGroups(core.setReferentManager(getSupabase(), groupId, userId))
export const setSharing = async (groupId: string, s: GroupSharing) => changesGroups(core.setSharing(getSupabase(), await me(), groupId, s))
export const getPlayerSessions = (playerId: string) => core.getPlayerSessions(getSupabase(), playerId)
export const listComments = async (reviewId: string, playerId?: string) =>
  core.listComments(getSupabase(), playerId ?? (await me()), reviewId)
export const listMyOpenComments = async () => core.listMyOpenComments(getSupabase(), await me())
export const addComment = async (c: Parameters<typeof core.addComment>[2]) => core.addComment(getSupabase(), await me(), c)
export const setCommentResolved = (id: string, resolved: boolean) => core.setCommentResolved(getSupabase(), id, resolved)
export const deleteComment = (id: string) => core.deleteComment(getSupabase(), id)
export const listAssignments = async (playerId?: string, onlyOpen = true) =>
  core.listAssignments(getSupabase(), playerId ?? (await me()), onlyOpen)
export const assignObjective = async (a: Parameters<typeof core.assignObjective>[2]) => core.assignObjective(getSupabase(), await me(), a)
export const setAssignmentStatus = (id: string, status: AssignedObjective['status']) => core.setAssignmentStatus(getSupabase(), id, status)

export const getStaffDashboard = (groupId: string) => dashboard.getStaffDashboard(getSupabase(), groupId)

export const devPlanGetMine = async (groupId: string) => devPlan.getMyDevPlan(getSupabase(), groupId, await me())
export const devPlanGetForPlayer = (groupId: string, playerId: string) => devPlan.getDevPlanForPlayer(getSupabase(), groupId, playerId)
export const devPlanCreate = (groupId: string, playerId: string, title: string, axes: NewAxisInput[], period?: NewDevPlanPeriod) =>
  devPlan.createDevPlan(getSupabase(), groupId, playerId, title, axes, period)
export const devPlanSetAxisStatus = (axisId: string, status: AxisStatus) => devPlan.setAxisStatus(getSupabase(), axisId, status)
export const devPlanAddAxis = (planId: string, axis: NewAxisInput) => devPlan.addAxis(getSupabase(), planId, axis)
export const devPlanDeleteAxis = (axisId: string) => devPlan.deleteAxis(getSupabase(), axisId)
export const devPlanAddCheckin = (planId: string, note: string) => devPlan.addCheckin(getSupabase(), planId, note)
export const devPlanSetProgress = (axisId: string, input: { playerMarkedDone?: boolean; playerNote?: string | null }) =>
  devPlan.setProgress(getSupabase(), axisId, input)

export const calendarListEvents = (groupId: string, fromISO: string, toISO: string) => calendar.listEvents(getSupabase(), groupId, fromISO, toISO)
export const calendarGetEvent = (id: string) => calendar.getEvent(getSupabase(), id)
export const calendarCreateEvent = (groupId: string, input: NewEventInput) => calendar.createEvent(getSupabase(), groupId, input)
export const calendarUpdateEvent = (id: string, input: NewEventInput) => calendar.updateEvent(getSupabase(), id, input)
export const calendarDeleteEvent = (id: string) => calendar.deleteEvent(getSupabase(), id)
export const calendarRespond = (eventId: string, status: EventResponseStatus, note?: string | null) => calendar.respondToEvent(getSupabase(), eventId, status, note)
// #49: scrims and official matches planned from the Planning. A save may create the opponent in the group's
// scouting: it is brought into the local Scouting / Draft Sim at once.
export async function calendarSaveMatchEvent(groupId: string, event: MatchEventInput, match: MatchInput): Promise<string> {
  const id = await matchEvents.saveMatchEvent(getSupabase(), groupId, event, match)
  if (match.opponent) void importGroupOpponents(groupId, { force: true })
  return id
}
export const calendarGetMatchEvent = (calendarEventId: string) => matchEvents.getMatchEvent(getSupabase(), calendarEventId)
export const calendarUpdateMatchDetail = (scrimId: string, patch: MatchDetailPatch) => matchEvents.updateMatchDetail(getSupabase(), scrimId, patch)
export const calendarListKnownOpponents = (groupId: string) => matchEvents.listKnownOpponents(getSupabase(), groupId)
export const availabilityListRules = (groupId: string) => calendar.listAvailabilityRules(getSupabase(), groupId)
export const availabilitySetRule = (groupId: string, input: NewAvailabilityRuleInput) => calendar.setAvailabilityRule(getSupabase(), groupId, input)
export const availabilityDeleteRule = (id: string) => calendar.deleteAvailabilityRule(getSupabase(), id)
export const availabilityListExceptions = (groupId: string, fromDate: string, toDate: string) =>
  calendar.listAvailabilityExceptions(getSupabase(), groupId, fromDate, toDate)
export const availabilitySetException = (groupId: string, input: NewAvailabilityExceptionInput) =>
  calendar.setAvailabilityException(getSupabase(), groupId, input)
export const calendarCreateRequest = (groupId: string, input: NewEventRequestInput) => calendar.createEventRequest(getSupabase(), groupId, input)
export const calendarListRequests = (groupId: string) => calendar.listEventRequests(getSupabase(), groupId)
export const calendarSetRequestStatus = (id: string, status: Exclude<EventRequestStatus, 'pending'>) => calendar.setEventRequestStatus(getSupabase(), id, status)
export const calendarDeleteRequest = (id: string) => calendar.deleteEventRequest(getSupabase(), id)
// Lot 25: placing, refusing and withdrawing a request.
export const calendarScheduleRequest = (id: string, event: ScheduleEventInput) => calendar.scheduleEventRequest(getSupabase(), id, event)
export const calendarDeclineRequest = (id: string, reason?: string | null) => calendar.declineEventRequest(getSupabase(), id, reason)
export const calendarCancelRequest = (id: string) => calendar.cancelEventRequest(getSupabase(), id)
export const availabilityDeleteException = (id: string) => calendar.deleteAvailabilityException(getSupabase(), id)
export const calendarGetSubscription = (groupId: string) => calendar.getCalendarSubscription(getSupabase(), groupId, getSupabaseUrl())
export const calendarCreateSubscription = (groupId: string) => calendar.createCalendarSubscription(getSupabase(), groupId, getSupabaseUrl())
export const calendarRevokeSubscription = (id: string) => calendar.revokeCalendarSubscription(getSupabase(), id)

export const discussionList = (subjectType: DiscussionSubjectType, subjectId: string) => discussion.listDiscussion(getSupabase(), subjectType, subjectId)
export const discussionAdd = (groupId: string, subjectType: DiscussionSubjectType, subjectId: string, body: string) =>
  discussion.addDiscussionComment(getSupabase(), groupId, subjectType, subjectId, body)
export const discussionDelete = (id: string) => discussion.deleteDiscussionComment(getSupabase(), id)

export const vodReviewListSessions = (groupId: string) => vodReview.listSessions(getSupabase(), groupId)
export const vodReviewCreateSession = (groupId: string, input: NewVodSessionInput) => vodReview.createSession(getSupabase(), groupId, input)
export const vodReviewDeleteSession = (id: string) => vodReview.deleteSession(getSupabase(), id)
export const vodReviewAddComment = (sessionId: string, input: NewVodCommentInput) => vodReview.addComment(getSupabase(), sessionId, input)
export const vodReviewDeleteComment = (id: string) => vodReview.deleteComment(getSupabase(), id)
export const vodReviewAddActionItem = (sessionId: string, text: string) => vodReview.addActionItem(getSupabase(), sessionId, text)
export const vodReviewSetActionItemDone = async (id: string, done: boolean) => vodReview.setActionItemDone(getSupabase(), await requireSessionUserId(), id, done)
export const vodReviewDeleteActionItem = (id: string) => vodReview.deleteActionItem(getSupabase(), id)
export const vodReviewSetAssignment = (sessionId: string, input: NewVodAssignmentInput) => vodReview.setAssignment(getSupabase(), sessionId, input)
export const vodReviewSetAssignmentStatus = (id: string, status: AssignmentStatus) => vodReview.setAssignmentStatus(getSupabase(), id, status)
export const vodReviewDeleteAssignment = (id: string) => vodReview.deleteAssignment(getSupabase(), id)

export const wellbeingAddCheckin = (input: NewWellbeingCheckinInput) => wellbeing.addCheckin(getSupabase(), input)
export const wellbeingScaleMin = () => wellbeing.getScaleMin(getSupabase())
export const wellbeingListMine = async (limit?: number) => wellbeing.listMine(getSupabase(), await me(), limit)
export const wellbeingListForGroup = (playerIds: string[]) => wellbeing.listForGroup(getSupabase(), playerIds)
export const wellbeingGetLoadThreshold = (groupId: string) => wellbeing.getWeeklyLoadThreshold(getSupabase(), groupId)
export const wellbeingSetLoadThreshold = (groupId: string, hours: number) => wellbeing.setWeeklyLoadThreshold(getSupabase(), groupId, hours)
export const wellbeingConsentGet = async () => wellbeing.getConsent(getSupabase(), await me())
export const wellbeingConsentSet = async (granted: boolean, version: 'v0.3') => wellbeing.setConsent(getSupabase(), await me(), granted, version)
// 07/12: alerts on the Planning.
export const wellbeingEventAlerts = (groupId: string) => wellbeing.listEventAlerts(getSupabase(), groupId)
export const wellbeingMyRecoveryChecks = async () => wellbeing.listMyRecoveryChecks(getSupabase(), await me())
export const wellbeingAnswerRecovery = (alertId: string, answer: 'yes' | 'no' | 'unsure') => wellbeing.answerRecovery(getSupabase(), alertId, answer)
export const wellbeingKeepScrim = (alertId: string) => wellbeing.keepScrim(getSupabase(), alertId)

export const announcementsList = (groupId: string) => announcements.listAnnouncements(getSupabase(), groupId)
export const announcementsCreate = (groupId: string, input: NewAnnouncementInput) => announcements.createAnnouncement(getSupabase(), groupId, input)
export const announcementsSetPinned = (id: string, pinned: boolean) => announcements.setAnnouncementPinned(getSupabase(), id, pinned)
export const announcementsDelete = (id: string) => announcements.deleteAnnouncement(getSupabase(), id)
export const announcementsListMyDismissals = () => announcements.listMyDismissals(getSupabase())
export const announcementsDismiss = async (announcementId: string) => announcements.dismissAnnouncement(getSupabase(), await requireSessionUserId(), announcementId)

export const tasksList = (groupId: string) => teamOps.listTasks(getSupabase(), groupId)
export const tasksCreate = (groupId: string, input: NewTaskInput) => teamOps.createTask(getSupabase(), groupId, input)
export const tasksSetStatus = (id: string, status: TaskStatus) => teamOps.setTaskStatus(getSupabase(), id, status)
// 05/12: POV / review requests (migration 20261205170000).
export const tasksRequestPov = (groupId: string, playerId: string, req: { matchId: string; label: string }) => teamOps.createPovRequest(getSupabase(), groupId, playerId, req)
export const tasksRequestReview = (groupId: string, req: { matchId: string; label: string; message: string }) => teamOps.requestReview(getSupabase(), groupId, req)
export const tasksMarkOpened = (id: string) => teamOps.markTaskOpened(getSupabase(), id)
export const gameVodLinks = (playerId: string, matchIds: string[]) => teamOps.listGameVodLinks(getSupabase(), playerId, matchIds)
export const tasksDelete = (id: string) => teamOps.deleteTask(getSupabase(), id)
// 10/12: a player sends a review to their coach (migration 20261210214500).
export const sharedReviewSend = (input: SharedReviewInput) => sharedReviews.shareReview(getSupabase(), input)
export const sharedReviewsList = (groupId: string) => sharedReviews.listSharedReviews(getSupabase(), groupId)
export const sharedReviewsMine = async (source: SharedReviewSource, localRef: string) => sharedReviews.listMySharedReviews(getSupabase(), await requireSessionUserId(), source, localRef)
export const sharedReviewUnshare = (id: string) => sharedReviews.unshareReview(getSupabase(), id)
export const sharedReviewNotes = (reviewIds: string[]) => sharedReviews.listCoachNotes(getSupabase(), reviewIds)
export const sharedReviewNoteAdd = (reviewId: string, input: CoachNoteInput) => sharedReviews.addCoachNote(getSupabase(), reviewId, input)
export const sharedReviewNoteUpdate = (id: string, input: CoachNoteInput) => sharedReviews.updateCoachNote(getSupabase(), id, input)
export const sharedReviewNoteDelete = (id: string) => sharedReviews.deleteCoachNote(getSupabase(), id)

export const staffNotesList = (groupId: string, playerId: string) => teamOps.listStaffNotes(getSupabase(), groupId, playerId)
export const staffNotesAdd = (groupId: string, playerId: string, body: string) => teamOps.addStaffNote(getSupabase(), groupId, playerId, body)
export const staffNotesDelete = (id: string) => teamOps.deleteStaffNote(getSupabase(), id)

export const reportGetWeekly = (groupId: string, weekStart: string) => report.computeTeamWeeklyReport(getSupabase(), groupId, weekStart)
export const reportGetForEvent = (groupId: string, eventId: string) => report.computeTeamReportForEvent(getSupabase(), groupId, eventId)
export const reportGetForPeriod = (groupId: string, from: string, to: string) => report.computeTeamPeriodReport(getSupabase(), groupId, from, to)
export const reportCreateShare = (groupId: string, groupName: string, r: TeamWeeklyReport) =>
  report.createReportShare(getSupabase(), groupId, groupName, r, getSupabaseUrl())
export const reportRevokeShare = (id: string) => report.revokeReportShare(getSupabase(), id)

export const trialsList = (groupId: string) => trials.listCandidates(getSupabase(), groupId)
export const trialsCreate = (groupId: string, input: NewTrialCandidateInput) => trials.createCandidate(getSupabase(), groupId, input)
export const trialsSetStatus = (id: string, status: TrialStatus) => trials.setCandidateStatus(getSupabase(), id, status)
export const trialsDelete = (id: string) => trials.deleteCandidate(getSupabase(), id)
export const trialsAddEvaluation = (candidateId: string, input: NewTrialEvaluationInput) => trials.addEvaluation(getSupabase(), candidateId, input)
export const trialsAddEvaluations = (candidateId: string, inputs: NewTrialEvaluationInput[]) => trials.addEvaluations(getSupabase(), candidateId, inputs)
export const trialsDeleteEvaluation = (id: string) => trials.deleteEvaluation(getSupabase(), id)

export const scrimsListForGroup = (groupId: string) => scrimsRead.listScrimsForGroup(getSupabase(), groupId)

// ── Micro-review, coach side (src/lib/microReviewCloudCore.ts) ──────────
let microCloudWarned = false
/** Best effort, never throws: signed out or migration not applied → skipped. */
export async function microReviewPushAnswer(input: microReview.PushAnswerInput): Promise<void> {
  try {
    if (!(await getAccessToken())) return
    await microReview.pushAnswer(getSupabase(), await me(), input)
  } catch (err) {
    if (!microCloudWarned) console.warn('[microreview] cloud push skipped:', (err as Error)?.message ?? err)
    microCloudWarned = true
  }
}
export const microReviewCloudPlayerAnswers = (playerId: string) => microReview.listPlayerAnswers(getSupabase(), playerId)
export const microReviewCloudMyVerdicts = async () => microReview.listMyReviewedAnswers(getSupabase(), await me())
export const microReviewCloudSetVerdict = async (input: MicroVerdictInput) => microReview.setVerdict(getSupabase(), await me(), input)
export const teamCodexList = (groupIds: string[]) => microReview.listTeamCodex(getSupabase(), groupIds)
export const teamCodexAdd = (input: TeamCodexRuleInput) => microReview.addTeamCodexRule(getSupabase(), input)
export const teamCodexDelete = (id: string) => microReview.deleteTeamCodexRule(getSupabase(), id)
