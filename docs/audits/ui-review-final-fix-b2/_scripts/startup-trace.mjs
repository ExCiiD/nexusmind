import { _electron as electron } from 'playwright'
const root = 'D:/DEV/NexusMind/NexusMind'
const t0 = Date.now(); const lines = []
const app = await electron.launch({ args: [root + '/out/main/index.js'], cwd: root, env: { ...process.env, NEXUSMIND_USER_DATA: process.argv[2], NEXUSMIND_CLOUD_DISABLED: '1', NEXUSMIND_DB_PATH: process.argv[2] + '/data/nexusmind.db' } })
const rec = (tag) => (d) => String(d).split('\n').filter(Boolean).forEach((l) => lines.push(`${Date.now() - t0}ms ${tag} ${l.slice(0, 150)}`))
app.process().stdout?.on('data', rec('out')); app.process().stderr?.on('data', rec('err'))
const w = await app.firstWindow(); lines.push(`${Date.now() - t0}ms WINDOW`)
await w.waitForSelector('main h1', { timeout: 30000 }).catch(() => {}); lines.push(`${Date.now() - t0}ms H1`)
await app.close()
console.log(lines.slice(0, 60).join('\n'))
