// v2/38 · Lot 13 : Stats collectives, affichage amélioré. Same data as today, presented better.
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const require = createRequire('D:/DEV/NexusMind/NexusMind/package.json');
const { chromium } = require('playwright');
const TH = require('D:/DEV/NexusMind/NexusMind/docs/design/refonte-ui/themes-v3/themes-v3.json');
const OUT = 'D:/DEV/NexusMind/NexusMind/docs/design/refonte-ui/v2/38-stats-collectives';
const V = '16.23.1', ICON = (id) => `https://ddragon.leagueoflegends.com/cdn/${V}/img/champion/${id}.png`;
const fr = (n, d = 0) => n.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }).replace(/\u202f/g, '\u2009');

// Today's numbers (harness capture, 63 parties). Columns kept 1:1.
const COLS = [['Parties', 'g', 0], ['WR', 'wr', 0, '%'], ['K', 'k', 1], ['D', 'd', 1], ['A', 'a', 1], ['KDA', 'kda', 2], ['CS', 'cs', 0], ['CS/M', 'csm', 1], ['Gold', 'gold', 0], ['G/M', 'gm', 0], ['Dmg', 'dmg', 1, 'k'], ['Dmg/M', 'dmgm', 0], ['Tank', 'tank', 1, 'k'], ['%Tank', 'ptank', 1, '%'], ['KP', 'kp', 0, '%'], ['%Gold', 'pgold', 1, '%'], ['%Dmg', 'pdmg', 1, '%'], ['Eff.', 'eff', 1], ['XP/M', 'xpm', 0], ['VS', 'vs', 1], ['WP', 'wp', 1], ['WK', 'wk', 1], ['Pink', 'pink', 1]];
const GROUPS = [['Bilan', 2], ['Combat', 4], ['Économie', 4], ['Impact', 9], ['Vision', 4]];
const P = [
  { n: 'Kaito', r: 'Top', g: 63, wr: 59, k: 3.5, d: 3.2, a: 6.8, kda: 3.24, cs: 223, csm: 7.3, gold: 12327, gm: 404, dmg: 22.7, dmgm: 744, tank: 31.3, ptank: 29.8, kp: 54, pgold: 20.6, pdmg: 21.4, eff: 1.8, xpm: 531, vs: 23.1, wp: 11.5, wk: 3.1, pink: 2.0, t: [52, 55, 50, 58, 61, 57, 63, 62] },
  { n: 'Vexa', r: 'Jungle', g: 59, wr: 51, k: 5.0, d: 4.0, a: 10.1, kda: 3.81, cs: 171, csm: 5.6, gold: 11429, gm: 375, dmg: 17.7, dmgm: 581, tank: 32.7, ptank: 32.0, kp: 71, pgold: 19.6, pdmg: 16.6, eff: 1.6, xpm: 476, vs: 39.5, wp: 9.0, wk: 7.9, pink: 4.4, t: [60, 58, 55, 52, 50, 48, 47, 49] },
  { n: 'Nyra', r: 'Mid', g: 63, wr: 49, k: 6.3, d: 3.1, a: 6.8, kda: 4.18, cs: 242, csm: 7.9, gold: 13551, gm: 444, dmg: 27.3, dmgm: 896, tank: 17.8, ptank: 16.9, kp: 66, pgold: 22.4, pdmg: 27.1, eff: 2.0, xpm: 520, vs: 28.3, wp: 12.4, wk: 3.3, pink: 2.8, t: [45, 44, 47, 49, 48, 51, 50, 52] },
  { n: 'Rook', r: 'ADC', g: 62, wr: 56, k: 8.0, d: 3.6, a: 6.0, kda: 3.86, cs: 259, csm: 8.5, gold: 15239, gm: 500, dmg: 29.4, dmgm: 964, tank: 13.8, ptank: 13.4, kp: 68, pgold: 24.4, pdmg: 29.4, eff: 1.9, xpm: 491, vs: 24.1, wp: 10.3, wk: 2.5, pink: 1.9, t: [50, 53, 55, 54, 57, 58, 56, 60] },
  { n: 'Lumi', r: 'Support', g: 63, wr: 54, k: 1.5, d: 4.4, a: 14.4, kda: 3.61, cs: 34, csm: 1.1, gold: 8328, gm: 273, dmg: 5.6, dmgm: 185, tank: 8.0, ptank: 7.9, kp: 72, pgold: 13.0, pdmg: 5.5, eff: 0.7, xpm: 376, vs: 77.8, wp: 33.3, wk: 9.4, pink: 8.0, t: [55, 54, 52, 55, 53, 56, 54, 55] },
];
const TRIAL = { n: 'Talon#7781', r: 'ADC', tag: 'Essai', g: 6, wr: 67, k: 6.8, d: 2.7, a: 7.2, kda: 5.2, cs: 236, csm: 7.9, gold: 12900, gm: 431, dmg: 24.3, dmgm: 812, tank: 14.2, ptank: 12.0, kp: 68, pgold: 26.0, pdmg: 31.0, eff: 1.9, xpm: 498, vs: 28.0, wp: 11.0, wk: 4.0, pink: 2.3 };
// Role reference (Emerald, same split) for the 6 key columns, as the app already uses for objectives.
const REF = { Top: { kda: 2.9, csm: 7.4, gm: 395, dmgm: 690, kp: 52, vs: 22 }, Jungle: { kda: 3.4, csm: 5.6, gm: 380, dmgm: 520, kp: 68, vs: 33 }, Mid: { kda: 3.3, csm: 7.9, gm: 420, dmgm: 760, kp: 62, vs: 24 }, ADC: { kda: 3.4, csm: 8.3, gm: 445, dmgm: 820, kp: 64, vs: 22 }, Support: { kda: 3.2, csm: 1.2, gm: 270, dmgm: 240, kp: 70, vs: 70 } };
const KEY = new Set(['kda', 'csm', 'gm', 'dmgm', 'kp', 'vs']);

function page(T, { full = true } = {}) {
  const val = (p, [_, k, d, u]) => `${fr(p[k], d)}${u === '%' ? '\u2009%' : u === 'k' ? 'k' : ''}`;
  const tint = (p, k) => {
    const ref = REF[p.r]?.[k]; if (!KEY.has(k) || ref == null || p.g < 5) return '';
    const dv = (p[k] - ref) / ref; if (Math.abs(dv) < 0.05) return '';
    const a = Math.min(0.32, Math.abs(dv) * 0.9); const c = dv > 0 ? T.win : T.grave;
    return ` style="background:color-mix(in oklab, ${c} ${Math.round(a * 100)}%, transparent)" title="${dv > 0 ? '+' : '−'}${Math.round(Math.abs(dv) * 100)} % vs repère ${p.r}"`;
  };
  const spark = (t, w = 64, h = 18) => { const lo = 40, hi = 66; const pts = t.map((v, i) => `${(i * (w - 4) / (t.length - 1) + 2).toFixed(1)},${(h - 2 - (v - lo) / (hi - lo) * (h - 4)).toFixed(1)}`); const last = pts.at(-1).split(','); return `<svg width="${w}" height="${h}"><polyline points="${pts.join(' ')}" fill="none" stroke="${T.textLow}" stroke-width="1.5"/><circle cx="${last[0]}" cy="${last[1]}" r="2.5" fill="${T.textHi}"/></svg>`; };
  const trend = (t) => { const d = t.at(-1) - t[0]; return `<span class="dl" style="color:${d >= 3 ? T.win : d <= -3 ? T.grave : T.textLow}">${d >= 3 ? '▲' : d <= -3 ? '▼' : '='}${d >= 3 || d <= -3 ? ' ' + Math.abs(d) : ''}</span>`; };
  const row = (p, extra = '') => `<tr${extra}><td class="pl"><b>${p.n}</b>${p.tag ? `<span class="tag">${p.tag}</span>` : ''}<small>${p.r}</small></td><td class="sp">${p.t ? spark(p.t) + trend(p.t) : '<small class="few">courbe dès 4 semaines</small>'}</td>${COLS.map((c) => `<td class="n${c[1] === 'wr' ? ' wr' : ''}"${tint(p, c[1])}>${val(p, c)}</td>`).join('')}</tr>`;
  const head = `<thead><tr class="gh"><th colspan="2"></th>${GROUPS.map(([g, n]) => `<th colspan="${n}">${g}</th>`).join('')}</tr><tr><th class="pl">Joueur</th><th>8 sem.</th>${COLS.map(([l, k]) => `<th class="n${k === 'wr' ? ' sorted' : ''}${KEY.has(k) ? ' key' : ''}">${l}${k === 'wr' ? ' ▾' : ''}</th>`).join('')}</tr></thead>`;
  const sorted = [...P].sort((a, b) => b.wr - a.wr);
  const team = { n: 'Équipe', r: '63 parties', g: 63, wr: 62, k: 24.3, d: 18.3, a: 44.1, kda: 3.7, cs: 929, csm: 30.4, gold: 60874, gm: 1996, dmg: 102.7, dmgm: 3370, tank: 103.6, ptank: 100, kp: 66, pgold: 100, pdmg: 100, eff: 1.6, xpm: 2394, vs: 192.8, wp: 76.5, wk: 26.2, pink: 19.1 };
  const table = `<div class="tw"><table class="big">${head}<tbody>${sorted.map((p) => row(p)).join('')}${row(TRIAL, ' class="first gr"')}<tr class="tot"><td class="pl"><b>Équipe</b><small>total ou moyenne</small></td><td></td>${COLS.map((c) => `<td class="n">${['ptank', 'pgold', 'pdmg'].includes(c[1]) ? '—' : val(team, c)}</td>`).join('')}</tr></tbody></table></div>`;

  // KPI row
  const wk = [55, 58, 54, 60, 59, 63, 61, 66];
  const kpiSpark = (t, lo, hi, w = 96) => { const h = 30; const pts = t.map((v, i) => `${(i * (w - 6) / (t.length - 1) + 3).toFixed(1)},${(h - 3 - (v - lo) / (hi - lo) * (h - 6)).toFixed(1)}`); const l = pts.at(-1).split(','); return `<svg width="${w}" height="${h}"><polyline points="${pts.join(' ')}" fill="none" stroke="${T.text}" stroke-width="1.5"/><circle cx="${l[0]}" cy="${l[1]}" r="3" fill="${T.accent}"/></svg>`; };
  const kpi = (lab, v, sub, d, t) => `<div class="kpi"><span class="kl">${lab}</span><div class="kv"><b>${v}</b>${t || ''}</div><span class="ks">${sub}${d ? ` · <em style="color:${d[0] === '+' ? T.win : d[0] === '−' ? T.grave : T.textLow}">${d}</em>` : ''}</span></div>`;
  const kpis = `<div class="kpis">
${kpi('Winrate ensemble', '62\u2009%', '39 V · 24 D', '+4 pts vs les 30 j d’avant', kpiSpark(wk, 50, 70))}
${kpi('Parties', '63', `<span class="seg3"><i style="flex:42;background:${T.text}"></i><i style="flex:15;background:${T.textLow}"></i><i style="flex:6;background:${T.ruleStrong}"></i></span>42 flex · 15 scrim · 6 tournoi`, '')}
${kpi('KDA équipe', '3,7', '24,3 / 18,3 / 44,1 par partie', '+0,3', kpiSpark([3.2, 3.4, 3.3, 3.5, 3.6, 3.5, 3.8, 3.7], 3, 4))}
${kpi('Gold / min équipe', fr(1996), 'Dmg / min équipe 3\u2009370', '+48', kpiSpark([1900, 1930, 1920, 1950, 1970, 1960, 2010, 1996], 1880, 2030))}
${kpi('Vision / partie', fr(192.8, 1), '76,5 wards posées · 26,2 détruites', '−6,1', kpiSpark([201, 199, 198, 196, 197, 194, 193, 192.8], 188, 204))}
</div>`;

  // Shares: one meter list, dumbbell %Gold → %Dmg, then %Tank and KP on shared scales
  const W = 170, X = (v, hi) => 8 + v / hi * (W - 16);
  const share = `<div class="card"><div class="ch"><h3>Qui porte l’équipe</h3><span>Part de chaque joueur dans le total de l’équipe, par partie (moyenne). Remplace les 3 donuts et les barres de KP.</span></div>
<table class="shr"><thead><tr><th></th><th>Gold → Dégâts <small><i class="sw" style="background:${T.textLow}"></i>% Gold <i class="sw" style="background:${T.accent}"></i>% Dmg</small></th><th>Eff.</th><th>% Tank</th><th>KP</th></tr></thead><tbody>
${[...P].sort((a, b) => b.pdmg - a.pdmg).map((p) => { const g = X(p.pgold, 32), d = X(p.pdmg, 32), up = p.pdmg >= p.pgold;
  return `<tr><td class="pl"><b>${p.n}</b><small>${p.r}</small></td>
<td><svg width="${W}" height="22"><line x1="8" x2="${W - 8}" y1="11" y2="11" stroke="${T.rule}"/><line x1="${g}" x2="${d}" y1="11" y2="11" stroke="${up ? T.win : T.grave}" stroke-width="3"/><circle cx="${g}" cy="11" r="4.5" fill="${T.textLow}"/><circle cx="${d}" cy="11" r="5" fill="${T.accent}"/></svg><span class="sv">${fr(p.pgold, 1)} → <b>${fr(p.pdmg, 1)}\u2009%</b></span></td>
<td class="n"><b>${fr(p.eff, 1)}</b></td>
<td><span class="mb"><i style="width:${p.ptank / 35 * 100}%"></i></span><span class="sv">${fr(p.ptank, 1)}\u2009%</span></td>
<td><span class="mb"><i style="width:${p.kp}%"></i></span><span class="sv">${p.kp}\u2009%</span></td></tr>`; }).join('')}</tbody></table>
<p class="note">Rook et Nyra rendent plus de dégâts que le gold qu’ils prennent (trait vert) ; Vexa et Lumi en rendent moins, normal pour leur rôle : la colonne Eff. le dit en un chiffre.</p></div>`;

  // Player detail (the Stats Flex card, opened from a row)
  const champs = [['Jinx', 9, 5], ['Kaisa', 7, 4], ['Ezreal', 5, 4], ['Xayah', 4, 2], ['Varus', 3, 1]];
  const det = `<div class="card"><div class="ch"><h3>Rook · ADC</h3><span>Ouvert depuis la ligne du tableau : le détail de la carte Stats Flex d’aujourd’hui, avec les repères.</span></div>
<div class="det"><div><div class="mini">${[['KDA', '3,86', '8,0 / 3,6 / 6,0', 3.4, 3.86], ['CS/min', '8,5', '259 par partie', 8.3, 8.5], ['Gold/min', '500', '15\u2009239 par partie', 445, 500], ['Dégâts/min', '964', '29,4k par partie', 820, 964], ['Encaissés', '13,8k', '13,4 % de l’équipe'], ['Score CC', '6', ''], ['Vision', '24,1', '10,3 posées · 2,5 détruites · 1,9 pinks', 22, 24.1], ['KP', '68 %', 'repère ADC 64 %', 64, 68], ['XP/min', '491', '']].map(([l, v, s, r, x]) => `<div class="mt"><span>${l}</span><b>${v}</b><small>${s}${r != null ? ` <em style="color:${x >= r * 1.05 ? T.win : x <= r * 0.95 ? T.grave : T.textLow}">${x >= r ? '+' : '−'}${Math.round(Math.abs(x - r) / r * 100)} % vs repère</em>` : ''}</small></div>`).join('')}</div></div>
<div class="det2"><div><div class="sub">Par champion</div><table class="chp"><tbody>${champs.map(([c, w, l]) => { const wr = Math.round(w / (w + l) * 100); return `<tr><td><img src="${ICON(c)}">${c === 'Kaisa' ? 'Kai’Sa' : c}</td><td class="n">${w} V · ${l} D</td><td><span class="mb"><i style="width:${wr}%;background:${wr >= 55 ? T.win : wr >= 48 ? T.textLow : T.grave}"></i></span></td><td class="n"><b>${wr}\u2009%</b></td></tr>`; }).join('')}</tbody></table>
</div><div><div class="sub">Winrate par semaine</div>${kpiSpark(P[3].t, 45, 65, 200)}<p class="note" style="margin-top:4px">50 % → 60 % sur 8 semaines</p></div></div></div></div>`;

  const states = `<div class="grid3">
<div class="card st"><div class="sub">Peu de parties</div><table class="big"><tbody><tr class="gr few2"><td class="pl"><b>Saphir#EUW</b><span class="tag">Essai</span><small>Mid</small></td><td class="sp"><small class="few">peu de parties</small></td><td class="n">3</td><td class="n">33 %</td><td class="n">2,90</td><td class="n">7,2</td><td class="n">688</td><td class="n">61 %</td></tr></tbody></table><p class="note">Moins de 5 parties : la ligne passe en retrait, sans teinte de repère ni courbe, avec « peu de parties ».</p></div>
<div class="card st"><div class="sub">Source vide</div><div class="empty"><b>Aucun tournoi importé</b><span>Les stats tournoi apparaissent dès qu’une partie est importée.</span><a>Importer des parties ›</a></div></div>
<div class="card st"><div class="sub">Calcul en cours</div><div class="sk"><i style="width:70%"></i><i style="width:90%"></i><i style="width:60%"></i><i style="width:80%"></i></div><p class="note">« Calcul… 46 parties sur 63 » : les chiffres déjà connus restent affichés, la barre suit l’avancée.</p></div></div>`;

  const phone = `<div class="phone"><div class="ph-h">Stats collectives</div><div class="chipsrc"><span class="on">Tout</span><span>Flex</span><span>Scrim</span><span>Tournoi</span></div>
<div class="pk"><div><span>WR</span><b>62\u2009%</b><em style="color:${T.win}">+4 pts</em></div><div><span>Parties</span><b>63</b><em>39 V 24 D</em></div><div><span>KDA</span><b>3,7</b><em style="color:${T.win}">+0,3</em></div><div><span>Vision</span><b>193</b><em style="color:${T.grave}">−6,1</em></div></div>
${sorted.slice(0, 4).map((p) => `<div class="pc"><div><b>${p.n}</b><small>${p.r} · ${p.g} parties</small></div><div class="pcs"><span>WR <b>${p.wr}\u2009%</b></span><span>KDA <b>${fr(p.kda, 2)}</b></span><span>Dmg/M <b>${p.dmgm}</b></span></div>${spark(p.t, 56, 16)}</div>`).join('')}
<div class="pl2">Tableau complet (23 colonnes) ›</div><small class="note">Le nom reste collé à gauche quand on fait défiler les colonnes.</small></div>`;

  const css = `*{box-sizing:border-box}body{margin:0;background:${T.ground};color:${T.text};font:14px "Segoe UI",system-ui,sans-serif;width:1440px}
.app{display:flex}aside{width:232px;background:${T.sidebar};border-right:1px solid ${T.rule};padding:20px 8px;flex:none}
.logo{font:700 20px Bahnschrift;color:${T.textHi};margin:0 12px 24px}.logo b{color:${T.accent}}.g{font-size:12px;color:${T.textLow};margin:18px 12px 6px}.it{padding:6px 12px;border-radius:6px}.it.on{background:${T.sidebarActive};color:${T.sidebarActiveText};font-weight:600}
main{flex:1;min-width:0;padding:28px 32px 40px}h1{font:700 30px Bahnschrift;color:${T.textHi};margin:0}.lead{color:${T.textLow};font-size:13px;margin:4px 0 0}
.bar1{display:flex;align-items:center;gap:10px;margin-top:18px;padding-bottom:14px;border-bottom:1px solid ${T.rule};flex-wrap:wrap}
.segc{display:flex;border:1px solid ${T.rule};border-radius:6px;overflow:hidden}.segc span{padding:6px 14px;font-size:13px}.segc span+span{border-left:1px solid ${T.rule}}.segc .on{background:${T.sidebarActive};color:${T.sidebarActiveText};font-weight:600}
.dd{border:1px solid ${T.ruleStrong};border-radius:6px;padding:6px 12px;font-size:13px;color:${T.textHi}}.dd small{color:${T.textLow}}.sp1{margin-left:auto}.btn{background:${T.accent};color:${T.onAccent};border-radius:6px;padding:7px 14px;font-weight:600;font-size:13px}.upd{font-size:12px;color:${T.textLow}}
.kpis{display:grid;grid-template-columns:1.3fr 1fr 1fr 1fr 1fr;gap:0;margin-top:18px;border-bottom:1px solid ${T.rule};padding-bottom:16px}.kpi{padding:0 16px;display:flex;flex-direction:column;gap:4px}.kpi:first-child{padding-left:0}.kpi+.kpi{border-left:1px solid ${T.rule}}
.kl{font-size:12px;color:${T.textLow}}.kv{display:flex;align-items:flex-end;gap:10px;white-space:nowrap}.kv b{font:700 34px/1 Bahnschrift;font-stretch:condensed;color:${T.textHi};font-variant-numeric:tabular-nums}.kpi:first-child .kv b{font-size:44px}.ks{font-size:12px;color:${T.textLow}}.ks em{font-style:normal;font-weight:600}
.seg3{display:flex;gap:2px;height:6px;border-radius:2px;overflow:hidden;margin:6px 0 6px}
.sec{display:flex;align-items:baseline;gap:12px;margin:22px 0 8px}.sec h2{font:700 18px Bahnschrift;color:${T.textHi};margin:0}.sec span{font-size:12px;color:${T.textLow}}.sec .r{margin-left:auto}
.legend{display:flex;gap:14px;align-items:center;font-size:11px;color:${T.textLow}}.legend i{display:inline-block;width:14px;height:10px;border-radius:2px;margin-right:5px;vertical-align:-1px}
.tw{overflow:hidden}table.big{border-collapse:collapse;width:100%;font-size:12px;font-variant-numeric:tabular-nums}.big th{font-weight:600;color:${T.textLow};font-size:11px;padding:5px 4px;text-align:right;white-space:nowrap}.big th.pl{text-align:left}.big th.key{color:${T.text}}.big th.sorted{color:${T.accent}}
.big tr.gh th{text-align:center;color:${T.textLow};font-weight:400;border-bottom:1px solid ${T.rule};letter-spacing:.04em;font-size:10px;text-transform:uppercase}.big thead tr:last-child th{border-bottom:1px solid ${T.ruleStrong}}
.big td{padding:7px 4px;border-bottom:1px solid ${T.rule};color:${T.text};text-align:right;white-space:nowrap}.big td.pl{text-align:left;position:sticky;left:0;background:${T.ground};padding-right:10px}.big td.pl b{color:${T.textHi};font-size:13px}.big td.pl small{display:block;color:${T.textLow};font-size:11px}.big td.wr{color:${T.textHi};font-weight:600}
.big td.sp{text-align:left;padding-right:8px}.big td.sp svg{vertical-align:middle}.dl{font-size:10px;font-weight:600;margin-left:4px}.few{color:${T.textLow};font-size:11px}
.big tr.first td{border-top:1px solid ${T.ruleStrong}}.big tr.gr td.n{color:${T.textLow}}.big tr.tot td{color:${T.textHi};font-weight:600;border-bottom:0;border-top:1px solid ${T.ruleStrong}}
.tag{font-size:10px;font-weight:600;color:${T.accent};border:1px solid ${T.accent};border-radius:4px;padding:0 5px;margin-left:6px}
.grid2{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:20px;margin-top:20px}.card{border:1px solid ${T.rule};border-radius:8px;padding:16px 18px;background:${T.surface}}.ch{display:flex;flex-direction:column;gap:2px;margin-bottom:10px}.ch h3{font:700 17px Bahnschrift;color:${T.textHi};margin:0}.ch span{font-size:12px;color:${T.textLow}}
table.shr{border-collapse:collapse;width:100%;font-size:12px;font-variant-numeric:tabular-nums}.shr th{text-align:left;font-weight:600;color:${T.textLow};font-size:11px;padding:4px}.shr th small{font-weight:400;margin-left:8px}.sw{display:inline-block;width:8px;height:8px;border-radius:4px;margin:0 4px 0 6px}
.shr td{padding:5px 4px;border-bottom:1px solid ${T.rule};white-space:nowrap}.shr td svg{vertical-align:middle}.shr td.pl b{color:${T.textHi};font-size:13px;display:block}.shr td.pl small{color:${T.textLow};font-size:11px}.shr td.n{text-align:right}.shr b{color:${T.textHi}}
.sv{font-size:11px;color:${T.text};margin-left:6px}.mb{display:inline-block;width:52px;height:5px;background:${T.rule};border-radius:3px;overflow:hidden;vertical-align:middle}.mb i{display:block;height:100%;background:${T.text};border-radius:3px}
.note{font-size:12px;color:${T.textLow};line-height:1.45;margin:10px 0 0}
.det{display:flex;flex-direction:column;gap:14px}.det2{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);gap:18px;align-items:start}.mini{display:grid;grid-template-columns:1fr 1fr 1fr;gap:1px;background:${T.rule};border:1px solid ${T.rule};border-radius:6px;overflow:hidden}.mt{background:${T.surface};padding:8px 10px;display:flex;flex-direction:column}.mt span{font-size:11px;color:${T.textLow}}.mt b{font:700 20px Bahnschrift;color:${T.textHi}}.mt small{font-size:10.5px;color:${T.textLow};line-height:1.35}.mt em{font-style:normal;font-weight:600;display:block}
.sub{font-size:11px;font-weight:600;color:${T.textLow};margin-bottom:6px}table.chp{border-collapse:collapse;width:100%;font-size:12px}.chp td{padding:4px;border-bottom:1px solid ${T.rule}}.chp td:first-child{display:flex;align-items:center;gap:8px;color:${T.textHi}}.chp img{width:22px;height:22px;border-radius:4px}.chp .n{text-align:right}.chp b{color:${T.textHi}}
.board{padding:40px 56px;border-top:1px solid ${T.rule}}.board h2{font:700 22px Bahnschrift;color:${T.textHi};margin:0 0 6px}.board>p{color:${T.textLow};font-size:13px;max-width:1150px;line-height:1.5;margin:0 0 14px}
.grid3{display:grid;grid-template-columns:1.3fr 1fr 1fr;gap:16px}.empty{border:1px dashed ${T.ruleStrong};border-radius:8px;padding:14px;display:flex;flex-direction:column;gap:4px}.empty b{color:${T.textHi}}.empty span{font-size:12px;color:${T.textLow}}.empty a{color:${T.accent};font-size:12px;margin-top:4px}
.sk{display:flex;flex-direction:column;gap:8px}.sk i{height:12px;border-radius:4px;background:${T.raised}}.few2 td{color:${T.textLow}!important}
.lower{display:grid;grid-template-columns:1fr 390px;gap:28px;align-items:start}
.phone{width:390px;border:1px solid ${T.ruleStrong};border-radius:22px;padding:18px 16px;background:${T.ground}}.ph-h{font:700 20px Bahnschrift;color:${T.textHi}}.chipsrc{display:flex;gap:6px;margin:10px 0}.chipsrc span{font-size:12px;border:1px solid ${T.rule};border-radius:12px;padding:3px 10px}.chipsrc .on{border-color:${T.accent};color:${T.accent}}
.pk{display:grid;grid-template-columns:1fr 1fr;gap:1px;background:${T.rule};border:1px solid ${T.rule};border-radius:8px;overflow:hidden}.pk div{background:${T.ground};padding:8px 10px;display:flex;flex-direction:column}.pk span{font-size:11px;color:${T.textLow}}.pk b{font:700 24px Bahnschrift;color:${T.textHi}}.pk em{font-style:normal;font-size:11px;font-weight:600;color:${T.textLow}}
.pc{display:grid;grid-template-columns:1fr auto;gap:4px 10px;padding:10px 0;border-bottom:1px solid ${T.rule}}.pc b{color:${T.textHi}}.pc small{display:block;font-size:11px;color:${T.textLow}}.pcs{grid-column:1;display:flex;gap:12px;font-size:12px;color:${T.textLow}}.pc svg{grid-row:1/3;grid-column:2;align-self:center}.pl2{color:${T.accent};font-size:13px;margin-top:12px}
.ba{columns:2;column-gap:40px;font-size:13px;line-height:1.5}.ba li{margin-bottom:6px;break-inside:avoid}.ba b{color:${T.textHi}}`;

  const side = [['Entraînement', ['Tableau de bord', 'Mon plan', 'Session', 'Enregistrements']], ['Analyse', ['Revue', 'Historique', 'Statistiques', 'Labo d’erreurs']], ['Équipe', ['Lobby d’équipe', 'Management', 'Coaching', 'Stats collectives', 'Sessions d’équipe', 'Essais']]];
  const main = `<h1>Stats collectives</h1><p class="lead">Ascend Esport · parties où au moins 3 joueurs du roster jouent ensemble, plus les scrims et tournois importés.</p>
<div class="bar1"><div class="segc"><span class="on">Toutes les sources</span><span>Flex</span><span>Scrim</span><span>Tournoi</span></div><div class="segc"><span>7 j</span><span class="on">30 j</span><span>Split</span></div>
<span class="dd">Joueurs affichés : 5 sur 12 ▾</span><span class="dd"><small>Min. ensemble</small> 3 ▾</span><span class="sp1 upd">Mis à jour il y a 4 min</span><span class="btn">↻ Actualiser</span></div>
${kpis}
<div class="sec"><h2>Joueurs</h2><span>Moyenne par partie · trié par WR, clique un en-tête pour trier, une ligne pour le détail</span><span class="r legend"><span><i style="background:color-mix(in oklab, ${T.win} 28%, transparent)"></i>au-dessus du repère du rôle</span><span><i style="background:color-mix(in oklab, ${T.grave} 28%, transparent)"></i>en dessous</span><span>repère : Emerald, même rôle · colonnes en clair</span></span></div>
${table}
<div class="grid2">${share}${det}</div>`;
  const shell = `<div class="app"><aside><div class="logo"><b>A</b>&nbsp; Ascend</div>${side.map(([g, its]) => `<div class="g">${g}</div>${its.map((i) => `<div class="it${i === 'Stats collectives' ? ' on' : ''}">${i}</div>`).join('')}`).join('')}</aside><main>${main}</main></div>`;
  const tail = full ? `<div class="board"><h2>États et mobile</h2><p>Mêmes données, quel que soit l’état. Sur téléphone, les 5 KPI d’abord, puis une carte par joueur avec ses 3 chiffres clés et sa courbe ; le tableau complet reste à un tap, avec le nom collé à gauche.</p>
<div class="lower"><div>${states}<h2 style="margin-top:28px">Avant → après</h2><ul class="ba">
<li><b>Aucun résumé</b> → 5 KPI en tête : WR ensemble (en grand), parties par source, KDA, gold/min, vision, chacun avec son écart aux 30 jours d’avant et sa courbe sur 8 semaines.</li>
<li><b>Chiffres sans repère</b> → les 6 colonnes clés (KDA, CS/M, G/M, Dmg/M, KP, VS) teintées selon l’écart au repère Emerald du rôle ; l’écart exact au survol.</li>
<li><b>Couleur par colonne</b> (%Tank bleu, KP vert, %Gold jaune, %Dmg rose) → texte neutre ; la couleur ne sert plus qu’à dire mieux ou moins bien.</li>
<li><b>Pas de tri</b> → tri par n’importe quel en-tête (WR par défaut), en-tête actif marqué.</li>
<li><b>Pas d’évolution</b> → une courbe WR sur 8 semaines par joueur, avec ▲▼ et l’écart.</li>
<li><b>3 donuts + barres KP</b> (15 chiffres sur un demi-écran) → « Qui porte l’équipe » : un tableau compact gold → dégâts (haltère), Eff., % Tank, KP, sur des échelles communes.</li>
<li><b>Onglets Flex / Scrim / Tournoi avec des mises en page différentes</b> → un sélecteur de source et la même page pour toutes ; la carte joueur de Stats Flex devient le détail d’une ligne, avec les repères.</li>
<li><b>Filtres sur deux lignes dans un encadré</b> → une seule barre : source, période, joueurs affichés, min. ensemble, actualiser.</li>
<li><b>Mobile : tableau de 25 colonnes</b> → KPI + cartes joueur, tableau complet à part avec le nom collé.</li>
<li><b>Aucune donnée retirée</b> : les 23 colonnes, les parts, les champions et les 9 moyennes par joueur restent.</li></ul></div>${phone}</div></div>` : '';
  return `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body>${shell}${tail}</body></html>`;
}

const b = await chromium.launch({ channel: 'msedge' });
for (const [id, file, full] of [['or', OUT, true], ['craie', OUT + '-craie', false]]) {
  const html = page(TH[id].tokens, { full });
  writeFileSync(file + '.html', html);
  const pg = await b.newPage({ viewport: { width: 1440, height: 900 } });
  await pg.goto('file:///' + file + '.html'); await pg.waitForLoadState('networkidle'); await pg.waitForTimeout(200);
  await pg.screenshot({ path: file + '.png', fullPage: true }); await pg.close();
}
await b.close(); console.log('ok');
