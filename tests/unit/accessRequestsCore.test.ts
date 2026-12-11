import { describe, expect, it } from 'vitest'
import { canInvite, inviteAccessRequest, listAccessRequests, parseAccessRequestList, setAccessRequestStatus, statusTargets } from '../../src/lib/accessRequestsCore'

const row = (over: Record<string, unknown> = {}) => ({
  id: '11111111-1111-4111-8111-111111111111', riotId: 'Alpha#EUW', region: 'euw', mainRole: 'mid', contactKind: 'discord', contact: 'alpha',
  message: 'Salut', lang: 'fr', status: 'new', createdAt: '2026-12-10T10:00:00Z', handledAt: null, ...over,
})

describe('parseAccessRequestList', () => {
  it('keeps the counts, sorts newest first and nulls an empty message', () => {
    const r = parseAccessRequestList({
      counts: { new: 2, invited: 1 },
      rows: [row({ id: 'a', createdAt: '2026-12-09T10:00:00Z', message: '' }), row({ id: 'b', createdAt: '2026-12-11T10:00:00Z' })],
    })
    expect(r.rows.map((x) => x.id)).toEqual(['b', 'a'])
    expect(r.rows[1].message).toBeNull()
    expect(r.counts).toEqual({ new: 2, invited: 1, declined: 0, spam: 0 })
  })
  it('drops a row with an unknown status or no id, and survives garbage', () => {
    expect(parseAccessRequestList({ rows: [row({ status: 'weird' }), { riotId: 'x' }, row()] }).rows).toHaveLength(1)
    expect(parseAccessRequestList(null)).toEqual({ rows: [], counts: { new: 0, invited: 0, declined: 0, spam: 0 } })
  })
})

describe('statuses', () => {
  it('lets every request move to every other status', () => {
    expect(statusTargets('new')).toEqual(['invited', 'declined', 'spam'])
    expect(statusTargets('spam')).toContain('new')
  })
  it('invites only an open or already invited request', () => {
    expect([canInvite('new'), canInvite('invited'), canInvite('declined'), canInvite('spam')]).toEqual([true, true, false, false])
  })
})

const fakeSb = (result: { data?: unknown; error?: { message?: string; code?: string } | null }, calls: unknown[][] = []) =>
  ({ rpc: async (...a: unknown[]) => { calls.push(a); return { data: result.data ?? null, error: result.error ?? null } } }) as never

describe('rpc wrappers', () => {
  it('lists through the admin function with a GET (so it also works inside a DevAdmin view)', async () => {
    const calls: unknown[][] = []
    const r = await listAccessRequests(fakeSb({ data: { rows: [row()], counts: { new: 1 } } }, calls), 'new')
    expect(r.rows).toHaveLength(1)
    expect(calls[0]).toEqual(['admin_access_requests', { p_status: 'new' }, { get: true }])
  })
  it('turns the token into the invite link, once', async () => {
    const t = 'K'.repeat(43)
    expect(await inviteAccessRequest(fakeSb({ data: t }), 'id')).toMatch(/\/invite#K{43}$/)
    await expect(inviteAccessRequest(fakeSb({ data: 'short' }), 'id')).rejects.toThrow()
  })
  it('maps the server errors to stable codes', async () => {
    const err = (message: string, code?: string) => setAccessRequestStatus(fakeSb({ error: { message, code } }), 'id', 'spam')
    await expect(err('INVITE_LINK_QUOTA')).rejects.toThrow('INVITE_LINK_QUOTA')
    await expect(err('DEVADMIN_READ_ONLY')).rejects.toThrow('DEVADMIN_READ_ONLY')
    await expect(err('FORBIDDEN', '42501')).rejects.toThrow('FORBIDDEN')
    await expect(err('Could not find the function', 'PGRST202')).rejects.toThrow('ACCESS_REQUESTS_NOT_DEPLOYED')
  })
})
