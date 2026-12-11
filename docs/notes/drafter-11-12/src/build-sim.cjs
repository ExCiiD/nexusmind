// Draft Sim › Réponses mockup, with the real sidebar + header cropped from a harness capture (src/harness-dsim-<w>.png).
const fs = require('fs')
const NAME = Object.fromEntries(require('./champs.json').champs.map((c) => [c.id, c.name]))
const nm = (id) => NAME[id] || id
const ic = (id) => `../img/icon/${id}.png`
const T = [
  { id: 'Azir', role: 'Mid', st: '63 % WR · 9×', prio: 'P1', rs: ['Orianna', 'Zed', 'Sylas', 'Syndra', 'Ahri'], sy: ['JarvanIV', 'Alistar', 'Nautilus', 'Sejuani', 'Lucian'] },
  { id: 'Viego', role: 'Jungle', st: '57 % WR · 7×', prio: 'P2', rs: ['Sejuani', 'LeeSin', 'Nocturne', 'Maokai', 'Hecarim'], sy: ['Orianna', 'Ahri', 'Nami', 'Corki', 'Xayah'] },
  { id: 'Kaisa', role: 'ADC', st: '55 % WR · 8×', prio: 'P2', rs: ['Jinx', 'Ashe', 'Draven', 'Varus', 'Samira'], sy: ['Nami', 'Lulu', 'Braum', 'Leona', 'Rakan'] },
  { id: 'Rell', role: 'Support', st: '52 % WR · 6×', prio: 'P3', rs: ['Nautilus', 'Braum', 'Alistar', 'Thresh', 'Poppy'], sy: ['Jinx', 'Lucian', 'Kalista', 'Sivir', 'Ezreal'] },
  { id: 'Renekton', role: 'Top', st: '60 % WR · 5×', prio: 'P3', rs: ['Jax', 'Ornn', 'Gwen', 'Malphite', 'Shen'], sy: ['Sejuani', 'Orianna', 'Zac', 'Vi', 'Amumu'] },
]
function build(W, H) {
  const k = (cls, id) => id
  const thRows = T.map((t, i) => `<div class="rw${i === 0 ? ' on' : ''}" style="--k:var(--red)"><img src="${ic(t.id)}"><div class="t"><b>${nm(t.id)}</b><span>${t.role} · ${t.st}</span></div><div class="pr">${t.rs.length}R · ${t.sy.length}S</div><div class="x">✕</div></div>`).join('')
  const thSug = ['Ahri', 'Maokai', 'Varus', 'Ezreal', 'Vi', 'Jayce', 'Gragas', 'Rakan', 'Lissandra', 'Taliyah', 'Lulu', 'Ekko', 'Kayn', 'Syndra', 'Thresh', 'Zyra', 'Draven', 'Twitch', 'Yone', 'Fiora'].map((id) => `<div class="sc"><i>+</i><img src="${ic(id)}"><span>${nm(id)}</span></div>`).join('')
  const rsRows = [['Orianna', 'Vey', 'titulaire', '61 %', 'Contrôle la vague, répond à son dash'], ['Zed', 'Vey', 'comfort', '54 %', 'Punit son passif, burst avant son E'], ['Sylas', 'Vey', 'flex', '58 %', 'Vole son ultime, tient le trade'], ['Syndra', 'Vey', 'comfort', '52 %', 'Allonge sa portée, bloque son wall']].map(([id, who, tier, wr, note], i) => `<div class="rw${i === 0 ? ' on' : ''}" style="--k:var(--teal)"><img src="${ic(id)}"><div class="t"><b>${nm(id)}</b><span><em>${who} · ${tier} · ${wr}</em> · ${note}</span></div><div class="x">✕</div></div>`).join('')
  const rsSug = ['Xerath', 'Fizz', 'Kassadin', 'Akali', 'Yone', 'Leblanc', 'Veigar', 'Viktor', 'Talon', 'Qiyana', 'Katarina', 'Hwei', 'Vex', 'Taliyah', 'Ryze', 'Cassiopeia', 'Lissandra', 'Galio', 'Neeko', 'Anivia'].map((id) => `<div class="sc"><i>+</i><img src="${ic(id)}"><span>${nm(id)}</span></div>`).join('')
  const syRows = [['JarvanIV', 'Brann', 'Engage + Shockwave', 'combo ultime'], ['Alistar', 'Mila', 'Headbutt dans le ball', 'combo ultime'], ['Nautilus', 'Mila', 'Contrôle de zone en chaîne', 'combo ultime'], ['Sejuani', 'Brann', 'Gel de zone + Shockwave', 'combo ultime']].map(([id, who, note]) => `<div class="rw" style="--k:var(--violet)"><img src="${ic(id)}"><div class="t"><b>${nm(id)}</b><span><em>${who}</em> · ${note}</span></div><div class="x">✕</div></div>`).join('')
  const sySug = ['Lucian', 'Nami', 'Kalista', 'Sivir', 'Karma', 'Lulu', 'Rakan', 'Maokai', 'Hecarim', 'Xayah', 'Braum', 'Leona', 'Thresh', 'Zac', 'Vi', 'Amumu', 'Rell', 'Seraphine', 'Yuumi', 'Janna'].map((id) => `<div class="sc"><i>+</i><img src="${ic(id)}"><span>${nm(id)}</span></div>`).join('')
  const chains = T.map((t) => `<div class="ch"><img class="a" src="${ic(t.id)}"><span class="arr">→</span><div class="stk"><div class="ln" style="--k:var(--teal)"><em style="background:var(--teal)">R</em>${t.rs.map((x) => `<img src="${ic(x)}">`).join('')}</div><div class="ln" style="--k:var(--violet)"><em style="background:var(--violet)">S</em>${t.sy.map((x) => `<img src="${ic(x)}">`).join('')}</div></div></div>`).join('')
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Draft Sim › Réponses</title><link rel="stylesheet" href="sim.css"><style>
.ch .ln img:nth-of-type(n+4){display:none}.chains{container-type:inline-size}
.ch .ln img{width:28px;height:28px}.ch:nth-child(n+5){display:none}
@container (min-width:1180px){.ch:nth-child(n+5){display:flex}.ch .ln img:nth-of-type(n+4){display:block}.ch .ln img:nth-of-type(n+6){display:none}}
.sb{background-image:url(harness-dsim-${W}.png);height:100vh}.hd{background-image:url(harness-dsim-${W}.png);background-position:-232px 0}
</style></head><body><div class="shell"><div class="sb"></div><div class="main"><div class="hd"></div><div class="cnt">
<div class="bar"><div class="seg"><span>Préparation</span><span class="on new">Réponses<i>NOUVEAU</i></span><span>Journal</span></div><div class="sp"></div>
 <span class="gnt">Valable contre tous tes adversaires</span><div class="sel"><small>Équipe</small> Ascend Esport ▾</div>
 <div class="tg"><div class="sw"></div>Suggérer pendant la draft</div></div>
<div class="cols">
 <section class="pn th"><div class="ph"><div class="n">!</div><div style="min-width:0"><b>Menaces connues</b><span>Chaque champion garde ses réponses et synergies</span></div><div class="ct">5</div></div><div class="pb">${thRows}<div class="sg"><div class="gt">Souvent joués par tes adversaires <span>scouting · clique pour ajouter</span></div><div class="sgrid">${thSug}</div></div></div></section>
 <section class="pn rs"><div class="ph"><div class="n">R</div><div style="min-width:0"><b>Réponses à Azir</b><span>Les champions que tu veux jouer contre sa menace</span></div><div class="ct">4</div></div><div class="pb">${rsRows}<div class="sg"><div class="gt">Dans le pool de Vey <span>qui répondent à Azir</span></div><div class="sgrid">${rsSug}</div></div></div></section>
 <section class="pn sy"><div class="ph"><div class="n">S</div><div style="min-width:0"><b>Synergies avec Orianna</b><span>Ce qui rend cette réponse plus forte</span></div><div class="ct">4</div></div><div class="pb"><div class="tabs" style="margin-bottom:2px"><div class="tb on"><img src="${ic('Orianna')}">Orianna</div><div class="tb"><img src="${ic('Zed')}">Zed</div><div class="tb"><img src="${ic('Sylas')}">Sylas</div><div class="tb"><img src="${ic('Syndra')}">Syndra</div></div>${syRows}<div class="sg"><div class="gt">Synergies connues <span>pool de l’équipe</span></div><div class="sgrid">${sySug}</div></div></div></section>
</div>
<div class="prev"><div class="pl"><b>Ce que verra le responsable</b><span>Dans le Drafter, compte Ascend : sur la grille et dans la rangée de suggestions, sans pop-up.</span></div><div class="chains">${chains}</div></div>
</div></div></div></body></html>`
  fs.writeFileSync(`src/5-draftsim-reponses-${W}.html`, html)
}
function buildCmp(W, H) {
  const LN = [['top', 'Top', 'Kaelis'], ['jungle', 'Jungle', 'Brann'], ['mid', 'Mid', 'Vey'], ['bot', 'ADC', 'Oskr'], ['support', 'Support', 'Mila']]
  // lane -> candidats [id, 'pp'|'sit'] ; liens (symétriques) = partenaires valables d'un situationnel
  const compo = [[['Ornn', 'pp'], ['Jax', 'pp'], ['Malphite', 'pp']], [['Sejuani', 'pp']], [['Orianna', 'pp']], [['Ashe', 'pp'], ['Ezreal', 'pp'], ['Jinx', 'sit'], ['Kaisa', 'sit']], [['Nautilus', 'sit'], ['Alistar', 'sit'], ['Braum', 'sit']]]
  const SELID = 'Kaisa', LINKS = { Kaisa: ['Nautilus', 'Alistar'], Jinx: ['Alistar', 'Braum'] }
  const list = [['Engage Orianna', ['Ornn', 'Sejuani', 'Orianna', 'Jinx', 'Nautilus'], 2, 4, 3, true], ['Poke Xerath', ['Jax', 'Viego', 'Xerath', 'Ezreal', 'Karma'], 1, 3, 2], ['Split Fiora', ['Fiora', 'LeeSin', 'Ahri', 'Kaisa', 'Thresh'], 2, 4, 4], ['Scaling Kassadin', ['Ornn', 'Maokai', 'Kassadin', 'Jinx', 'Lulu'], 3, 3, 2]]
  const cards = list.map(([n, ids, ir, b, t, on]) => `<div class="cc${on ? ' on' : ''}"><b>${n}</b><div class="mi">${ids.map((id) => `<img src="${ic(id)}">`).join('')}</div><div class="tg2"><span class="ir">${ir} irremplaçables</span><span>${b} bans</span><span>${t} menaces</span></div></div>`).join('')
  const rows = compo.map((cs, i) => `<div class="cr"><div class="ln"><img src="../img/ui/${LN[i][0]}-gold.svg"><div>${LN[i][1]}<small>${LN[i][2]}</small></div></div><div class="cds">${cs.map(([id, k]) => `<div class="cd ${k}${id === SELID ? ' sel' : ''}"><img src="${ic(id)}"><b>${nm(id)}</b><span>${k === 'pp' ? 'Passe-partout' : 'Situationnel'}</span></div>`).join('')}<div class="cd add"><u>+</u><span>Ajouter</span></div>${cs.length === 1 ? '<span class="bdg"><i>◆</i>Irremplaçable</span>' : ''}</div></div>`).join('')
  const supp = compo[4].map(([id]) => `<div class="lc ${LINKS[SELID].includes(id) ? 'y' : 'n'}"><img src="${ic(id)}"><b>${nm(id)}</b><i>${LINKS[SELID].includes(id) ? '✓' : '✕'}</i></div>`).join('')
  const lk = `<div class="lk"><div class="lh"><img src="${ic(SELID)}"><div><b>Liens de ${nm(SELID)}</b><span>ADC · dans cette compo</span></div></div>
<div class="lseg"><span>Passe-partout</span><span class="on">Situationnel</span></div>
<div class="lq">${nm(SELID)} ne va qu’avec :</div>
<div class="lg"><div class="ll"><img src="../img/ui/support-gold.svg">Support</div><div class="lcs">${supp}</div></div>
<div class="lall"><i>✓</i>Top, Jungle, Mid : va avec tous<span>ils sont passe-partout</span></div>
<div class="lt"><b>Tester le lien</b><div class="lr"><span>Si l’équipe a déjà pické</span><div class="lp"><img src="${ic('Braum')}">Braum</div></div><div class="lr"><span>ADC proposés</span><div class="lp ok"><img src="${ic('Ashe')}">Ashe</div><div class="lp ok"><img src="${ic('Ezreal')}">Ezreal</div><div class="lp ok"><img src="${ic('Jinx')}">Jinx</div><div class="lp no"><img src="${ic('Kaisa')}">Kai’Sa</div></div></div><div class="lsum"><b>En résumé</b>${nm(SELID)} → ${LINKS[SELID].map(nm).join(' ou ')}, pas Braum.<span>Dans la salle, si Braum est déjà pické, ${nm(SELID)} disparaît de la bulle.</span></div>
<div class="lft">Clique un champion de la compo pour régler ses liens. Un lien vaut dans les deux sens.</div></div>`
  const bans = [['Azir', 'Contrôle de zone'], ['Kaisa', 'Dive sur Jinx'], ['Rell', 'Engage sur Orianna'], ['Viego', 'Reset des fights']].map(([id, n], i) => `<div class="bt1"><i>${i + 1}</i><img src="${ic(id)}"><b>${nm(id)}</b><span>${n}</span></div>`).join('')
  const thr = [['Zed', 'Burst sur Orianna'], ['Leblanc', 'Pick du mid'], ['Camille', 'Isole Jinx'], ['Kayn', 'Flanque l’engage']].map(([id, n]) => `<div class="bt1"><i>!</i><img src="${ic(id)}"><b>${nm(id)}</b><span>${n}</span></div>`).join('')
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Draft Sim › Compositions</title><link rel="stylesheet" href="sim.css"><style>.sb{background-image:url(harness-dsim-${W}.png);height:100vh}.hd{background-image:url(harness-dsim-${W}.png);background-position:-232px 0}</style></head><body><div class="shell"><div class="sb"></div><div class="main"><div class="hd"></div><div class="cnt">
<div class="bar"><div class="seg"><span>Préparation</span><span>Réponses</span><span class="on new">Compositions<i>NOUVEAU</i></span><span>Journal</span></div><div class="sp"></div><div class="sel"><small>Équipe</small> Ascend Esport ▾</div><div class="tg"><div class="sw"></div>Aide en salle</div></div>
<div class="cmp"><div class="cl">${cards}<div class="cnew">+ Nouvelle composition</div></div>
<div class="ed"><div class="eh"><div class="nm">Engage Orianna</div><span class="st"><b>2</b> irremplaçables · <b>5</b> situationnels</span></div><div class="mid2"><div class="lanes">${rows}</div>${lk}</div>
<div class="bt"><div class="bp"><div class="bh">Bans à prioriser<span>dans cet ordre</span></div><div class="bg">${bans}</div></div><div class="bp"><div class="bh">Menaces possibles<span>ce qui casse la compo</span></div><div class="bg">${thr}</div></div></div></div></div>
</div></div></div></body></html>`
  fs.writeFileSync(`src/10-draftsim-compositions-${W}.html`, html)
}
build(1440, 900); build(1920, 1080); buildCmp(1440, 900); buildCmp(1920, 1080)
console.log('ok')
