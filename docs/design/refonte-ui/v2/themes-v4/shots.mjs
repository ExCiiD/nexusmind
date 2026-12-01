import { createRequire } from 'node:module';
const require = createRequire('D:/DEV/NexusMind/NexusMind/package.json');
const { chromium } = require('playwright');
const B = 'file:///D:/DEV/NexusMind/NexusMind/docs/design/refonte-ui/v2/43-themes.html';
const O = 'D:/DEV/NexusMind/NexusMind/docs/design/refonte-ui/v2/';
const b = await chromium.launch({ channel: 'msedge' });
const errs = [];
for (const [q, f, h, full] of [['?board=1', '43-themes.png', 900, true], ['', '43-themes-apparence.png', 900, false], ['?demo=gris', '43-themes-perso-alerte.png', 900, false], ['?t=latte', '43-themes-apparence-latte.png', 900, false]]) {
  const p = await b.newPage({ viewport: { width: 1440, height: h } }); p.on('pageerror', (e) => errs.push(f + ': ' + e.message));
  await p.goto(B + q); await p.waitForLoadState('networkidle'); await p.waitForTimeout(300);
  await p.screenshot({ path: O + f, fullPage: full }); await p.close();
}
await b.close(); console.log(errs.length ? errs.join('\n') : 'ok');
