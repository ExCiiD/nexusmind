import { describe, it, expect, vi } from 'vitest'
import { createTeamLink, listTeamLinks, removeTeamLinkSeat, renewTeamLink, revokeTeamLink, setTeamLinkOwner, teamLinkUsage } from '../../src/lib/teamLinkCore'
import { devAdminRequestAllowed, isDevAdminDryRunMethod, loadDevAdminGroup } from '../../src/lib/devadminCore'
import { OTP_MAX, OTP_MIN, otpLength, sendSignInCode } from '../../src/lib/accessCore'

// 11/12/2026 (DECISIONS 10/12): the team invite link (admin), the DevAdmin view's two locks, the sign-up path.

const TOKEN = 'B'.repeat(43)
const rpcOf = (res: { data: unknown; error: unknown }) => ({ rpc: vi.fn().mockResolvedValue(res) })

describe('team invite link (admin client, DECISIONS 10/12 last line)', () => {
  it('creates the team and turns the token into the site link, once', async () => {
    const sb = rpcOf({ data: { groupId: 'g', token: TOKEN }, error: null })
    expect(await createTeamLink(sb as never, '  Team X ', 14)).toEqual({ groupId: 'g', url: `https://asc3nd.app/invite#${TOKEN}` })
    expect(sb.rpc).toHaveBeenCalledWith('admin_create_team_link', { p_name: 'Team X', p_days: 14 })
  })
  it('maps the daily limit, a bad name, a refusal, a server without the migration', async () => {
    const err = (error: unknown) => createTeamLink(rpcOf({ data: null, error }) as never, 'Team X', 14)
    await expect(err({ message: 'TEAM_LINK_RATE_LIMITED' })).rejects.toThrow('TEAM_LINK_RATE_LIMITED')
    await expect(err({ message: 'INVALID_NAME' })).rejects.toThrow('INVALID_NAME')
    await expect(err({ code: '42501', message: 'FORBIDDEN' })).rejects.toThrow('FORBIDDEN')
    await expect(err({ code: 'PGRST202', message: 'Could not find the function' })).rejects.toThrow('TEAM_LINK_NOT_DEPLOYED')
  })
  it('refuses anything that is not a token', async () => {
    await expect(renewTeamLink(rpcOf({ data: 'short', error: null }) as never, 'g', 14)).rejects.toThrow('TEAM_LINK_FAILED')
  })
  it('reads the seats per role, read as GET; revokes', async () => {
    const sb = rpcOf({ data: [{ groupId: 'g', name: 'X', active: true, revoked: false, expiresAt: 'e', createdAt: 'c', hasOwner: false,
      joined: { coach: 1, starter: 4 }, pending: { starter: 1, sub: 1 }, caps: { players: 7, starters: 5, staff: 3 } }], error: null })
    const [l] = await listTeamLinks(sb as never)
    expect(sb.rpc).toHaveBeenCalledWith('admin_team_links', undefined, { get: true })
    expect(l.joined).toEqual({ coach: 1, manager: 0, analyst: 0, starter: 4, sub: 0 })
    const u = teamLinkUsage(l)
    expect([u.players, u.staff]).toEqual([6, 1])
    expect(u.full).toEqual({ coach: false, manager: false, analyst: false, starter: true, sub: false })
    expect(await revokeTeamLink(rpcOf({ data: true, error: null }) as never, 'g')).toBe(true)
  })
  it('Cyber TA1: members with names and picked roles; set owner and remove seat map their refusals', async () => {
    const sb = rpcOf({ data: [{ groupId: 'g', name: 'X', joined: {}, pending: {}, caps: {}, members: [{ userId: 'u', name: 'Kaito', picked: 'starter', roles: ['owner', 'starter'], isOwner: true }, { userId: 'v', name: null, picked: 'boss', roles: [], isOwner: false }] }], error: null })
    const [l] = await listTeamLinks(sb as never)
    expect(l.members).toEqual([{ userId: 'u', name: 'Kaito', picked: 'starter', roles: ['owner', 'starter'], isOwner: true }, { userId: 'v', name: null, picked: null, roles: [], isOwner: false }])
    const ok = rpcOf({ data: null, error: null })
    await setTeamLinkOwner(ok as never, 'g', 'u')
    expect(ok.rpc).toHaveBeenCalledWith('admin_team_link_set_owner', { p_group: 'g', p_user: 'u' })
    await expect(removeTeamLinkSeat(rpcOf({ data: null, error: { message: 'OWNER_FIXED' } }) as never, 'g', 'u')).rejects.toThrow('OWNER_FIXED')
    await expect(setTeamLinkOwner(rpcOf({ data: null, error: { code: '42501', message: 'FORBIDDEN' } }) as never, 'g', 'u')).rejects.toThrow('FORBIDDEN')
  })
})

describe('DevAdmin view: the network lock', () => {
  const rest = 'https://x.supabase.co/rest/v1'
  it('lets reads through, RPC sent as GET included', () => {
    expect(devAdminRequestAllowed('GET', `${rest}/groups?select=*`)).toBe(true)
    expect(devAdminRequestAllowed('GET', `${rest}/rpc/group_invite_link_info?p_group=g`)).toBe(true)
    expect(devAdminRequestAllowed('HEAD', `${rest}/tasks`)).toBe(true)
  })
  it('stops every write before it is sent', () => {
    for (const [m, u] of [['POST', `${rest}/tasks`], ['PATCH', `${rest}/groups?id=eq.g`], ['DELETE', `${rest}/tasks?id=eq.t`],
      ['POST', `${rest}/rpc/create_group_invite`], ['POST', 'https://x.supabase.co/functions/v1/discord-post'],
      ['POST', 'https://x.supabase.co/storage/v1/object/group-logos/a.webp'], ['PUT', 'https://x.supabase.co/auth/v1/user']] as const) {
      expect(devAdminRequestAllowed(m, u), `${m} ${u}`).toBe(false)
    }
  })
  it('keeps the session alive and lets the view open / close', () => {
    expect(devAdminRequestAllowed('POST', 'https://x.supabase.co/auth/v1/token?grant_type=refresh_token')).toBe(true)
    expect(devAdminRequestAllowed('POST', `${rest}/rpc/devadmin_open`)).toBe(true)
    expect(devAdminRequestAllowed('POST', `${rest}/rpc/devadmin_close`)).toBe(true)
    expect(devAdminRequestAllowed('POST', `${rest}/rpc/devadmin_openx`)).toBe(false)
    expect(devAdminRequestAllowed('POST', 'https://x.supabase.co/auth/v1/token?grant_type=password')).toBe(false)
  })
})

describe('DevAdmin view: the button lock', () => {
  it('answers the actions that write without doing anything', () => {
    for (const name of ['tasksCreate', 'tasksSetStatus', 'calendarCreateEvent', 'collabSetSharing', 'collabTransferOwnership', 'collabGroupLinkCreate',
      'availabilitySetException', 'wellbeingSubmit', 'scrimsCreate', 'collabRemoveMember', 'discordPostAward', 'collabDeleteGroup',
      'notificationsMarkRead', 'wellbeingSetLoadThreshold', 'endSession', 'cloudRestoreBackup', 'cloudBackupNow', 'unplannedToTeam', 'collabResolveComment']) {
      expect(isDevAdminDryRunMethod(name), name).toBe(true)
    }
  })
  it('lets the reads, the account and the window through', () => {
    for (const name of ['tasksList', 'collabListGroups', 'collabBootstrap', 'cloudStatus', 'cloudSignOut', 'getUser', 'listGames', 'collabGroupLinkInfo',
      'devAdminClose', 'onDevAdminChanged', 'windowMinimize', 'calendarList', 'availabilityListRules', 'teamStatsLoad',
      'accessListInviteLinks', 'syncStatus', 'followupWeeks', 'teamWeeklyAwards', 'tournamentImportGet']) {
      expect(isDevAdminDryRunMethod(name), name).toBe(false)
    }
  })
})

describe('DevAdmin view: the group as the chosen role', () => {
  it('is the group with my role set to the view\'s, and no sharing of mine', async () => {
    const chain = (data: unknown) => { const c: Record<string, unknown> = {}; c.select = () => c; c.eq = () => c; c.maybeSingle = () => Promise.resolve({ data, error: null }); c.then = (r: (v: unknown) => unknown) => r({ data, error: null }); return c }
    const sb = { from: vi.fn((t: string) => (t === 'groups'
      ? chain({ id: 'g', name: 'Ascend', kind: 'team', logo_url: null })
      : chain([{ user_id: 'u', role: 'player', is_captain: false, display_name: 'Kaito', riot_id: 'Kaito#EUW', staff_roles: [], joined_at: 'j' }]))) }
    const g = await loadDevAdminGroup(sb as never, { groupId: 'g', groupName: 'Ascend', role: 'manager', expiresAt: 'e' })
    expect(g.myRole).toBe('manager')
    expect(g.members.map((m) => m.displayName)).toEqual(['Kaito'])
    expect(g.sharing.shareWellbeing).toBe(false)
  })
})

describe('sign-up: e-mail code length', () => {
  it('reads the Supabase setting, 6 to 10, else 6', () => {
    expect(otpLength('8')).toBe(8)
    expect(otpLength(undefined)).toBe(OTP_MIN)
    expect(otpLength('12')).toBe(OTP_MIN)
    expect(OTP_MAX).toBe(10)
  })
})

describe('sign-up: a spent invite code does not block the sign-in code', () => {
  const sbWith = (invite: { ok: boolean; status?: number }, otpError: string | null) => ({
    functions: { invoke: vi.fn().mockResolvedValue(invite.ok ? { data: { ok: true }, error: null } : { data: null, error: { context: { status: invite.status } } }) },
    auth: { signInWithOtp: vi.fn().mockResolvedValue({ error: otpError ? { message: otpError } : null }) },
  })
  it('« Renvoyer » with the spent code: the account exists, the code is sent', async () => {
    const sb = sbWith({ ok: false, status: 400 }, null)
    await expect(sendSignInCode(sb as never, 'a@b.co', 'ABCDEFGHJKMN')).resolves.toBeUndefined()
    expect(sb.auth.signInWithOtp).toHaveBeenCalledTimes(1)
  })
  it('a wrong code for an address without an account: « invitation invalide », not « needs an invite »', async () => {
    await expect(sendSignInCode(sbWith({ ok: false, status: 400 }, 'Signups not allowed for otp') as never, 'a@b.co', 'ABCDEFGHJKMN')).rejects.toThrow('INVITE_INVALID')
  })
  it('a rate limit stays a rate limit', async () => {
    await expect(sendSignInCode(sbWith({ ok: false, status: 429 }, null) as never, 'a@b.co', 'ABCDEFGHJKMN')).rejects.toThrow('AUTH_RATE_LIMITED')
  })
  it('the first time: redeems, then sends the code', async () => {
    const sb = sbWith({ ok: true }, null)
    await sendSignInCode(sb as never, 'a@b.co', 'ABCDEFGHJKMN')
    expect(sb.functions.invoke).toHaveBeenCalledTimes(1)
    expect(sb.auth.signInWithOtp).toHaveBeenCalledTimes(1)
  })
})
