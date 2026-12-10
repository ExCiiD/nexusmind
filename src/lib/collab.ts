/** Renderer-side mirror of electron/main/cloud/collab.ts types. */
import type { PlayerDashboardRow } from './staffDashboard'
import type { DevPlanApi } from './devPlan'
import type { CardChampion, CardSkin, CardSkinLocale } from './cardSkinsCore'
export type { CardChampion, CardSkin, CardSkinLocale } from './cardSkinsCore'

export type GroupRole = 'owner' | 'coach' | 'manager' | 'analyst' | 'player'
/** #39: the staff roles a member may hold on top of their main role (group_members.staff_roles). */
export type StaffRole = 'coach' | 'manager' | 'analyst'

/**
 * Lot 25 (04/12/2026): a coach's level. 'head' has the coach's rights of before; 'assistant' sees Management but only
 * changes Tasks and Trials (no event: he asks for one). A coach without a level is a head coach.
 */
export type CoachLevel = 'head' | 'assistant'
export type GroupKind = 'team' | 'coaching'
/** #38: the server's check of a member's declared Riot ID (verify-member-puuid). */
export type PuuidStatus = 'verified' | 'not_found' | 'conflict'

export interface GroupMember {
  userId: string
  role: GroupRole
  /** Session-management rights (set objectives, run the review flow) on top
   *  of whatever `role` already grants — owner-settable only, see
   *  `src/lib/permissions.ts`. */
  isCaptain: boolean
  displayName: string | null
  riotId: string | null
  /**
   * #38: the member's Riot puuid, the stable key (a Riot ID changes on a rename). null when the member never
   * published it; absent before the member_puuid migration.
   */
  puuid?: string | null
  /**
   * #38: where the server's check of the member's Riot ID stands. 'conflict' = another member of the group already
   * holds that puuid (two members claim the same player): show it to the staff. null = not verified yet.
   */
  puuidStatus?: PuuidStatus | null
  /**
   * #39: staff roles held on top of `role` (a player who also coaches: role 'player', staffRoles ['coach']).
   * Set by the owner only. Never contains `role` itself, always empty for the owner. Absent before the
   * member_staff_roles migration. Rights go through src/lib/permissions.ts, which reads both.
   */
  staffRoles?: StaffRole[]
  /**
   * An owner who also plays (group_members.also_plays, set by each owner for themself): in the team's roster like a
   * player, and like a player-staff never reads teammates' shared wellbeing. Only ever true for an owner. Absent
   * before the member_staff_roles migration. "Does this member play?" goes through `playsInGroup` (permissions.ts).
   */
  alsoPlays?: boolean
  /** Lot 25: the coach's level, null when not a coach. Absent before the planning_staff_roles migration. */
  coachLevel?: CoachLevel | null
  joinedAt: string
}

/** The profile icon and banner a group member picked on their Profile page
 *  (ids from src/lib/profile.ts), shown on the roster's player cards. */
export interface MemberLook {
  userId: string
  riotId: string | null
  iconId: string | null
  bannerId: string | null
  /** Team Lobby card: the champion and skin the member picked (20261120080011_member_card_champion), null for the
   *  card's default champion. Absent on a build or a database without it. */
  card?: CardChampion | null
  /** 05/12: the Lobby card's look the member picked (background, liseré, tint…), sanitized; null when never shared. */
  cardLook?: import('./cardLookCore').CardLook | null
}

export interface GroupSharing {
  shareReviews: boolean
  shareStats: boolean
  /** Defaults to false since S19-17: team data is shared with the staff only when turned on. */
  shareTeam: boolean
  /** Like shareTeam, this defaults to false — wellbeing is opt-in. */
  shareWellbeing: boolean
}

export interface Group {
  id: string
  name: string
  kind: GroupKind
  myRole: GroupRole
  /** #39: my staff roles on top of `myRole` (see GroupMember.staffRoles). Absent before the migration. */
  myStaffRoles?: StaffRole[]
  /** Whether I, as an owner, also play (see GroupMember.alsoPlays). Absent before the migration. */
  myAlsoPlays?: boolean
  /** Lot 25: my coach level (see GroupMember.coachLevel). Absent before the migration. */
  myCoachLevel?: CoachLevel | null
  /**
   * Lot 25: the group's referent manager (user id): preselected for an interview, writes the Coaching page. One per
   * group, set by the owner. Null without one; absent before the migration. Rights still check they are a manager.
   */
  referentManager?: string | null
  members: GroupMember[]
  sharing: GroupSharing
  /** The team's logo (public URL in the group-logos bucket), set by the
   *  group's management from Coaching → Groupes. Null without one. */
  logoUrl?: string | null
}

/** A logo image ready to upload: the app sends a 256 px WebP. */
export interface GroupLogoImage {
  bytes: Uint8Array
  contentType: 'image/webp' | 'image/png' | 'image/jpeg'
}

export interface ReviewComment {
  id: string
  groupId: string
  playerId: string
  reviewId: string
  gameId: string | null
  authorId: string | null // null once the author deleted their account (S19-16 / #33)
  parentId: string | null
  videoTimeSec: number | null
  body: string
  resolved: boolean
  createdAt: string
}

export interface AssignedObjective {
  id: string
  groupId: string
  playerId: string
  assignedBy: string | null // null once the author deleted their account (S19-16 / #33)
  /** Fundamentals ids, or exactly ['custom'] for an objective the coach wrote (then customLabel holds it). */
  objectiveIds: string[]
  /** 03/12: the objective the coach wrote (3-120 characters), null when picked from the list. */
  customLabel: string | null
  kpiIds: string[]
  note: string | null
  dueDate: string | null
  status: 'open' | 'done' | 'dismissed'
  createdAt: string
}

/** objectiveIds of an objective the coach wrote (assigned_objectives.custom_label). */
export const CUSTOM_OBJECTIVE_ID = 'custom'

export interface PlayerReviewView {
  id: string
  freeText: string | null
  kpiScores: Record<string, number>
  timelineNotes: Array<{ time: string; note: string }>
  objectiveRespected: boolean | null
}

export interface PlayerGameView {
  id: string
  matchId: string
  champion: string
  role: string | null
  win: boolean
  kills: number
  deaths: number
  assists: number
  gameEndAt: number | string | null
  review: PlayerReviewView | null
}

export interface PlayerSessionView {
  id: string
  date: number | string | null
  objectiveIds: string[]
  status: string | null
  sessionConclusion: string | null
  games: PlayerGameView[]
  /** The container of the games played outside any session (beta.15): show it as "Hors session", no objective. */
  offSession?: boolean
}

export interface CollabApi extends DevPlanApi {
  collabListGroups: () => Promise<Group[]>
  collabCreateGroup: (name: string, kind: GroupKind) => Promise<string>
  collabCreateInvite: (groupId: string, role: Exclude<GroupRole, 'owner'>, days: number) => Promise<string>
  /** `riotId` ("Name#TAG") only where the app has no Riot account of its
   *  own (the web); joining needs one either way. */
  collabJoin: (code: string, riotId?: string | null) => Promise<string>
  collabLeave: (groupId: string) => Promise<void>
  collabDeleteGroup: (groupId: string, confirm: 'DELETE') => Promise<void>
  collabRemoveMember: (groupId: string, userId: string) => Promise<void>
  /** Owner-only; see src/lib/permissions.ts for what the flag grants. */
  collabSetCaptain: (groupId: string, userId: string, isCaptain: boolean) => Promise<void>
  /** Owner-only; the owner's own role never changes from here. */
  collabSetMemberRole: (groupId: string, userId: string, role: Exclude<GroupRole, 'owner'>) => Promise<void>
  /** 10/12/2026: makes a member the owner; I step down to `myNewRole` ('none': I leave the group). */
  collabTransferOwnership?: (groupId: string, userId: string, myNewRole: HandoverRole) => Promise<void>
  /** 10/12/2026 (Cyber IP1): the team-pack groups whose creator keeps staff access. */
  collabMyTeamPackGroups?: () => Promise<TeamPackGroup[]>
  /**
   * #39, owner only: sets a member's whole list of extra staff roles ([] clears it) and returns it as stored
   * (sorted, without the member's main role). Notifies the member, and the group when a role is added.
   * Errors: FORBIDDEN (not the owner), INVALID_ROLE, OWNER_HAS_ALL_ROLES, NOT_FOUND.
   */
  collabSetMemberStaffRoles?: (groupId: string, userId: string, roles: StaffRole[]) => Promise<StaffRole[]>
  /**
   * An owner says whether they also play, for themself only, and gets the stored value back. Nobody is notified.
   * Errors: FORBIDDEN (not an owner of the group). Optional: absent on an app or web build without it.
   */
  collabSetMyAlsoPlays?: (groupId: string, plays: boolean) => Promise<boolean>
  /**
   * Lot 25, owner only: a coach's level, head or assistant (the member must be a coach). Errors: FORBIDDEN, NOT_A_COACH,
   * INVALID. Optional: absent on a build without it.
   */
  collabSetMemberCoachLevel?: (groupId: string, userId: string, level: CoachLevel) => Promise<void>
  /** Lot 25, owner only: the group's referent manager (a manager of the group), null for none. Errors: FORBIDDEN, NOT_A_MANAGER. */
  collabSetReferentManager?: (groupId: string, userId: string | null) => Promise<void>
  collabSetSharing: (groupId: string, s: GroupSharing) => Promise<void>
  collabPlayerSessions: (playerId: string) => Promise<PlayerSessionView[]>
  /** Shares my profile icon and banner with my groups; false when signed out or refused. */
  collabSetMyLook: (look: { iconId: string; bannerId: string }) => Promise<boolean>
  /** Looks of everyone in my groups (player cards); empty when signed out. */
  collabListMemberLooks: () => Promise<MemberLook[]>
  /** 03/12/2026: checks my declared Riot ID against Riot now (desktop; the Lobby card's « Vérifier »). */
  collabVerifyMyPuuid?: () => Promise<{ verified: number; conflicts: string[] } | null>
  /**
   * Team Lobby card: shows this champion and skin on my card in all my groups (null: back to the default champion).
   * The screen offers champions of my top and skins from collabListCardSkins only. False when signed out, refused,
   * or before the migration. Optional: absent on an app or web build without it.
   */
  collabSetMyCardChampion?: (choice: CardChampion | null) => Promise<boolean>
  /** 05/12: shares my Lobby card's look on my memberships (the award cards drawn by teammates use it). */
  collabSetMyCardLook?: (look: import('./cardLookCore').CardLook) => Promise<boolean>
  /** The skins of a champion that have a hosted cut-out, base skin first; empty when none or offline. */
  collabListCardSkins?: (championId: string, locale?: CardSkinLocale) => Promise<CardSkin[]>
  /** Management only (owner, coach, manager, captain). Null clears the logo;
   *  returns the new logo's URL. */
  collabSetGroupLogo: (groupId: string, image: GroupLogoImage | null) => Promise<string | null>
  /** #34: unlinks the group's Discord server. Owner, coach or manager of the group only (rejects with FORBIDDEN otherwise). */
  discordUnlinkGuild: (groupId: string) => Promise<{ unlinked: boolean }>
  collabListComments: (reviewId: string, playerId?: string) => Promise<ReviewComment[]>
  collabMyOpenComments: () => Promise<ReviewComment[]>
  collabAddComment: (c: {
    groupId: string; playerId?: string; reviewId: string; gameId?: string | null
    parentId?: string | null; videoTimeSec?: number | null; body: string
  }) => Promise<ReviewComment>
  collabResolveComment: (id: string, resolved: boolean) => Promise<void>
  collabDeleteComment: (id: string) => Promise<void>
  collabListAssignments: (playerId?: string, onlyOpen?: boolean) => Promise<AssignedObjective[]>
  /** 03/12: `customLabel` (3-120 characters) assigns a written objective; objectiveIds is then ignored and stored as ['custom']. */
  collabAssignObjective: (a: {
    groupId: string; playerId: string; objectiveIds: string[]; customLabel?: string | null; kpiIds?: string[]; note?: string | null; dueDate?: string | null
  }) => Promise<AssignedObjective>
  collabSetAssignmentStatus: (id: string, status: AssignedObjective['status']) => Promise<void>
  collabStaffDashboard: (groupId: string) => Promise<PlayerDashboardRow[]>
}

/** 10/12/2026: what the owner becomes after handing the group over ('none': leaves the group). */
export type HandoverRole = Exclude<GroupRole, 'owner'> | 'none'
/** Cyber IP1 (open, the user decides): the role pre-selected for the former owner. One line to switch to 'player' or
 *  'none' (and the default of transfer_group_ownership in 20261210183100). */
export const DEFAULT_HANDOVER_ROLE: HandoverRole = 'analyst'

/** 10/12/2026 (Cyber IP1): a team-pack group I am in whose creator still has staff access (my_team_pack_groups). */
export interface TeamPackGroup {
  groupId: string
  groupName: string
  creatorId: string
  creatorName: string | null
  creatorRole: GroupRole
}

/** Stable error codes thrown by the main process → i18n keys. */
export function collabErrorKey(err: unknown): string {
  const msg = (err as Error)?.message ?? ''
  // #39 adds INVALID_ROLE, OWNER_HAS_ALL_ROLES, NOT_FOUND (set_member_staff_roles).
  for (const code of ['INVITE_INVALID', 'NOT_CONCERNED', 'EVENT_OVER', 'FORBIDDEN', 'TOO_MANY_GROUPS', 'LOGIN_REQUIRED', 'RIOT_ACCOUNT_REQUIRED', 'INVALID_ROLE', 'OWNER_HAS_ALL_ROLES', 'NOT_FOUND', 'ALREADY_OWNER', 'INVALID_TARGET']) {
    if (msg.includes(code)) return `coaching.errors.${code}`
  }
  if (msg.includes('invalid code')) return 'coaching.errors.INVITE_INVALID'
  return 'coaching.errors.generic'
}
