#!/usr/bin/env node
/**
 * Repair for docs/audits/BUG_SESSION_EQUIPE_CUSTOMS_01-12.md (30/11/2026): the custom games played during the team
 * session went into an automatic solo session. Moves them to the off-session container (team context, out of the solo
 * KPIs, still in History) and deletes the automatic solo session if it ends empty.
 *
 * DRY RUN by default: prints what it would do. `--apply` writes, after an online backup next to the DB.
 * Run with Ascend CLOSED (the sync triggers record the changes; the app pushes them at its next start).
 * Options: --db <path> (default %APPDATA%/nexusmind/data/nexusmind.db), --session <id>, --games <id,id,...>.
 * The PROD side (team_session_games) is only printed: it needs the user's go and runs from the Supabase console.
 */
import { DatabaseSync, backup } from 'node:sqlite'
import { execSync } from 'node:child_process'
import { join } from 'node:path'

const arg = (name, fallback) => {
  const i = process.argv.indexOf(name)
  return i > 0 ? process.argv[i + 1] : fallback
}
const APPLY = process.argv.includes('--apply')
const DB = arg('--db', join(process.env.APPDATA ?? '', 'nexusmind', 'data', 'nexusmind.db'))
const SESSION = arg('--session', 'cmx3nf2p601ahvab8wj7g0gn3')
// Games 1 and 2 ended inside the team session (19:00-21:00 UTC). Game 3 started at 21:01, after it: add its id only
// if the user says it was part of the scrim.
const GAMES = (arg('--games', '') || '').split(',').filter(Boolean)
const OFF = '__review_only__'
const TEAM_SESSION = '138f70bb-65c5-42ed-8a3e-9aec8c594eec'

if (APPLY) {
  try {
    const out = execSync('tasklist /FI "IMAGENAME eq Ascend.exe" /NH', { encoding: 'utf8' })
    if (/Ascend\.exe/i.test(out)) { console.error('Ascend is running: close it first.'); process.exit(1) }
  } catch { /* not on Windows: trust the user */ }
}

const db = new DatabaseSync(DB, { readOnly: !APPLY })
const session = db.prepare('SELECT id, userId, autoStarted, status FROM Session WHERE id = ?').get(SESSION)
if (!session) { console.error(`Session ${SESSION} not found.`); process.exit(1) }
const games = db.prepare('SELECT id, matchId, champion, gameEndAt FROM Game WHERE sessionId = ? ORDER BY gameEndAt').all(SESSION)
console.log(`Session ${SESSION} (autoStarted=${session.autoStarted}, ${session.status}): ${games.length} game(s)`)
for (const g of games) console.log(`  ${g.id} ${g.matchId} ${g.champion} ended ${new Date(Number(g.gameEndAt) || g.gameEndAt).toISOString()}`)
const toMove = GAMES.length ? games.filter((g) => GAMES.includes(g.id)) : games.filter((g) => {
  const end = Number(g.gameEndAt) || Date.parse(g.gameEndAt)
  return end >= Date.parse('2026-11-30T19:00:00Z') && end <= Date.parse('2026-11-30T21:05:00Z')
})
const off = db.prepare('SELECT id FROM Session WHERE userId = ? AND objectiveId = ?').get(session.userId, OFF)
console.log(`\nWould move ${toMove.length} game(s) to the off-session container ${off?.id ?? '(created)'}: ${toMove.map((g) => g.champion).join(', ')}`)
const left = games.length - toMove.length
console.log(left === 0 && session.autoStarted ? `Would delete the empty automatic session ${SESSION}.` : `Session ${SESSION} keeps ${left} game(s).`)

console.log('\nPROD (needs the user\'s go, Supabase SQL editor), the real ids from the game logs:')
console.log(`  insert into team_session_games (session_id, match_id) values ('${TEAM_SESSION}', 'EUW1_8061794095'), ('${TEAM_SESSION}', 'EUW1_8061870769') on conflict do nothing;`)

if (!APPLY) { console.log('\nDry run: nothing written. Re-run with --apply (Ascend closed) to write.'); process.exit(0) }

const bak = DB.replace(/\.db$/, `-before-repair-team-customs-${Date.now()}.db`)
await backup(db, bak)
console.log(`\nBackup: ${bak}`)
let offId = off?.id
db.exec('BEGIN')
try {
  if (!offId) {
    offId = `repair${Date.now().toString(36)}`
    db.prepare("INSERT INTO Session (id, userId, date, objectiveId, status, sessionConclusion) VALUES (?, ?, ?, ?, 'closed', 'System container for games played outside any session.')").run(offId, session.userId, Date.now(), OFF)
  }
  const move = db.prepare('UPDATE Game SET sessionId = ?, isSessionEligible = 0 WHERE id = ? AND sessionId = ?')
  for (const g of toMove) move.run(offId, g.id, SESSION)
  if (left === 0 && session.autoStarted) db.prepare('DELETE FROM Session WHERE id = ?').run(SESSION)
  db.exec('COMMIT')
  console.log('Done.')
} catch (err) {
  db.exec('ROLLBACK')
  console.error('Rolled back:', err.message)
  process.exit(1)
}
