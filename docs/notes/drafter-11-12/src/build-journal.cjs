// Draft Sim › Journal : visionneuse simple (liste des séries, onglets de games, résultat de la draft comme dans la salle).
// node src/build-journal.cjs  -> src/12-draftsim-journal-visionneuse-<W>.html and 12b-...-export-<W>.html
const fs = require('fs')
const NAME = Object.fromEntries(require('./champs.json').champs.map((c) => [c.id, c.name]))
const nm = (id) => NAME[id] || id
const ic = (id) => { if (!fs.existsSync(`img/icon/${id}.png`)) throw new Error('icon ' + id); return `../img/icon/${id}.png` }
const BLUE = '#77B7FE', RED = '#FE9790'
// game 2 : bans dans leur ordre, picks dans l'ORDRE DES PICKS (pas des lanes)
const G = {
  B: { bans: ['Syndra', 'Ahri', 'Maokai', 'Zed', 'Lulu'], picks: ['Hecarim', 'Viktor', 'Braum', 'Kalista', 'Jax'] },
  R: { bans: ['Leona', 'Xayah', 'Camille', 'Nami', 'Yone'], picks: ['Nocturne', 'Cassiopeia', 'Ezreal', 'Fiora', 'Thresh'] },
}
const TEAMS = { B: { n: 'Ascend Esport', t: 'AE', s: 'Équipe bleue', c: BLUE, w: false }, R: { n: 'Karmine Academy', t: 'KA', s: 'Équipe rouge', c: RED, w: true } }

function col(side) {
  const t = TEAMS[side], g = G[side]
  const bans = g.bans.map((id) => `<div class="ban on" title="${nm(id)}"><img src="${ic(id)}"></div>`).join('')
  const picks = g.picks.map((id, i) => `<div class="pw" style="grid-row:${i + 1}"><div class="pick" style="--c:${t.c}"><div class="art" style="background-image:url(../img/splash/${id}.jpg)"></div><div class="shade v"></div><div class="pn">PICK ${i + 1}</div><div class="cn">${nm(id)}</div><div class="pl">&nbsp;</div></div></div>`).join('')
  return `<section class="col" style="--c:${t.c}"><div class="thead"><div class="logo">${t.t}</div><div style="min-width:0"><div class="nm">${t.n}</div><div class="sd">${t.s}</div></div><div class="wins"><b style="${t.w ? 'color:var(--win)' : 'color:var(--low)'}">${t.w ? '✓' : '✗'}</b><span>${t.w ? 'Victoire' : 'Défaite'}</span></div></div><div class="bans"><div class="lb">Bans</div>${bans}</div><div class="picks">${picks}</div></section>`
}

const SER = [
  ['KA', 'Karmine Academy', 'Scrim · jeu. 12 déc.', '2–1', ['b', 'r', 'b'], true],
  ['VA', 'Vitality Academy', 'Scrim · ven. 6 déc.', '2–0', ['b', 'b'], false],
  ['SO', 'Solary', 'Tournoi · mer. 4 déc.', '1–2', ['r', 'b', 'r'], false],
  ['KA', 'Karmine Academy', 'Scrim · mar. 26 nov.', '3–1', ['b', 'b', 'r', 'b'], false],
  ['GO', 'Gentle Mates', 'Scrim · dim. 24 nov.', '2–1', ['b', 'r', 'b'], false],
  ['BD', 'BDS Academy', 'Scrim · ven. 22 nov.', '0–2', ['r', 'r'], false],
  ['VA', 'Vitality Academy', 'Scrim · mer. 20 nov.', '2–1', ['b', 'r', 'b'], false],
  ['SO', 'Solary', 'Scrim · lun. 18 nov.', '2–0', ['b', 'b'], false],
  ['GO', 'Gentle Mates', 'Tournoi · sam. 16 nov.', '1–2', ['b', 'r', 'r'], false],
  ['KA', 'Karmine Academy', 'Scrim · jeu. 14 nov.', '3–2', ['b', 'r', 'b', 'r', 'b'], false],
]
const list = SER.map(([tag, n, d, sc, gs, on]) => `<div class="sr${on ? ' on' : ''}"><div class="lg2">${tag}</div><div class="si"><b>${n}</b><span>${d}</span></div><div class="ss"><b>${sc}</b><div class="gc">${gs.map((w) => `<i class="${w}"></i>`).join('')}</div></div></div>`).join('')

function build(W, open) {
  const exp = open ? `<div class="em"><div class="eh2">Exporter</div>
<div class="ei"><span class="fm">PDF</span><div><b>PDF</b><small>La draft mise en page, à partager</small></div></div>
<div class="ei"><span class="fm">CSV</span><div><b>CSV</b><small>Une ligne par ban et par pick, pour ton tableur</small></div></div>
<div class="ei"><span class="fm a">A</span><div><b>Fichier Ascend (.ascdraft)</b><small>À réimporter dans Ascend ou à envoyer à un coéquipier</small></div></div>
<div class="ep"><span class="on">Cette game</span><span>Toute la série</span></div></div>` : ''
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Draft Sim › Journal</title><link rel="stylesheet" href="sim.css"><style>.sb{background-image:url(harness-dsim-${W}.png);height:100vh}.hd{background-image:url(harness-dsim-${W}.png);background-position:-232px 0}</style></head><body><div class="shell"><div class="sb"></div><div class="main"><div class="hd"></div><div class="cnt">
<div class="bar"><div class="seg"><span>Préparation</span><span>Réponses</span><span>Compositions</span><span class="on">Journal</span></div><div class="sp"></div><span class="btn2 sl">Karmine · 12 déc. ▾</span><span class="btn2 open">⇪ <span class="tl">Ouvrir un fichier .ascdraft</span><span class="ts">Ouvrir .ascdraft</span></span></div>
<div class="jv"><aside class="jl"><div class="jlh"><b>Séries</b><span>${SER.length}</span></div><div class="jlb">${list}</div></aside>
<section class="vw"><div class="vh1"><div class="lg2">KA</div><b>Ascend Esport <em>2–1</em> Karmine Academy</b><span class="vm">Scrim · jeu. 12 déc. · Bo5 fearless</span><div class="gts"><div class="gtab w">G1<small>Victoire</small></div><div class="gtab l on">G2<small>Défaite</small></div><div class="gtab w">G3<small>Victoire</small></div></div><div class="exw"><span class="btn2 ex${open ? ' on' : ''}">Exporter ▾</span>${exp}</div></div>
<div class="jd">${col('B')}${col('R')}</div></section></div>
</div></div></div></body></html>`
  fs.writeFileSync(`src/${open ? '12b-draftsim-journal-export' : '12-draftsim-journal-visionneuse'}-${W}.html`, html)
}
for (const W of [1440, 1920, 1024]) { build(W, false); build(W, true) }
console.log('ok')
