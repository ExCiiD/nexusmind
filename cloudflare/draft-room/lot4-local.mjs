/* global process, setTimeout, fetch, console, WebSocket, TextEncoder, Buffer */
// Lot 4, local criterion: a player opens the draft from a test scrim, hands it to a teammate, and an account whose
// e-mail is not confirmed is refused. The worker runs the REAL Authorizer (jose + the lot 2 RPC) against a small fake
// Supabase started here, so nothing leaves this machine.
//
//   1. node lot4-local.mjs                 (prints the exact `wrangler dev` command, starts the fake Supabase)
//   2. in cloudflare/draft-room, start the worker with the variables it prints
//   3. the script then runs the scenario by itself
//
// Usage: node lot4-local.mjs [worker url, default http://127.0.0.1:8787]
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

const WORKER = process.argv[2] ?? 'http://127.0.0.1:8787'
const PORT = 54331
const SB = `http://127.0.0.1:${PORT}`
const JWT_SECRET = 'local-test-jwt-secret-of-more-than-32-characters'
const HOLDER_SECRET = 'local-draft-holder-secret-32-chars-min'
const require = createRequire(import.meta.url)
const { SignJWT } = await import(pathToFileURL(require.resolve('../riot-proxy/node_modules/jose')).href)

const PLAYER = '00000000-0000-4000-8000-0000000000a1'
const MATE = '00000000-0000-4000-8000-0000000000a2'
const UNCONF = '00000000-0000-4000-8000-0000000000a3'
const OUTSIDER = '00000000-0000-4000-8000-0000000000a4'
const SERIES = 'lot4' + Math.random().toString(36).slice(2, 14).padEnd(12, 'x')
const members = new Set([PLAYER, MATE, UNCONF])
const confirmed = new Set([PLAYER, MATE])
const edgeCalls = []

const key = new TextEncoder().encode(JWT_SECRET)
const jwt = (sub, ttl = 3600) => new SignJWT({}).setProtectedHeader({ alg: 'HS256' }).setSubject(sub).setIssuer(`${SB}/auth/v1`).setAudience('authenticated')
  .setIssuedAt(Math.floor(Date.now() / 1000) - 7200).setExpirationTime(Math.floor(Date.now() / 1000) + ttl).sign(key)

// ---- the fake Supabase: row security and draft_member_check, as lot 2 writes them
const subOf = (req) => { try { return JSON.parse(Buffer.from((req.headers.authorization ?? '').split('.')[1], 'base64url').toString()).sub } catch { return null } }
const isConfirmedMember = (uid) => members.has(uid) && confirmed.has(uid)
const row = { id: SERIES, status: 'open', holder_a_user_id: PLAYER, format: 'bo3', games: null, fearless: 'complet', timer_sec: 30, penalties_proposed: false, side_a_game1: 'blue', team_a_name: 'Ascend Test', team_b_name: 'Rivals' }
createServer((req, res) => {
  let body = ''
  req.on('data', (c) => (body += c))
  req.on('end', () => {
    const send = (code, o) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)) }
    if (req.headers.apikey !== 'anon-key' && !req.url.startsWith('/functions/')) return send(401, { message: 'no apikey' })
    if (req.url.startsWith('/rest/v1/draft_series')) return send(200, isConfirmedMember(subOf(req)) && req.url.includes(`id=eq.${SERIES}`) ? [row] : [])
    if (req.url.startsWith('/rest/v1/rpc/draft_member_check')) {
      const b = JSON.parse(body)
      return send(200, b.p_series === SERIES && b.p_team === 'A' && isConfirmedMember(subOf(req)))
    }
    if (req.url.startsWith('/rest/v1/rpc/draft_series_context')) {
      if (!isConfirmedMember(subOf(req))) return send(403, { message: 'FORBIDDEN' })
      return send(200, { event: { kind: 'scrim', title: 'Scrim vs Rivals', startsAt: '2026-12-12T18:00:00+00:00' }, teamA: [{ name: 'Top', lane: 'TOP', status: 'starter' }, { name: 'Jgl', lane: 'JUNGLE', status: 'starter' }] })
    }
    if (req.url.startsWith('/functions/v1/draft-holder')) {
      edgeCalls.push({ secret: req.headers['x-draft-holder-secret'], auth: req.headers.authorization, body: JSON.parse(body) })
      return send(200, { ok: true })
    }
    return send(404, {})
  })
}).listen(PORT, '127.0.0.1')

const vars = `--var SUPABASE_URL:${SB} --var SUPABASE_JWT_SECRET:${JWT_SECRET} --var SUPABASE_ANON_KEY:anon-key --var DRAFT_HOLDER_SECRET:${HOLDER_SECRET} --var AUTH_MODE:real`
console.log(`Start the worker in cloudflare/draft-room with:\n  wrangler dev --port 8787 ${vars}\nWaiting for it...`)
for (let i = 0; i < 120; i++) {
  try { await fetch(`${WORKER}/v1/nothing`); break } catch { await new Promise((r) => setTimeout(r, 1000)) }
}

let pass = 0, fail = 0
const check = (label, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  ${JSON.stringify(detail)}`}`); if (ok) pass++; else fail++ }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const champions = Array.from({ length: 160 }, (_, i) => `Champ${String(i).padStart(3, '0')}`)
const create = async (token) => fetch(`${WORKER}/v1/series`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ seriesId: SERIES, champions, ddragonVersion: '16.1.1' }) })

function client(name, hello) {
  const ws = new WebSocket(`${WORKER.replace(/^http/, 'ws')}/v1/series/${SERIES}/ws`)
  const c = { name, ws, last: null, errors: [], links: [], closed: false }
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.type === 'state') c.last = m; else if (m.type === 'error') c.errors.push(m.code); else if (m.type === 'linkRegenerated') c.links.push(m) }
  ws.onclose = () => { c.closed = true }
  c.send = (m) => ws.send(JSON.stringify(m))
  return new Promise((res) => { ws.onopen = () => { c.send(hello); res(c) } })
}

const tPlayer = await jwt(PLAYER), tMate = await jwt(MATE), tUnconf = await jwt(UNCONF), tOut = await jwt(OUTSIDER)

console.log('\n-- opening the room (the series row was made by create_draft_series, lot 2)')
check('an outsider cannot open it (403)', (await create(tOut)).status === 403)
check('a member whose e-mail is not confirmed cannot (403)', (await create(tUnconf)).status === 403)
check('a confirmed teammate who is not the holder cannot (403)', (await create(tMate)).status === 403)
check('no token at all (401)', (await fetch(`${WORKER}/v1/series`, { method: 'POST', body: '{}' })).status === 401)
const made = await create(tPlayer)
const tokens = await made.json()
check('the player opens it with the id of the series (201)', made.status === 201 && tokens.id === SERIES && !!tokens.adverseToken && !!tokens.spectatorToken, tokens)
check('opening it twice is refused (409)', (await create(tPlayer)).status === 409)

console.log('\n-- connections')
const player = await client('player', { type: 'hello', jwt: tPlayer })
const mate = await client('mate', { type: 'hello', jwt: tMate })
const unconf = await client('unconfirmed', { type: 'hello', jwt: tUnconf })
const outsider = await client('outsider', { type: 'hello', jwt: tOut })
const capB = await client('captainB', { type: 'hello', token: tokens.adverseToken })
await sleep(800)
check('the player is the holder', player.last?.tonRole === 'holderA', player.last?.tonRole)
check('the teammate is a read-only member', mate.last?.tonRole === 'memberA', mate.last?.tonRole)
check('the unconfirmed account is refused', unconf.last === null && unconf.errors.includes('forbidden'), unconf.errors)
check('the outsider is refused', outsider.last === null && outsider.errors.includes('forbidden'), outsider.errors)
check('the opponent captain gets in with the link', capB.last?.tonRole === 'captainB')
check('the holder sees the teammate in the list to hand the draft to', JSON.stringify(player.last?.connectedMembers) === JSON.stringify([MATE]), player.last?.connectedMembers)
check('the room shows the event and the players of team A to the holder, with the title', player.last?.context?.event?.title === 'Scrim vs Rivals' && player.last?.context?.teamA?.length === 2, player.last?.context)
check('the opponent captain gets the kind and date and the players of team A, not the title', capB.last?.context?.event?.kind === 'scrim' && capB.last?.context?.event?.title === undefined && capB.last?.context?.teamA?.length === 2, capB.last?.context)
check('the captain does not see that list', capB.last?.connectedMembers === undefined)

console.log('\n-- hand-over')
player.send({ type: 'transferRequest', uid: UNCONF })
player.send({ type: 'transferRequest', uid: OUTSIDER })
await sleep(300)
check('to the unconfirmed account: refused (it is not in the room)', player.errors.filter((e) => e === 'transfer_refused').length === 2, player.errors)
player.send({ type: 'transferRequest', uid: MATE })
await sleep(300)
check('to the teammate: the request reaches them', mate.last?.transfer?.direction === 'in' && player.last?.transfer?.direction === 'out')
mate.send({ type: 'transferAnswer', accepter: true })
mate.send({ type: 'transferAnswer', accepter: true, jwt: await jwt(MATE, -60) })
mate.send({ type: 'transferAnswer', accepter: true, jwt: tPlayer })
await sleep(400)
check('accepting without a JWT, with an expired one, or with someone else\'s is refused', mate.errors.filter((e) => e === 'transfer_not_verified').length === 3 && mate.last?.tonRole === 'memberA', mate.errors)
mate.send({ type: 'transferAnswer', accepter: true, jwt: await jwt(MATE) })
await sleep(700)
check('with a fresh JWT the teammate becomes the holder', mate.last?.tonRole === 'holderA', mate.last?.tonRole)
check('and the player becomes a read-only member', player.last?.tonRole === 'memberA')
player.send({ type: 'pause' })
await sleep(300)
check('the former holder can no longer drive the series', player.errors.includes('forbidden'))
check('the Edge Function draft-holder was called once with the dedicated secret and the new holder\'s JWT',
  edgeCalls.length === 1 && edgeCalls[0].secret === HOLDER_SECRET && edgeCalls[0].auth?.startsWith('Bearer ') && subOf({ headers: { authorization: edgeCalls[0].auth } }) === MATE
  && JSON.stringify(edgeCalls[0].body) === JSON.stringify({ seriesId: SERIES, holderUid: MATE }), edgeCalls)

console.log('\n-- links, pause, close')
mate.send({ type: 'revokeLink', link: 'adverse' })
await sleep(500)
check('the new holder regenerates the opponent link and receives the new token', mate.links.length === 1 && mate.links[0].token && mate.links[0].token !== tokens.adverseToken)
const old = await client('old-link', { type: 'hello', token: tokens.adverseToken })
const fresh = await client('new-link', { type: 'hello', token: mate.links[0].token })
await sleep(600)
check('the old link is refused, the new one works', old.last === null && old.errors.includes('forbidden') && fresh.last?.tonRole === 'captainB', [old.errors, fresh.last?.tonRole])
mate.send({ type: 'ready' })
fresh.send({ type: 'ready' })
await sleep(300)
mate.send({ type: 'pause' })
await sleep(300)
check('the holder pauses', mate.last?.paused === true)
mate.send({ type: 'resume' })
mate.send({ type: 'closeSeries' })
await sleep(400)
check('the holder resumes and closes the series', mate.last?.phase === 'review', mate.last?.phase)

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
