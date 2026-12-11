import { onRealtimeEvent, refreshRealtimeGroups } from '../cloud/realtime'
import { availabilityExceptionInput, availabilityRuleInput } from '../availabilityTime'
import { z } from 'zod'
import { validatedHandle } from './validate'
import * as collab from '../cloud/collab'
import { quietWhenSignedOut } from './quietSignedOut'
import { GROUP_LOGO_MAX_BYTES, LOOK_ID } from '../../../src/lib/collabCore'
import { CARD_CHAMPION_ID, CARD_SKIN_LOCALES } from '../../../src/lib/cardSkinsCore'
import { checkRiotAccount } from '../../../src/lib/riotAccountCheck'
import { getAccountByRiotId } from '../riotClient'
import { withRiotPriority } from '../riotPriority'

const uuid = z.string().uuid()
const recordId = z.string().min(1).max(128)
const role = z.enum(['coach', 'manager', 'analyst', 'player'])
const objectiveId = z.string().min(1).max(64)

export function registerCollabHandlers() {
  // 29/11: another member changed the group, its members, roles or looks (Realtime `members`): the cached group list
  // goes before the windows reload it (main listeners run first, cloud/realtime.ts).
  onRealtimeEvent((e) => { if (e.topic === 'members') collab.invalidateGroupsCache() })
  validatedHandle('collab:list-groups', z.tuple([]), () => collab.listMyGroups())
  validatedHandle('collab:verify-my-puuid', z.tuple([]), () => collab.verifyMyPuuidNow())
  // Perf gain 4: status + groups in one call at start-up.
  validatedHandle('collab:bootstrap', z.tuple([]), () => collab.bootstrap())
  validatedHandle('collab:create-group', z.tuple([z.string().trim().min(1).max(80), z.enum(['team', 'coaching'])]),
    (_e, name, kind) => collab.createGroup(name, kind).finally(() => { void refreshRealtimeGroups() }))
  validatedHandle('collab:create-invite', z.tuple([uuid, role, z.number().int().min(1).max(30)]),
    (_e, groupId, r, days) => collab.createInvite(groupId, r, days))
  validatedHandle('collab:join', z.tuple([z.string().trim().toUpperCase().regex(/^[A-Z0-9]{6,16}$/, 'invalid code'), z.string().trim().max(40).nullish()]),
    (_e, code, riotId) => collab.joinGroup(code, riotId ?? null).finally(() => { void refreshRealtimeGroups() }))
  validatedHandle('collab:leave', z.tuple([uuid]), (_e, groupId) => collab.leaveGroup(groupId).finally(() => { void refreshRealtimeGroups() }))
  validatedHandle('collab:delete-group', z.tuple([uuid, z.literal('DELETE')]), (_e, groupId) => collab.deleteGroup(groupId).finally(() => { void refreshRealtimeGroups() }))
  validatedHandle('collab:remove-member', z.tuple([uuid, uuid]), (_e, groupId, userId) => collab.removeMember(groupId, userId))
  validatedHandle('collab:set-captain', z.tuple([uuid, uuid, z.boolean()]), (_e, groupId, userId, isCaptain) => collab.setCaptain(groupId, userId, isCaptain))
  validatedHandle('collab:set-member-role', z.tuple([uuid, uuid, role]), (_e, groupId, userId, r) => collab.setMemberRole(groupId, userId, r))
  // 11/12/2026: the group's invite link (owner / manager, checked by the server). The link goes back to the renderer only.
  validatedHandle('collab:transfer-ownership', z.tuple([uuid, uuid, z.enum(['coach', 'manager', 'analyst', 'player', 'none'])]), (_e, groupId, userId, r) => collab.transferGroupOwnership(groupId, userId, r))
  // #39: the whole list of extra staff roles, at most the three of them, each once.
  validatedHandle('collab:set-member-staff-roles',
    z.tuple([uuid, uuid, z.array(z.enum(['coach', 'manager', 'analyst'])).max(3).refine((a) => new Set(a).size === a.length, 'duplicate role')]),
    (_e, groupId, userId, roles) => collab.setMemberStaffRoles(groupId, userId, roles))
  // An owner who also plays, for themself only (the RPC checks the owner).
  validatedHandle('collab:set-my-also-plays', z.tuple([uuid, z.boolean()]), (_e, groupId, plays) => collab.setMyAlsoPlays(groupId, plays))
  // Lot 25, owner only (the RPCs check): a coach's level, the group's referent manager (null: none).
  validatedHandle('collab:set-member-coach-level', z.tuple([uuid, uuid, z.enum(['head', 'assistant'])]),
    (_e, groupId, userId, level) => collab.setMemberCoachLevel(groupId, userId, level))
  validatedHandle('collab:set-referent-manager', z.tuple([uuid, uuid.nullable()]), (_e, groupId, userId) => collab.setReferentManager(groupId, userId))
  validatedHandle('collab:set-sharing', z.tuple([uuid, z.object({ shareReviews: z.boolean(), shareStats: z.boolean(), shareTeam: z.boolean(), shareWellbeing: z.boolean() })]),
    (_e, groupId, s) => collab.setSharing(groupId, s))

  validatedHandle('collab:player-sessions', z.tuple([uuid]), (_e, playerId) => collab.getPlayerSessions(playerId))
  const lookId = z.string().regex(LOOK_ID)
  validatedHandle('collab:set-my-look', z.tuple([z.object({ iconId: lookId, bannerId: lookId })]), (_e, look) => collab.setMyLook(look))
  validatedHandle('collab:list-member-looks', z.tuple([]), () => collab.listMemberLooks())
  // Team Lobby card: a Data Dragon champion id and a skin number, or null for the default champion.
  const championId = z.string().regex(CARD_CHAMPION_ID)
  validatedHandle('collab:set-my-card-champion',
    z.tuple([z.object({ championId, skinNum: z.number().int().min(0).max(999) }).strict().nullable()]),
    (_e, choice) => collab.setMyCardChampion(choice))
  // 05/12: my Lobby card's look (sanitized again in the core: ids of the app's own art, colours, numbers).
  validatedHandle('collab:set-my-card-look', z.tuple([z.record(z.string().max(32), z.union([z.string().max(40), z.number(), z.null()]))]),
    (_e, look) => collab.setMyCardLook(look as never))
  validatedHandle('collab:list-card-skins', z.tuple([championId, z.enum(CARD_SKIN_LOCALES).optional()]),
    (_e, id, locale) => collab.listCardSkins(id, locale))
  const logoImage = z.object({
    bytes: z.instanceof(Uint8Array).refine((b) => b.byteLength > 0 && b.byteLength <= GROUP_LOGO_MAX_BYTES, 'logo too large'),
    contentType: z.enum(['image/webp', 'image/png', 'image/jpeg']),
  })
  validatedHandle('collab:set-group-logo', z.tuple([uuid, logoImage.nullable()]), (_e, groupId, image) => collab.setGroupLogo(groupId, image))
  validatedHandle('discord:unlink-guild', z.tuple([uuid]), (_e, groupId) => collab.discordUnlinkGuild(groupId))

  validatedHandle('collab:list-comments', z.tuple([recordId, uuid.optional()]),
    (_e, reviewId, playerId) => collab.listComments(reviewId, playerId))
  validatedHandle('collab:my-open-comments', z.tuple([]), () => collab.listMyOpenComments())
  validatedHandle('collab:add-comment', z.tuple([z.object({
    groupId: uuid,
    playerId: uuid.optional(),
    reviewId: recordId,
    gameId: recordId.nullable().optional(),
    parentId: uuid.nullable().optional(),
    videoTimeSec: z.number().int().min(0).max(36000).nullable().optional(),
    body: z.string().trim().min(1).max(4000),
  })]), (_e, c) => collab.addComment(c))
  validatedHandle('collab:resolve-comment', z.tuple([uuid, z.boolean()]), (_e, id, resolved) => collab.setCommentResolved(id, resolved))
  validatedHandle('collab:delete-comment', z.tuple([uuid]), (_e, id) => collab.deleteComment(id))

  validatedHandle('collab:list-assignments', z.tuple([uuid.optional(), z.boolean().optional()]),
    (_e, playerId, onlyOpen) => collab.listAssignments(playerId, onlyOpen ?? true))
  validatedHandle('collab:assign-objective', z.tuple([z.object({
    groupId: uuid,
    playerId: uuid,
    objectiveIds: z.array(objectiveId).min(1).max(3),
    // 03/12: a written objective (stored as objective_ids ['custom'] + custom_label).
    customLabel: z.string().trim().min(3).max(120).nullable().optional(),
    kpiIds: z.array(z.string().min(1).max(64)).max(20).optional(),
    note: z.string().max(1000).nullable().optional(),
    dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  })]), (_e, a) => collab.assignObjective(a))
  validatedHandle('collab:set-assignment-status', z.tuple([uuid, z.enum(['open', 'done', 'dismissed'])]),
    (_e, id, status) => collab.setAssignmentStatus(id, status))

  validatedHandle('collab:staff-dashboard', z.tuple([uuid]), (_e, groupId) => collab.getStaffDashboard(groupId))

  const fundamentalId = z.string().min(1).max(64)
  const axisInput = z.object({ fundamentalId, targetText: z.string().trim().min(1).max(500), position: z.union([z.literal(1), z.literal(2), z.literal(3)]) })
  const axisStatus = z.enum(['active', 'done', 'dropped'])

  validatedHandle('devplan:get-mine', z.tuple([uuid]), (_e, groupId) => collab.devPlanGetMine(groupId))
  validatedHandle('devplan:get-for-player', z.tuple([uuid, uuid]), (_e, groupId, playerId) => collab.devPlanGetForPlayer(groupId, playerId))
  const devPlanDateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
  const devPlanPeriod = z.object({ periodStart: devPlanDateOnly.nullable().optional(), periodEnd: devPlanDateOnly.nullable().optional() }).optional()
  validatedHandle('devplan:create', z.tuple([uuid, uuid, z.string().trim().min(1).max(80), z.array(axisInput).min(1).max(3), devPlanPeriod]),
    (_e, groupId, playerId, title, axes, period) => collab.devPlanCreate(groupId, playerId, title, axes, period))
  validatedHandle('devplan:set-axis-status', z.tuple([uuid, axisStatus]), (_e, axisId, status) => collab.devPlanSetAxisStatus(axisId, status))
  validatedHandle('devplan:add-axis', z.tuple([uuid, axisInput]), (_e, planId, axis) => collab.devPlanAddAxis(planId, axis))
  validatedHandle('devplan:delete-axis', z.tuple([uuid]), (_e, axisId) => collab.devPlanDeleteAxis(axisId))
  validatedHandle('devplan:add-checkin', z.tuple([uuid, z.string().trim().min(1).max(4000)]), (_e, planId, note) => collab.devPlanAddCheckin(planId, note))
  validatedHandle('devplan:set-progress', z.tuple([uuid, z.object({
    playerMarkedDone: z.boolean().optional(),
    playerNote: z.string().max(1000).nullable().optional(),
  })]), (_e, axisId, input) => collab.devPlanSetProgress(axisId, input))

  // offset: true — Supabase returns timestamptz as "…+00:00", and editing an event sends that value back
  // (meeting start, 28/11: "Invalid datetime" on calendar:update-event).
  const isoDate = z.string().datetime({ offset: true })
  const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
  const eventKind = z.enum(['tournament', 'team_review', 'one_on_one', 'soloq_block', 'rest', 'other', 'scrim', 'flex', 'meeting', 'warmup_draft'])
  const oneOnOneKind = z.enum(['coaching', 'interview'])
  const attendeeScope = z.enum(['whole_team', 'all_players', 'all_staff', 'custom'])
  const eventInput = z.object({
    kind: eventKind, title: z.string().trim().min(1).max(120), startsAt: isoDate, endsAt: isoDate, notes: z.string().max(2000).nullable().optional(),
    linkedScrimId: uuid.nullable().optional(), attendeeScope: attendeeScope.optional(), attendeeUserIds: z.array(uuid).max(50).optional(),
    // Lot 25: on a 1:1 only.
    oneOnOneKind: oneOnOneKind.nullable().optional(),
  })

  validatedHandle('calendar:list-events', z.tuple([uuid, isoDate, isoDate]), (_e, groupId, from, to) => collab.calendarListEvents(groupId, from, to))
  validatedHandle('calendar:get-event', z.tuple([uuid]), (_e, id) => collab.calendarGetEvent(id))
  validatedHandle('calendar:create-event', z.tuple([uuid, eventInput]), (_e, groupId, input) => collab.calendarCreateEvent(groupId, input))
  validatedHandle('calendar:update-event', z.tuple([uuid, eventInput]), (_e, id, input) => collab.calendarUpdateEvent(id, input))
  validatedHandle('calendar:delete-event', z.tuple([uuid]), (_e, id) => collab.calendarDeleteEvent(id))
  validatedHandle('calendar:respond', z.tuple([uuid, z.enum(['confirmed', 'declined']), z.string().trim().max(300).nullable().optional()]),
    (_e, eventId, status, note) => collab.calendarRespond(eventId, status, note))

  // #49: matches planned from the Planning. The RPCs check the rights and the values again.
  const opponentRole = z.enum(['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT'])
  const matchEventInput = z.object({
    id: uuid.optional(), kind: z.enum(['scrim', 'tournament']), title: z.string().trim().min(1).max(120), startsAt: isoDate, endsAt: isoDate,
    notes: z.string().max(2000).nullable().optional(), attendeeScope: attendeeScope.optional(), attendeeUserIds: z.array(uuid).max(50).optional(),
  }).strict()
  const matchInput = z.object({
    boFormat: z.enum(['bo1', 'bo3', 'bo5']).nullable().optional(),
    opponent: z.object({
      name: z.string().trim().min(1).max(80), tag: z.string().trim().max(16).nullable().optional(),
      opggUrl: z.string().trim().url().startsWith('https://').max(1000).nullable().optional(),
      players: z.array(z.object({ role: opponentRole, riotId: z.string().trim().max(64).nullable().optional(), region: z.string().trim().max(16).nullable().optional() }).strict())
        .max(5).refine((a) => new Set(a.map((p) => p.role)).size === a.length, 'one player per role').optional(),
    }).strict().nullable().optional(),
  }).strict()
  const matchDetailPatch = z.object({
    prepNotes: z.string().max(8000).nullable().optional(), reviewNotes: z.string().max(8000).nullable().optional(),
    checklist: z.array(z.object({ label: z.string().trim().min(1).max(200), done: z.boolean() }).strict()).max(50).optional(),
    draftIds: z.array(z.string().min(1).max(128)).max(10).optional(), status: z.enum(['planned', 'done', 'cancelled']).optional(),
    opponentRoles: z.array(z.object({ riotId: z.string().trim().min(3).max(64).includes('#'), role: opponentRole }).strict()).max(5)
      .refine((a) => new Set(a.map((x) => x.role)).size === a.length, 'one player per role').optional(),
  }).strict()
  validatedHandle('calendar:save-match-event', z.tuple([uuid, matchEventInput, matchInput]),
    (_e, groupId, event, match) => collab.calendarSaveMatchEvent(groupId, event, match))
  validatedHandle('calendar:get-match-event', z.tuple([uuid]), (_e, id) => collab.calendarGetMatchEvent(id))
  validatedHandle('calendar:update-match-detail', z.tuple([uuid, matchDetailPatch]), (_e, scrimId, patch) => collab.calendarUpdateMatchDetail(scrimId, patch))
  // Drafter lot 4: « Lancer la draft ». The options are the RPC's, the server checks them again.
  const draftLaunchInput = z.object({
    eventId: uuid,
    options: z.object({
      format: z.enum(['bo1', 'bo3', 'bo5', 'libre']), games: z.number().int().min(1).max(7).optional(),
      fearless: z.enum(['complet', 'souple', 'aucun']), timerSec: z.number().int().min(20).max(60).nullable(),
      penaltiesProposed: z.boolean(), sideAGame1: z.enum(['blue', 'red']), teamBName: z.string().trim().min(1).max(40),
    }).strict(),
    champions: z.array(z.string().regex(/^[A-Za-z0-9]{1,32}$/)).min(150).max(250),
    ddragonVersion: z.string().regex(/^[0-9]{1,3}(\.[0-9]{1,3}){1,2}$/),
  }).strict()
  validatedHandle('draft:launch', z.tuple([draftLaunchInput]), (_e, input) => collab.draftLaunch(input))
  validatedHandle('draft:event-link', z.tuple([uuid]), (_e, id) => collab.draftEventLink(id))
  validatedHandle('draft:ensure-event-link', z.tuple([uuid]), (_e, id) => collab.draftEnsureEventLink(id))
  validatedHandle('calendar:list-known-opponents', z.tuple([uuid]), (_e, groupId) => collab.calendarListKnownOpponents(groupId))
  // "✓ trouvé" / "Introuvable" next to an opponent's Riot ID in the Scrim pop-up: account-v1 at interactive
  // priority (an open screen waits for it). 404 / 400 → { exists: false }, anything else is thrown.
  validatedHandle('riot:account-exists',
    z.tuple([z.string().trim().min(1).max(64), z.enum(['BR1', 'LA1', 'LA2', 'NA1', 'OC1', 'PH2', 'SG2', 'TH2', 'TW2', 'VN2', 'JP1', 'KR', 'EUN1', 'EUW1', 'RU', 'TR1'])]),
    (_e, riotId, region) => withRiotPriority('interactive', () => checkRiotAccount(getAccountByRiotId, riotId, region)))

  const eventRequestInput = z.object({
    eventName: z.string().trim().min(1).max(120), peopleConcerned: z.array(z.string().trim().min(1).max(80)).max(30),
    preferredStart: isoDate.nullable().optional(), preferredEnd: isoDate.nullable().optional(),
    // Lot 25 (the server checks the members and the 1:1's 2 people).
    kind: eventKind.nullable().optional(), oneOnOneKind: oneOnOneKind.nullable().optional(),
    attendeeUserIds: z.array(uuid).max(20).optional(), notes: z.string().max(2000).nullable().optional(),
  })
  const scheduleInput = z.object({
    kind: eventKind, oneOnOneKind: oneOnOneKind.nullable().optional(), title: z.string().trim().min(1).max(120),
    startsAt: isoDate, endsAt: isoDate, notes: z.string().max(2000).nullable().optional(),
    attendeeScope: attendeeScope.optional(), attendeeUserIds: z.array(uuid).max(50),
  })
  validatedHandle('calendar:create-request', z.tuple([uuid, eventRequestInput]), (_e, groupId, input) => collab.calendarCreateRequest(groupId, input))
  validatedHandle('calendar:list-requests', z.tuple([uuid]), (_e, groupId) => collab.calendarListRequests(groupId))
  validatedHandle('calendar:set-request-status', z.tuple([uuid, z.enum(['accepted', 'declined'])]), (_e, id, status) => collab.calendarSetRequestStatus(id, status))
  validatedHandle('calendar:delete-request', z.tuple([uuid]), (_e, id) => collab.calendarDeleteRequest(id))
  validatedHandle('calendar:schedule-request', z.tuple([uuid, scheduleInput]), (_e, id, event) => collab.calendarScheduleRequest(id, event))
  validatedHandle('calendar:decline-request', z.tuple([uuid, z.string().max(300).nullable().optional()]), (_e, id, reason) => collab.calendarDeclineRequest(id, reason))
  validatedHandle('calendar:cancel-request', z.tuple([uuid]), (_e, id) => collab.calendarCancelRequest(id))

  // "24:00" accepted as an end time only (21/11/2026, electron/main/availabilityTime.ts).
  const ruleInput = availabilityRuleInput
  validatedHandle('availability:list-rules', z.tuple([uuid]), (_e, groupId) => collab.availabilityListRules(groupId))
  validatedHandle('availability:set-rule', z.tuple([uuid, ruleInput]), (_e, groupId, input) => collab.availabilitySetRule(groupId, input))
  validatedHandle('availability:delete-rule', z.tuple([uuid]), (_e, id) => collab.availabilityDeleteRule(id))

  const exceptionInput = availabilityExceptionInput
  validatedHandle('availability:list-exceptions', z.tuple([uuid, dateOnly, dateOnly]), (_e, groupId, from, to) => collab.availabilityListExceptions(groupId, from, to))
  validatedHandle('availability:set-exception', z.tuple([uuid, exceptionInput]), (_e, groupId, input) => collab.availabilitySetException(groupId, input))
  validatedHandle('availability:delete-exception', z.tuple([uuid]), (_e, id) => collab.availabilityDeleteException(id))

  validatedHandle('calendar:get-subscription', z.tuple([uuid]), (_e, groupId) => collab.calendarGetSubscription(groupId))
  validatedHandle('calendar:create-subscription', z.tuple([uuid]), (_e, groupId) => collab.calendarCreateSubscription(groupId))
  validatedHandle('calendar:revoke-subscription', z.tuple([uuid]), (_e, id) => collab.calendarRevokeSubscription(id))

  const discussionSubjectType = z.enum(['scrim', 'draft'])
  validatedHandle('discussion:list', z.tuple([discussionSubjectType, uuid]), (_e, subjectType, subjectId) => collab.discussionList(subjectType, subjectId))
  validatedHandle('discussion:add', z.tuple([uuid, discussionSubjectType, uuid, z.string().trim().min(1).max(2000)]),
    (_e, groupId, subjectType, subjectId, body) => collab.discussionAdd(groupId, subjectType, subjectId, body))
  validatedHandle('discussion:delete', z.tuple([uuid]), (_e, id) => collab.discussionDelete(id))

  const vodUrl = z.string().trim().url().max(500)
  const teamTag = z.enum(['rotation', 'objective_setup', 'communication', 'other'])
  const sessionInput = z.object({ scrimId: uuid.nullable().optional(), title: z.string().trim().min(1).max(120), vodUrl })
  const commentInput = z.object({ videoTimeSec: z.number().int().min(0).max(36000).nullable().optional(), teamTag: teamTag.nullable().optional(), body: z.string().trim().min(1).max(2000) })
  const assignmentInput = z.object({ playerId: uuid, rangeStartSec: z.number().int().min(0), rangeEndSec: z.number().int().min(0) })
  const assignmentStatus = z.enum(['pending', 'done'])

  validatedHandle('vodreview:list-sessions', z.tuple([uuid]), (_e, groupId) => collab.vodReviewListSessions(groupId))
  validatedHandle('vodreview:create-session', z.tuple([uuid, sessionInput]), (_e, groupId, input) => collab.vodReviewCreateSession(groupId, input))
  validatedHandle('vodreview:delete-session', z.tuple([uuid]), (_e, id) => collab.vodReviewDeleteSession(id))
  validatedHandle('vodreview:add-comment', z.tuple([uuid, commentInput]), (_e, sessionId, input) => collab.vodReviewAddComment(sessionId, input))
  validatedHandle('vodreview:delete-comment', z.tuple([uuid]), (_e, id) => collab.vodReviewDeleteComment(id))
  validatedHandle('vodreview:add-action-item', z.tuple([uuid, z.string().trim().min(1).max(500)]), (_e, sessionId, text) => collab.vodReviewAddActionItem(sessionId, text))
  validatedHandle('vodreview:set-action-item-done', z.tuple([uuid, z.boolean()]), (_e, id, done) => collab.vodReviewSetActionItemDone(id, done))
  validatedHandle('vodreview:delete-action-item', z.tuple([uuid]), (_e, id) => collab.vodReviewDeleteActionItem(id))
  validatedHandle('vodreview:set-assignment', z.tuple([uuid, assignmentInput]), (_e, sessionId, input) => collab.vodReviewSetAssignment(sessionId, input))
  validatedHandle('vodreview:set-assignment-status', z.tuple([uuid, assignmentStatus]), (_e, id, status) => collab.vodReviewSetAssignmentStatus(id, status))
  validatedHandle('vodreview:delete-assignment', z.tuple([uuid]), (_e, id) => collab.vodReviewDeleteAssignment(id))

  // Micro-review, coach side (docs/PLAN_MICRO_REVIEW.md)
  const slug = z.string().min(1).max(64).regex(/^[a-z0-9-]+$/)
  validatedHandle('microreview-cloud:player-answers', z.tuple([uuid]), (_e, playerId) => collab.microReviewCloudPlayerAnswers(playerId))
  // 30/11/2026: signed out = no coach verdicts (quietSignedOut.ts).
  validatedHandle('microreview-cloud:my-verdicts', z.tuple([]), quietWhenSignedOut(() => collab.microReviewCloudMyVerdicts(), () => []))
  validatedHandle('microreview-cloud:set-verdict', z.tuple([z.object({
    answerId: uuid,
    groupId: uuid,
    status: z.enum(['validated', 'corrected']),
    correctedOutcome: z.enum(['mistake', 'justified']).nullable().optional(),
    correctedTag: slug.nullable().optional(),
    note: z.string().trim().max(1000).nullable().optional(),
  })]), (_e, v) => collab.microReviewCloudSetVerdict(v))
  validatedHandle('team-codex:list', z.tuple([z.array(uuid).max(20)]), (_e, groupIds) => collab.teamCodexList(groupIds))
  validatedHandle('team-codex:add', z.tuple([z.object({
    groupId: uuid,
    role: z.enum(['any', 'TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY']),
    mistakeSlug: slug,
    phase: z.enum(['any', 'early', 'mid', 'late']),
    fundamentalId: z.string().min(1).max(64),
    radarAxis: z.string().max(16).optional(),
    headline: z.string().trim().min(1).max(140),
    tacticalRule: z.string().trim().min(1).max(1000),
    drillObjective: z.string().trim().min(1).max(300),
    videoRef: z.string().trim().max(500).nullable().optional(),
  })]), (_e, r) => collab.teamCodexAdd(r))
  validatedHandle('team-codex:delete', z.tuple([uuid]), (_e, id) => collab.teamCodexDelete(id))

  const checkinInput = z.object({
    // 07/12: 0-5 (0 = au plus bas).
    energy: z.number().int().min(0).max(5), mood: z.number().int().min(0).max(5), sleep: z.number().int().min(0).max(5),
    note: z.string().max(500).nullable().optional(),
  })
  validatedHandle('wellbeing:add-checkin', z.tuple([checkinInput]), (_e, input) => collab.wellbeingAddCheckin(input))
  validatedHandle('wellbeing:scale-min', z.tuple([]), quietWhenSignedOut(() => collab.wellbeingScaleMin(), () => 1 as const))
  validatedHandle('wellbeing:list-mine', z.tuple([z.number().int().min(1).max(200).optional()]), (_e, limit) => collab.wellbeingListMine(limit))
  validatedHandle('wellbeing:list-for-group', z.tuple([z.array(uuid).max(50)]), (_e, playerIds) => collab.wellbeingListForGroup(playerIds))
  validatedHandle('wellbeing:get-load-threshold', z.tuple([uuid]), (_e, groupId) => collab.wellbeingGetLoadThreshold(groupId))
  validatedHandle('wellbeing:set-load-threshold', z.tuple([uuid, z.number().int().min(1).max(100)]), (_e, groupId, hours) => collab.wellbeingSetLoadThreshold(groupId, hours))
  // Consent to wellbeing check-ins (legal texts v0.3): withdrawing deletes them server side.
  // 30/11/2026: signed out = no consent given (the check-in is not offered).
  validatedHandle('wellbeing:consent-get', z.tuple([]), quietWhenSignedOut(() => collab.wellbeingConsentGet(), () => ({ status: 'none' as const, version: null, grantedAt: null, withdrawnAt: null })))
  validatedHandle('wellbeing:consent-set', z.tuple([z.boolean(), z.literal('v0.3')]), (_e, granted, version) => collab.wellbeingConsentSet(granted, version))
  // 07/12: alerts on the Planning (migration 20261207120000).
  validatedHandle('wellbeing:event-alerts', z.tuple([uuid]), quietWhenSignedOut((_e, groupId: string) => collab.wellbeingEventAlerts(groupId), () => []))
  validatedHandle('wellbeing:my-recovery-checks', z.tuple([]), quietWhenSignedOut(() => collab.wellbeingMyRecoveryChecks(), () => []))
  validatedHandle('wellbeing:answer-recovery', z.tuple([uuid, z.enum(['yes', 'no', 'unsure'])]), (_e, alertId, answer) => collab.wellbeingAnswerRecovery(alertId, answer))
  validatedHandle('wellbeing:keep-scrim', z.tuple([uuid]), (_e, alertId) => collab.wellbeingKeepScrim(alertId))


  const taskInput = z.object({ title: z.string().trim().min(1).max(200), assigneeId: uuid.nullable().optional(), dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional() })
  const taskStatus = z.enum(['open', 'done'])
  validatedHandle('tasks:list', z.tuple([uuid]), (_e, groupId) => collab.tasksList(groupId))
  validatedHandle('tasks:create', z.tuple([uuid, taskInput]), (_e, groupId, input) => collab.tasksCreate(groupId, input))
  validatedHandle('tasks:set-status', z.tuple([uuid, taskStatus]), (_e, id, status) => collab.tasksSetStatus(id, status))
  validatedHandle('tasks:delete', z.tuple([uuid]), (_e, id) => collab.tasksDelete(id))
  // 05/12: POV / review requests and the task opening mark (migration 20261205170000).
  const matchId = z.string().regex(/^[A-Z0-9]{2,6}_[0-9]{4,20}$/)
  validatedHandle('tasks:request-pov', z.tuple([uuid, uuid, z.object({ matchId, label: z.string().min(1).max(120) }).strict()]),
    (_e, groupId, playerId, req) => collab.tasksRequestPov(groupId, playerId, req))
  validatedHandle('tasks:request-review', z.tuple([uuid, z.object({ matchId, label: z.string().max(120), message: z.string().min(1).max(2000) }).strict()]),
    (_e, groupId, req) => collab.tasksRequestReview(groupId, req))
  validatedHandle('tasks:mark-opened', z.tuple([uuid]), (_e, id) => collab.tasksMarkOpened(id))
  validatedHandle('game-vods:list', z.tuple([uuid, z.array(matchId).max(200)]), (_e, playerId, ids) => collab.gameVodLinks(playerId, ids))
  // 10/12: « Envoyer au coach » (migration 20261210214500): the server checks the same limits.
  const sharedNote = z.object({ time: z.string().max(12), note: z.string().trim().min(1).max(2000), sec: z.number().min(0).max(86400).optional(), kind: z.enum(['moment', 'mistake']).optional() }).strict()
  const sharedMeta = z.object({
    champion: z.string().max(40).optional(), opponentChampion: z.string().max(40).optional(), role: z.string().max(20).optional(), win: z.boolean().optional(),
    kills: z.number().int().min(0).max(999).optional(), deaths: z.number().int().min(0).max(999).optional(), assists: z.number().int().min(0).max(999).optional(),
    durationSec: z.number().min(0).max(86400).optional(), gameEndAt: z.string().max(40).optional(),
  }).strict()
  const sharedSource = z.enum(['external', 'game'])
  const localRef = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/)
  validatedHandle('shared-reviews:send', z.tuple([z.object({
    groupId: uuid, taskId: uuid.nullable(), source: sharedSource, localRef, title: z.string().trim().min(1).max(200),
    youtubeVideoId: z.string().regex(/^[A-Za-z0-9_-]{11}$/), videoStart: z.number().int().min(0).max(86400).nullable(),
    notes: z.array(sharedNote).max(300), analysis: z.string().max(8000), matchId: matchId.nullable(), meta: sharedMeta.nullable(),
  }).strict()]), (_e, input) => collab.sharedReviewSend(input))
  validatedHandle('shared-reviews:list', z.tuple([uuid]), quietWhenSignedOut((_e, groupId: string) => collab.sharedReviewsList(groupId), () => []))
  validatedHandle('shared-reviews:mine', z.tuple([sharedSource, localRef]), quietWhenSignedOut((_e, source: 'external' | 'game', ref: string) => collab.sharedReviewsMine(source, ref), () => []))
  validatedHandle('shared-reviews:unshare', z.tuple([uuid]), (_e, id) => collab.sharedReviewUnshare(id))
  const coachNote = z.object({ sec: z.number().min(0).max(86400), kind: z.enum(['moment', 'mistake']).nullable(), note: z.string().trim().min(1).max(2000) }).strict()
  validatedHandle('shared-reviews:notes', z.tuple([z.array(uuid).max(200)]), quietWhenSignedOut((_e, ids: string[]) => collab.sharedReviewNotes(ids), () => []))
  validatedHandle('shared-reviews:note-add', z.tuple([uuid, coachNote]), (_e, reviewId, input) => collab.sharedReviewNoteAdd(reviewId, input))
  validatedHandle('shared-reviews:note-update', z.tuple([uuid, coachNote]), (_e, id, input) => collab.sharedReviewNoteUpdate(id, input))
  validatedHandle('shared-reviews:note-delete', z.tuple([uuid]), (_e, id) => collab.sharedReviewNoteDelete(id))

  validatedHandle('staffnotes:list', z.tuple([uuid, uuid]), (_e, groupId, playerId) => collab.staffNotesList(groupId, playerId))
  validatedHandle('staffnotes:add', z.tuple([uuid, uuid, z.string().trim().min(1).max(4000)]), (_e, groupId, playerId, body) => collab.staffNotesAdd(groupId, playerId, body))
  validatedHandle('staffnotes:delete', z.tuple([uuid]), (_e, id) => collab.staffNotesDelete(id))

  validatedHandle('report:get-weekly', z.tuple([uuid, dateOnly]), (_e, groupId, weekStart) => collab.reportGetWeekly(groupId, weekStart))
  validatedHandle('report:get-for-event', z.tuple([uuid, uuid]), (_e, groupId, eventId) => collab.reportGetForEvent(groupId, eventId))
  validatedHandle('report:get-for-period', z.tuple([uuid, z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]), (_e, groupId, from, to) => collab.reportGetForPeriod(groupId, from, to))

  const mistakeTrend = z.object({ label: z.string(), thisWeek: z.number(), lastWeek: z.number(), direction: z.enum(['up', 'down', 'flat']) })
  const playerWeeklyReport = z.object({
    playerId: z.string(), displayName: z.string(), gamesPlayed: z.number(), winrate: z.number().nullable(),
    reviewsDone: z.number(), reviewsPending: z.number(), mistakeTrends: z.array(mistakeTrend),
    objectivesAssigned: z.number(), objectivesCompleted: z.number(),
    experimentVerdicts: z.array(z.object({ problemId: z.string(), verdict: z.string().nullable() })),
  })
  const teamWeeklyReport = z.object({
    groupId: z.string(), weekStart: z.string(), weekEnd: z.string(),
    players: z.array(playerWeeklyReport), totalGames: z.number(), avgWinrate: z.number().nullable(),
  })
  validatedHandle('report:create-share', z.tuple([uuid, z.string().trim().min(1).max(80), teamWeeklyReport]),
    (_e, groupId, groupName, r) => collab.reportCreateShare(groupId, groupName, r))
  validatedHandle('report:revoke-share', z.tuple([uuid]), (_e, id) => collab.reportRevokeShare(id))

  const trialRole = z.enum(['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT'])
  // 29/11 (tryouts): 'invited', and a candidate can point at a guest player (tryouts.ipc.ts holds the new handlers).
  const trialStatus = z.enum(['invited', 'trialing', 'kept', 'rejected'])
  const candidateInput = z.object({
    displayName: z.string().trim().min(1).max(64), role: trialRole,
    periodStart: dateOnly.nullable().optional(), periodEnd: dateOnly.nullable().optional(), notes: z.string().max(4000).nullable().optional(),
    status: trialStatus.optional(), guestId: uuid.nullable().optional(),
  })
  const evaluationInput = z.object({ criterion: z.string().trim().min(1).max(80), score: z.number().int().min(1).max(5), note: z.string().max(1000).nullable().optional() })

  validatedHandle('trials:list', z.tuple([uuid]), (_e, groupId) => collab.trialsList(groupId))
  validatedHandle('trials:create', z.tuple([uuid, candidateInput]), (_e, groupId, input) => collab.trialsCreate(groupId, input))
  validatedHandle('trials:set-status', z.tuple([uuid, trialStatus]), (_e, id, status) => collab.trialsSetStatus(id, status))
  validatedHandle('trials:delete', z.tuple([uuid]), (_e, id) => collab.trialsDelete(id))
  validatedHandle('trials:add-evaluation', z.tuple([uuid, evaluationInput]), (_e, candidateId, input) => collab.trialsAddEvaluation(candidateId, input))
  validatedHandle('trials:add-evaluations', z.tuple([uuid, z.array(evaluationInput).max(60)]), (_e, candidateId, inputs) => collab.trialsAddEvaluations(candidateId, inputs))
  validatedHandle('trials:delete-evaluation', z.tuple([uuid]), (_e, id) => collab.trialsDeleteEvaluation(id))

  validatedHandle('scrims:list-for-group', z.tuple([uuid]), (_e, groupId) => collab.scrimsListForGroup(groupId))
}
