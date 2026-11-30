// Finds where a raw text shows on a route: node find-text.mjs <port> <route> <regex>  (prints the element and its parents' text)
import { chromium } from 'playwright'
const [port = '5199', route = 'coaching?tab=players', pat = 'MIDDLE'] = process.argv.slice(2)
const b = await chromium.launch({ channel: 'msedge' })
const p = await (await b.newContext({ viewport: { width: 1280, height: 800 }, locale: 'fr-FR' })).newPage()
await p.addInitScript(() => { localStorage.setItem('nexusmind_lang', 'fr'); localStorage.setItem('i18nextLng', 'fr') })
await p.goto(`http://localhost:${port}/#/${route}`)
await p.waitForTimeout(2500)
const out = await p.evaluate((src) => {
  const re = new RegExp(src)
  const hits = []
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  while (w.nextNode()) {
    const n = w.currentNode
    if (re.test(n.textContent)) {
      const e = n.parentElement
      hits.push({ tag: e.tagName, cls: String(e.className).slice(0, 80), text: n.textContent.trim().slice(0, 60), up: (e.parentElement?.parentElement?.innerText || '').replace(/\s+/g, ' ').slice(0, 120) })
    }
  }
  return hits
}, pat)
console.log(JSON.stringify(out, null, 1))
await b.close()
