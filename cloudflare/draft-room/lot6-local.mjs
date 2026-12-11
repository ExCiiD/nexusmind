/* global process, setTimeout, fetch, console, WebSocket, TextEncoder, Buffer */
// Lot 5 and 6, local criterion: a Bo1 is played to the end, the game-ended webhook moves the room to the review of the lanes,
// the holder corrects the opponent's lanes, files the series (the first call of the fake Edge Function fails, the second
// works), and the room is frozen. The worker runs the REAL Authorizer against a small fake Supabase started here, which
// also plays the Edge Function draft-record. Nothing leaves this machine.
//
//   1. node lot6-local.mjs                 (prints the exact `wrangler dev` command, starts the fake Supabase)
//   2. in cloudflare/draft-room, start the worker with the variables it prints
//   3. the script then runs the scenario by itself (about 2.5 minutes: the 10 s grace window of the draft, then the 2 minutes
//      the room waits before it believes a game is over)
//
// Usage: node lot6-local.mjs [worker url, default http://127.0.0.1:8787]
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

const WORKER = process.argv[2] ?? 'http://127.0.0.1:8787'
const PORT = 54332
const SB = `http://127.0.0.1:${PORT}`
const JWT_SECRET = 'local-test-jwt-secret-of-more-than-32-characters'
const EVENT_SECRET = 'local-game-event-secret-32-chars-minimum'
const RECORD_SECRET = 'local-draft-record-secret-32-chars-min'
const require = createRequire(import.meta.url)
const { SignJWT } = await import(pathToFileURL(require.resolve('../riot-proxy/node_modules/jose')).href)

const PLAYER = '00000000-0000-4000-8000-0000000000b1'
const SERIES = 'lot6' + Math.random().toString(36).slice(2, 14).padEnd(12, 'x')
const edgeCalls = []
let failNext = true

const key = new TextEncoder().encode(JWT_SECRET)
const jwt = (sub, ttl = 3600) => new SignJWT({}).setProtectedHeader({ alg: 'HS256' }).setSubject(sub).setIssuer(`${SB}/auth/v1`).setAudience('authenticated')
  .setIssuedAt(Math.floor(Date.now() / 1000) - 7200).setExpirationTime(Math.floor(Date.now() / 1000) + ttl).sign(key)
const subOf = (req) => { try { return JSON.parse(Buffer.from((req.headers.authorization ?? '').split('.')[1], 'base64url').toString()).sub } catch { return null } }
const row = { id: SERIES, status: 'open', holder_a_user_id: PLAYER, format: 'bo1', games: null, fearless: 'complet', timer_sec: null, penalties_proposed: false, side_a_game1: 'blue', team_a_name: 'Ascend Test', team_b_name: 'Rivals' }

createServer((req, res) => {
  let body = ''
  req.on('data', (c) => (body += c))
  req.on('end', () => {
    const send = (code, o) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)) }
    if (req.url.startsWith('/functions/v1/draft-record')) {
      edgeCalls.push({ secret: req.headers['x-draft-record-secret'], body: JSON.parse(body) })
      if (failNext) { failNext = false; return send(500, { error: 'rejected' }) }
      return send(200, { ok: true, written: 1, completed: 0 })
    }
    if (req.headers.apikey !== 'anon-key') return send(401, { message: 'no apikey' })
    if (req.url.startsWith('/rest/v1/draft_series')) return send(subOf(req) === PLAYER && req.url.includes(`id=eq.${SERIES}`) ? 200 : 200, subOf(req) === PLAYER && req.url.includes(`id=eq.${SERIES}`) ? [row] : [])
    if (req.url.startsWith('/rest/v1/rpc/draft_member_check')) return send(200, JSON.parse(body).p_series === SERIES && subOf(req) === PLAYER)
    if (req.url.startsWith('/rest/v1/rpc/draft_series_context')) return send(200, { event: { kind: 'scrim', title: 'Scrim', startsAt: '2026-12-12T18:00:00+00:00' }, teamA: [] })
    return send(404, {})
  })
}).listen(PORT, '127.0.0.1')

const vars = `--var SUPABASE_URL:${SB} --var SUPABASE_JWT_SECRET:${JWT_SECRET} --var SUPABASE_ANON_KEY:anon-key --var GAME_EVENT_SECRET:${EVENT_SECRET} --var DRAFT_RECORD_SECRET:${RECORD_SECRET} --var AUTH_MODE:real`
console.log(`Start the worker in cloudflare/draft-room with:\n  wrangler dev --port 8791 --show-interactive-dev-session=false ${vars}\nWaiting for it...`)
for (let i = 0; i < 120; i++) {
  try { await fetch(`${WORKER}/v1/nothing`); break } catch { await new Promise((r) => setTimeout(r, 1000)) }
}

let pass = 0, fail = 0
const check = (label, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  ${JSON.stringify(detail).slice(0, 300)}`}`); if (ok) pass++; else fail++ }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const champions = Array.from({ length: 160 }, (_, i) => `Champ${String(i).padStart(3, '0')}`)

function client(name, hello) {
  const ws = new WebSocket(`${WORKER.replace(/^http/, 'ws')}/v1/series/${SERIES}/ws`)
  const c = { name, ws, last: null, errors: [] }
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.type === 'state') c.last = m; else if (m.type === 'error') c.errors.push(m.code) }
  c.send = (m) => ws.send(JSON.stringify(m))
  return new Promise((res) => { ws.onopen = () => { c.send(hello); res(c) } })
}
const gameEnded = (body, secret = EVENT_SECRET) => fetch(`${WORKER}/v1/series/${SERIES}/game-ended`, { method: 'POST', headers: { 'x-draft-secret': secret, 'content-type': 'application/json' }, body: JSON.stringify(body) })

const tPlayer = await jwt(PLAYER)
const made = await fetch(`${WORKER}/v1/series`, { method: 'POST', headers: { authorization: `Bearer ${tPlayer}`, 'content-type': 'application/json' }, body: JSON.stringify({ seriesId: SERIES, champions, ddragonVersion: '16.24.1' }) })
const tokens = await made.json()
check('the series is opened (201)', made.status === 201, tokens)
const holder = await client('holder', { type: 'hello', jwt: tPlayer })
const capB = await client('captainB', { type: 'hello', token: tokens.adverseToken })
await sleep(800)
holder.send({ type: 'ready' }); capB.send({ type: 'ready' })
await sleep(400)
check('the draft starts', holder.last?.phase === 'draft', holder.last?.phase)

console.log('\n-- the 20 steps')
for (let i = 0; i < 20; i++) {
  const s = holder.last
  const who = s.turn === 'A' ? holder : capB
  who.send({ type: 'hover', champion: champions[i] })
  await sleep(120)
  who.send({ type: 'lock' })
  await sleep(150)
}
check('the 20 steps are locked, the grace window runs', holder.last?.phase === 'grace', holder.last?.phase)
await sleep(10_800)
check('the lanes phase opens (no timer: no limit)', holder.last?.phase === 'lanes', holder.last?.phase)
holder.send({ type: 'lanesDone' }); capB.send({ type: 'lanesDone' })
await sleep(400)
check('both camps validated: the game is being played', holder.last?.phase === 'playing', holder.last?.phase)

console.log('\n-- lot 5: the end of the game')
check('L5-2: a report 1 s after the lanes is accepted by the route but ignored by the room', (await gameEnded({ matchId: 'EUW1_900', winnerSide: 'blue' })).status === 200 && holder.last?.phase === 'playing', holder.last?.phase)
await sleep(121_000) // no real game lasts less than 2 minutes
check('a wrong secret is refused (401)', (await gameEnded({ matchId: 'EUW1_900', winnerSide: 'blue' }, 'nope')).status === 401)
check('the report with the right secret is accepted', (await gameEnded({ matchId: 'EUW1_900', winnerSide: 'blue' })).status === 200)
await sleep(500)
check('the Bo1 is over: the room reviews the lanes, team A won', holder.last?.phase === 'review' && holder.last?.score?.A === 1, [holder.last?.phase, holder.last?.score])
check('the same report again changes nothing', (await gameEnded({ matchId: 'EUW1_900', winnerSide: 'red' })).status === 200 && holder.last?.score?.A === 1)

console.log('\n-- lot 6: the review of the lanes')
const lanesB = holder.last.games[0].lanes.B
capB.send({ type: 'lanesFix', game: 1, camp: 'A', ordre: holder.last.games[0].lanes.A.slice().reverse() })
await sleep(300)
check('the opponent captain cannot correct the lanes of A', capB.errors.includes('forbidden'), capB.errors)
holder.send({ type: 'lanesFix', game: 1, camp: 'B', ordre: [...lanesB].reverse() })
await sleep(400)
check('the holder corrects the lanes of B: noted « corrigé par A »', JSON.stringify(holder.last.games[0].lanes.B) === JSON.stringify([...lanesB].reverse()) && holder.last.games[0].fixedByA.B === true, holder.last.games[0].lanes.B)
holder.send({ type: 'lanesFix', game: 1, camp: 'B', ordre: [...lanesB.slice(0, 4), 'Nope'] })
await sleep(300)
check('a placement that is not the picks is refused', holder.errors.includes('unknown_champion') || holder.errors.includes('bad_lanes'), holder.errors)

console.log('\n-- lot 6: filing in the journal')
holder.send({ type: 'recordSeries' })
await sleep(1200)
check('the Edge Function is called with the dedicated secret', edgeCalls.length === 1 && edgeCalls[0].secret === RECORD_SECRET, edgeCalls.length)
check('its first answer is a failure: the holder is told and the room stays in the review', holder.errors.includes('record_failed') && holder.last?.phase === 'review' && holder.last?.record?.status === 'none', [holder.errors, holder.last?.phase, holder.last?.record])
holder.send({ type: 'recordSeries' })
await sleep(1200)
const body = edgeCalls[1]?.body
check('the second try goes through: filed and frozen', edgeCalls.length === 2 && holder.last?.phase === 'recorded' && holder.last?.record?.status === 'done', [edgeCalls.length, holder.last?.phase])
check('the payload carries the series, the 20 steps, the corrected lanes, the result and the match id',
  body?.seriesId === SERIES && body.games.length === 1 && body.games[0].actions.actions.length === 20 && body.games[0].winner === 'A' && body.games[0].matchId === 'EUW1_900'
  && JSON.stringify(body.games[0].lanes.B) === JSON.stringify([...lanesB].reverse()) && body.games[0].patch === '16.24' && /corrigées par A/.test(body.games[0].notes), body)
holder.send({ type: 'recordSeries' })
holder.send({ type: 'lanesFix', game: 1, camp: 'B', ordre: lanesB })
await sleep(600)
check('a second filing has no effect (no new call) and every correction is refused', edgeCalls.length === 2 && holder.errors.includes('already_recorded'), [edgeCalls.length, holder.errors])
check('the room allows nothing more', holder.last?.allowed?.length === 0, holder.last?.allowed)

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
