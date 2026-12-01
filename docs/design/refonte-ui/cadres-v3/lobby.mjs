// Lot 14 rev. 3 · Lobby : tous les cadres à la même taille, nouveaux MVP et Grinder. Avant / après.
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const require = createRequire('D:/DEV/NexusMind/NexusMind/package.json');
const { chromium } = require('playwright');
const OUT = 'D:/DEV/NexusMind/NexusMind/docs/design/refonte-ui/v2/40-lobby-cadres';
const F = '../../../../src/assets/frames/', N = '../cadres-v3/';
const GEO = { addicted: [-3.04, -4.97, 106.84, 109.77], 'grinder-addicted': [-7.17, -6.62, 114.47, 116.99], 'mvp-addicted': [-4.94, -8.52, 109.74, 117.29], 'mvp-grinder': [-9.26, -13.07, 118.42, 118.5], triple: [-14.2, -19.53, 128.68, 129.92] };
const P = [['mvp', 'Kaelis', 'Mid', 'MVP'], ['grinder', 'Brann', 'Top', 'Grinder'], ['addicted', 'Vey', 'Jungle', 'Addicted'], ['mvp-grinder', 'Oskr', 'ADC', 'MVP + Grinder'], ['mvp-addicted', 'Mila', 'Support', 'MVP + Addicted'], ['grinder-addicted', 'Tonn', 'Mid', 'Grinder + Addicted'], ['triple', 'Nyx', 'Support', 'Les trois']];
const card = (f, n, r, after) => {
  const A = after ? ' after' : '';
  const g = after ? [0, 0, 100, 100] : (GEO[f] ?? [0, 0, 100, 100]);
  const src = after && (f === 'mvp' || f === 'grinder') ? N + f + '.webp' : F + f + '.webp';
  return `<div class="slot"><div class="card${A}"><div class="art"><i></i></div><b>${n}</b><small>${r} · Émeraude</small><div class="st"><span>KDA <b>3,4</b></span><span>WR <b>58 %</b></span></div>
  <div class="box"><img src="${src}" style="left:${g[0]}%;top:${g[1]}%;width:${g[2]}%;height:${g[3]}%"></div></div></div>`;
};
const row = (after) => `<div class="row">${P.map(([f, n, r, l]) => `<div class="cell">${card(f, n, r, after)}<span class="lab">${l}</span></div>`).join('')}</div>`;
const big = (f, l, s) => `<div class="bigc"><div class="pair"><div><img src="${F + f}.webp"><span>Avant</span></div><div><img src="${N + f}.webp"><span>Après</span></div></div><b>${l}</b><p>${s}</p></div>`;
const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><link href="https://fonts.googleapis.com/css2?family=Sofia+Sans:wght@400;600;700&family=Big+Shoulders+Display:wght@800&display=swap" rel="stylesheet"><style>
*{box-sizing:border-box;margin:0}body{background:#0D0A06;color:#D9CDB8;font:14px/1.45 "Sofia Sans";width:1440px;padding:44px 56px}
h1{font:800 34px "Big Shoulders Display";text-transform:uppercase;color:#F5E3BE;letter-spacing:.02em}h2{font:800 22px "Big Shoulders Display";text-transform:uppercase;color:#F5E3BE;margin:40px 0 4px;letter-spacing:.03em}.lead{color:#A8987D;max-width:1100px;margin-top:6px}
.row{display:flex;justify-content:space-between;margin-top:30px;padding:30px 10px 10px;background:linear-gradient(#16110b,#0D0A06);border:1px solid #3D2F1F;border-radius:10px}
.cell{display:flex;flex-direction:column;align-items:center;gap:26px}.slot{width:150px;height:250px;position:relative}
.card{position:absolute;inset:0;background:#1C140C;border-radius:8px;padding:10px;display:flex;flex-direction:column;gap:4px}.art{height:120px;border-radius:5px;background:linear-gradient(#3a3046,#1C140C);display:grid;place-items:end center}.art i{width:64px;height:84px;border-radius:32px 32px 0 0;background:#4a3d58}
.card b{color:#F5E3BE;font-size:15px;text-align:center}.card small{color:#A8987D;font-size:11.5px;text-align:center}.st{display:flex;justify-content:space-around;font-size:11px;color:#A8987D;margin-top:6px}.st b{font-size:12px}
.box{position:absolute;inset:-6%;pointer-events:none}.after .box{inset:-10% -10% -9% -10%}.card.after{padding:16px 16px 12px}.card.after .art{height:104px;margin-top:8px}.box img{position:absolute;filter:drop-shadow(0 4px 10px rgba(0,0,0,.55))}
.lab{font-size:12.5px;color:#A8987D}
.bigs{display:flex;gap:40px;margin-top:20px}.bigc{flex:1}.pair{display:flex;gap:18px}.pair div{display:flex;flex-direction:column;align-items:center;gap:6px}.pair img{height:340px}.pair span{font-size:12px;color:#A8987D}.bigc b{display:block;margin-top:10px;color:#F5E3BE;font-size:16px}.bigc p{color:#A8987D;max-width:520px}
</style></head><body>
<h1>Lobby · cadres de récompense</h1><p class="lead">Tous les cadres prennent la même place : la carte plus 10 % de chaque côté. Le contenu de la carte garde une marge de sécurité, pour que les cadres à couronne n’en cachent rien. MVP et Grinder passent au style peint des combos.</p>
<h2>Avant</h2><p class="lead">Chaque combo déborde selon son dessin (le triple de 14 à 20 %), MVP et Grinder sont de simples filets.</p>${row(false)}
<h2>Après</h2><p class="lead">Même boîte pour tous (carte + 10 %), le dessin est ajusté à la boîte ; le contenu de la carte est en retrait de 16 px. Les gemmes rouges restent la marque d’Addicted dans chaque combo.</p>${row(true)}
<h2>Les deux nouveaux cadres</h2><div class="bigs">${big('mvp', 'MVP · or et topaze', 'Tiré du cadre MVP + Addicted : mêmes feuillages et même métal doré ; les gemmes rouges d’Addicted deviennent des topazes ambrées.')}${big('grinder', 'Grinder · argent et saphir', 'Tiré du cadre Grinder + Addicted : même métal argenté et mêmes cristaux bleus ; les gemmes rouges deviennent des saphirs.')}</div>
</body></html>`;
writeFileSync(OUT + '.html', html);
const b = await chromium.launch({ channel: 'msedge' }); const pg = await b.newPage({ viewport: { width: 1440, height: 900 } });
await pg.goto('file:///' + OUT + '.html'); await pg.waitForLoadState('networkidle'); await pg.waitForTimeout(400);
await pg.screenshot({ path: OUT + '.png', fullPage: true }); await b.close(); console.log('ok');
