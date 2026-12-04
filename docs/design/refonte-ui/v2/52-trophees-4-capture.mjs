// The REAL Lobby page (harness #/team-space: TeamSpacePage, RosterTab, PlayerCard): Kaito's card turned over, and ONE addition: the « Palmarès » button
// on the existing back, a clone of the existing « Modifier » button (same component, same classes). Nothing else touched.
import { createRequire } from 'node:module';
const require = createRequire('D:/DEV/NexusMind/NexusMind/package.json');
const { chromium } = require('playwright');
const OUT = 'D:/DEV/NexusMind/NexusMind/docs/design/refonte-ui/v2/52-trophees-4-dos-carte';
const TROPHY = '<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/>';
const b = await chromium.launch({ channel: 'msedge' });
for (const [W, H] of [[1440, 900], [1024, 768], [1920, 1080]]) {
  const p = await b.newPage({ viewport: { width: W, height: H }, locale: 'fr-FR' });
  await p.goto('http://localhost:5199/#/team-space'); await p.waitForTimeout(12000);
  const before = await p.evaluate(() => document.querySelectorAll('button').length);
  // turn Kaito's card over with a real click on its front
  const name = p.locator('text=Kaito').first();
  await name.click({ force: true }); await p.waitForTimeout(1200);
  await p.mouse.move(2, 2); await p.waitForTimeout(600);
  const r = await p.evaluate((TROPHY) => {
    const edits = [...document.querySelectorAll('button')].filter((x) => x.textContent.trim() === 'Modifier' && x.offsetParent);
    const vis = edits.filter((x) => { const f = x.closest('[inert]'); return !f; });
    const edit = vis[0]; if (!edit) return 'no visible Modifier';
    const btn = edit.cloneNode(true);
    btn.lastChild.textContent = 'Palmarès';
    btn.lastChild && (btn.childNodes[btn.childNodes.length - 1].textContent = 'Palmarès');
    const svg = btn.querySelector('svg'); svg.innerHTML = TROPHY; svg.setAttribute('class', svg.getAttribute('class').replace('lucide-pen', 'lucide-trophy').replace('lucide-edit-2', 'lucide-trophy'));
    btn.setAttribute('data-mock-added', 'palmares');
    btn.style.outline = '2px dashed #F0C873'; btn.style.outlineOffset = '2px';
    edit.parentNode.insertBefore(btn, edit);
    edit.classList.remove('mt-auto'); edit.style.marginTop = '1.5cqw';
    return 'ok ' + edits.length;
  }, TROPHY);
  console.log(W, before, r);
  await p.screenshot({ path: OUT + (W === 1440 ? '' : '-' + W) + '.png' });
  await p.close();
}
await b.close();
