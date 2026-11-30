// Cumulative roster roles: do the Lobby and Management (overview + groups) show the same starter / sub / no-role list?
import { chromium } from 'playwright'
const b = await chromium.launch({ channel: 'msedge' })
const grab = async (hash) => {
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } })
  await p.addInitScript(() => { localStorage.setItem('nexusmind_lang', 'fr'); localStorage.setItem('ascend_color_theme', 'or') })
  await p.goto('http://localhost:5199/#/' + hash); await p.waitForTimeout(3200)
  const t = await p.evaluate(() => (document.querySelector('main') || document.body).innerText)
  await p.close(); return t
}
const names = ['Kaito', 'Vexa', 'Nyra', 'Rook', 'Lumi', 'Mira', 'Sora', 'Nyx', 'Talon', 'Saphir', 'Kestrel', 'Orion']
for (const h of ['team-space', 'management?tab=overview', 'management?tab=groups', 'team']) {
  const t = await grab(h)
  const lines = t.split('\n').map((s) => s.trim()).filter(Boolean)
  const out = {}
  for (const n of names) { const i = lines.findIndex((l) => l.startsWith(n)); if (i >= 0) out[n] = lines.slice(i, i + 3).join(' | ').slice(0, 80) }
  const roleWords = (t.match(/\b(Titulaires?|Subs?|Sans rôle|Remplaçants?|Coach|Analyste|Manager|Capitaine)\b[^\n]{0,20}/g) || []).slice(0, 12)
  console.log('==', h, JSON.stringify(roleWords), '\n', JSON.stringify(out))
}
await b.close()
