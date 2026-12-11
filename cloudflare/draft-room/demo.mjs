/* global process, setTimeout, fetch, console, WebSocket */
// Local demo (lot 1): 3 WebSockets (holder, captain B, spectator) play one complete game with an undo and a lanes phase.
// Usage: start `wrangler dev` (needs .dev.vars, see .dev.vars.example), then `node demo.mjs [http://127.0.0.1:8787]`.
const BASE = process.argv[2] ?? 'http://127.0.0.1:8787'
const WS = BASE.replace(/^http/, 'ws')
const champions = Array.from({ length: 160 }, (_, i) => `Champ${String(i).padStart(3, '0')}`)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const created = await fetch(`${BASE}/v1/series`, {
  method: 'POST',
  headers: { authorization: 'Bearer test:holder1', 'content-type': 'application/json' },
  body: JSON.stringify({ seriesId: 'demo' + Math.random().toString(36).slice(2, 14).padEnd(12, 'x'), champions, ddragonVersion: '16.1.1' }),
})
const { id, adverseToken, spectatorToken } = await created.json()
console.log('created series', id, 'status', created.status)

function client(name, hello) {
  const ws = new WebSocket(`${WS}/v1/series/${id}/ws`)
  const c = { name, ws, last: null, locked: 0, errors: [] }
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data)
    if (m.type === 'state') c.last = m
    else if (m.type === 'locked') c.locked++
    else if (m.type === 'error') c.errors.push(m.code)
  }
  c.send = (m) => ws.send(JSON.stringify(m))
  return new Promise((res) => {
    ws.onopen = () => {
      c.send(hello)
      res(c)
    }
  })
}
const show = (c, label) => {
  const s = c.last
  console.log(`[${c.name}] ${label}: v${s.v} role=${s.tonRole} phase=${s.phase} game=${s.game} step=${s.step} turn=${s.turn} hover=${JSON.stringify(s.hover)} allowed=${s.allowed.join(',')}`)
}

const holder = await client('holder', { type: 'hello', jwt: 'test:holder1' })
const capB = await client('captainB', { type: 'hello', token: adverseToken })
const spec = await client('spectator', { type: 'hello', token: spectatorToken })
await sleep(300)
for (const c of [holder, capB, spec]) show(c, 'hello')

holder.send({ type: 'ready' })
capB.send({ type: 'ready' })
await sleep(200)
show(spec, 'both ready')

const actor = (team) => (team === 'A' ? holder : capB)
let n = 0
for (let i = 0; i < 20; i++) {
  const s = holder.last
  const who = actor(s.turn)
  who.send({ type: 'hover', champion: champions[n] })
  await sleep(60)
  if (i === 7) show(spec, 'hover seen by the spectator')
  who.send({ type: 'lock' })
  await sleep(60)
  n++
  if (i === 9) {
    // the camp that just locked changes its mind
    const t = who === holder ? 'A' : 'B'
    who.send({ type: 'undo' })
    await sleep(100)
    show(spec, `undo by ${t}`)
    const again = actor(holder.last.turn)
    again.send({ type: 'hover', champion: champions[n++] })
    await sleep(60)
    again.send({ type: 'lock' })
    await sleep(60)
  }
}
show(holder, 'draft done (grace window)')
console.log('locked events seen by the spectator:', spec.locked)

console.log('waiting for the 10 s grace window...')
await sleep(10_500)
show(holder, 'lanes')
const lanes = holder.last.games[0].lanes
console.log('prefilled lanes A:', lanes.A.join(' '))
holder.send({ type: 'lanes', ordre: [lanes.A[1], lanes.A[0], ...lanes.A.slice(2)] })
holder.send({ type: 'lanesDone' })
capB.send({ type: 'lanesDone' })
await sleep(300)
show(spec, 'after lanes')
console.log('swapped lanes A:', spec.last.games[0].lanes.A.join(' '))
console.log('history entries:', spec.last.history.length, '| errors:', JSON.stringify({ holder: holder.errors, capB: capB.errors, spec: spec.errors }))
// a spectator action must be refused
spec.send({ type: 'lock' })
await sleep(200)
console.log('spectator lock ->', spec.errors.at(-1))
for (const c of [holder, capB, spec]) c.ws.close()
