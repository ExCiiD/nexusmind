import { afterEach, describe, expect, it, vi } from 'vitest'
import { accessRequestText, hashIp, parseAccessRequest } from '../../cloudflare/shared/accessRequest'
import { ACCESS_PATH, handleAccessRequest, rateLimitKey } from '../../site/accessHandler'

const NOW = new Date('2026-11-29T12:00:00Z')
const valid = {
  riot_id: 'ExCiiD #EUW', region: 'EUW', main_role: 'jungle', contact_kind: 'discord', contact: '@excid_501',
  message: '  Diamant 2, je cherche une équipe.\r\n ', consent: 'on', lang: 'fr', website: '',
}

describe('parseAccessRequest', () => {
  it('normalises a valid form', () => {
    const r = parseAccessRequest(valid, NOW)
    expect(r).toEqual({ kind: 'ok', row: {
      riot_id: 'ExCiiD#EUW', region: 'euw', main_role: 'jungle', contact_kind: 'discord', contact: 'excid_501',
      message: 'Diamant 2, je cherche une équipe.', lang: 'fr', consent_at: NOW.toISOString(),
    } })
  })
  it('treats a filled honeypot as spam', () => {
    expect(parseAccessRequest({ ...valid, website: 'http://x' }, NOW)).toEqual({ kind: 'spam' })
  })
  it('names every bad field', () => {
    const r = parseAccessRequest({ riot_id: 'nohash', region: 'mars', main_role: 'carry', contact_kind: 'email', contact: 'not-an-email', message: 'x'.repeat(1001) }, NOW)
    expect(r).toEqual({ kind: 'invalid', fields: ['riot_id', 'region', 'main_role', 'contact', 'message', 'consent'] })
  })
  it('accepts an email contact, lowercased, and an empty message as null', () => {
    const r = parseAccessRequest({ ...valid, contact_kind: 'email', contact: 'Player@Example.COM', message: '', lang: 'en' }, NOW)
    expect(r.kind === 'ok' && [r.row.contact, r.row.message, r.row.lang]).toEqual(['player@example.com', null, 'en'])
  })
  it('refuses control and bidi characters', () => {
    expect(parseAccessRequest({ ...valid, riot_id: 'Ex‮CiiD#EUW' }, NOW)).toEqual({ kind: 'invalid', fields: ['riot_id'] })
  })
})

describe('accessRequestText', () => {
  it('keeps markdown and mentions inert', () => {
    const t = accessRequestText({ id: '5b1c0e2a-0000-4000-8000-000000000001', riot_id: '@here**b**#EUW', region: 'euw', main_role: 'mid' })
    expect(t).toContain('@​here\\*\\*b\\*\\*\\#EUW')
    expect(t.length).toBeLessThan(2000)
  })
  it('never carries the contact nor the message (Cyber M2)', () => {
    const row = { id: '5b1c0e2a-0000-4000-8000-000000000001', riot_id: 'Ex#EUW', region: 'euw', main_role: 'mid', contact: 'secret@example.com', message: 'private note' }
    const t = accessRequestText(row)
    expect(t).not.toContain('secret@example.com')
    expect(t).not.toContain('private note')
    expect(t).toContain('id `5b1c0e2a-0000-4000-8000-000000000001`')
  })
})

describe('rateLimitKey', () => {
  it('keeps IPv4 and folds IPv6 to its /64', () => {
    expect(rateLimitKey('203.0.113.9')).toBe('203.0.113.9')
    expect(rateLimitKey('2001:db8:1:2:aaaa::1')).toBe('2001:db8:1:2::/64')
    expect(rateLimitKey('2001:0DB8:0001:0002:ffff:1:2:3')).toBe('2001:db8:1:2::/64')
    expect(rateLimitKey('2001:db8::5')).toBe('2001:db8:0:0::/64')
    expect(rateLimitKey('::ffff:203.0.113.9')).toBe('203.0.113.9')
    expect(rateLimitKey('2001:db8:1:2:aaaa::1')).toBe(rateLimitKey('2001:db8:1:2:bbbb:cccc:dddd:eeee'))
  })
})

describe('hashIp', () => {
  it('is a keyed 64-hex hash', async () => {
    const a = await hashIp('203.0.113.9', 'salt-1')
    expect(a).toMatch(/^[0-9a-f]{64}$/)
    expect(a).not.toBe(await hashIp('203.0.113.9', 'salt-2'))
  })
})

describe('handleAccessRequest', () => {
  const env = { SUPABASE_URL: 'https://db.test', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_x', ACCESS_FORM_TOKEN: 't'.repeat(40), ACCESS_IP_SALT: 'salt' }
  const post = (body: unknown, headers: Record<string, string> = {}) => new Request(`https://asc3nd.app${ACCESS_PATH}`, {
    method: 'POST',
    headers: { origin: 'https://asc3nd.app', 'content-type': 'application/json', accept: 'application/json', 'cf-connecting-ip': '203.0.113.9', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
  afterEach(() => vi.unstubAllGlobals())

  it('calls the RPC with the publishable key, the token and the IP hash, never the IP', async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetchMock)
    const res = await handleAccessRequest(post(valid), env, NOW)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ result: 'ok' })
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://db.test/rest/v1/rpc/submit_access_request')
    expect((init.headers as Record<string, string>).apikey).toBe('sb_publishable_x')
    const sent = JSON.parse(String(init.body))
    expect(sent.p_token).toBe('t'.repeat(40))
    expect(sent.p_riot_id).toBe('ExCiiD#EUW')
    expect(sent.p_ip_hash).toMatch(/^[0-9a-f]{64}$/)
    expect(JSON.stringify(sent)).not.toContain('203.0.113.9')
    expect(sent.website).toBeUndefined()
  })
  it('gives two IPv6 addresses of one /64 the same hash', async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetchMock)
    await handleAccessRequest(post(valid, { 'cf-connecting-ip': '2001:db8:1:2::a' }), env, NOW)
    await handleAccessRequest(post(valid, { 'cf-connecting-ip': '2001:db8:1:2::b' }), env, NOW)
    const hashes = (fetchMock.mock.calls as unknown as [string, RequestInit][]).map(([, i]) => JSON.parse(String(i.body)).p_ip_hash)
    expect(hashes[0]).toBe(hashes[1])
  })
  it('logs only the status and SQL code, never the row (Cyber L1)', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ code: '23514', message: 'new row violates check', details: 'Failing row contains (secret@example.com)' }), { status: 400 })))
    const res = await handleAccessRequest(post(valid), env, NOW)
    expect(res.status).toBe(400)
    expect(JSON.stringify(err.mock.calls)).not.toContain('secret@example.com')
    err.mockRestore()
  })
  it('refuses another origin', async () => {
    vi.stubGlobal('fetch', vi.fn())
    const res = await handleAccessRequest(post(valid, { origin: 'https://evil.test' }), env, NOW)
    expect(res.status).toBe(403)
  })
  it('answers the honeypot like a success and stores nothing', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const res = await handleAccessRequest(post({ ...valid, website: 'spam' }), env, NOW)
    expect(res.status).toBe(200)
    expect(fetchMock).not.toHaveBeenCalled()
  })
  it('returns the bad fields', async () => {
    vi.stubGlobal('fetch', vi.fn())
    const res = await handleAccessRequest(post({ ...valid, region: '' }), env, NOW)
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ result: 'invalid', fields: ['region'] })
  })
  it('maps the database guards', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"message":"access_rate_limit"}', { status: 400 })))
    expect((await handleAccessRequest(post(valid), env, NOW)).status).toBe(429)
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"message":"access_duplicate"}', { status: 400 })))
    expect((await handleAccessRequest(post(valid), env, NOW)).status).toBe(200)
  })
  it('refuses a body over 8 KB and says unavailable without its secrets', async () => {
    vi.stubGlobal('fetch', vi.fn())
    expect((await handleAccessRequest(post('x'.repeat(9000)), env, NOW)).status).toBe(400)
    expect((await handleAccessRequest(post(valid), { ...env, ACCESS_IP_SALT: '' }, NOW)).status).toBe(503)
  })
  it('answers a page when posted without JavaScript', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 201 })))
    const body = new URLSearchParams({ ...valid, lang: 'en' }).toString()
    const res = await handleAccessRequest(new Request(`https://asc3nd.app${ACCESS_PATH}`, {
      method: 'POST', headers: { origin: 'https://asc3nd.app', 'content-type': 'application/x-www-form-urlencoded' }, body,
    }), env, NOW)
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('text/html')
    expect(await res.text()).toContain('Request sent')
  })
  it('only takes POST', async () => {
    const res = await handleAccessRequest(new Request(`https://asc3nd.app${ACCESS_PATH}`), env, NOW)
    expect(res.status).toBe(405)
  })
})
