// ---------- 4 · fin de draft : chaque équipe place ses champions sur ses lanes (~30 s) ----------
const LANES = ['TOP', 'JGL', 'MID', 'ADC', 'SUP']
function laneCard(state, side, i) {
  const col = TEAM[side].color, id = state.lanes[side][i], mine = side === 'B'
  const l = LANES[i]
  const cls = ['pick', 'lane', mine && state.dragIdx === i ? 'drag' : '', mine && state.dropIdx === i ? 'drop' : ''].join(' ')
  const art = SPLASH.has(id) ? `<div class="art" style="background-image:url(../img/splash/${id}.jpg)"></div>` : ''
  const tag = mine && state.dragIdx === i ? '<div class="dtag">En déplacement</div>' : mine && state.dropIdx === i ? `<div class="dtag">Échange avec ${nm(state.lanes.B[state.dragIdx])}</div>` : ''
  return `<div class="${cls}" style="--c:${col}"><div class="ln"><img src="../img/ui/${ROLE[l][0]}-gold.svg"><span>${ROLE[l][1].toUpperCase()}</span></div>${art}<div class="shade v"></div><div class="pn">${PLAYERS[side][l]}</div>${mine ? '<div class="grip">≡</div>' : ''}<div class="cn">${nm(id)}</div><div class="pl">Pick ${state.pickOrder[side].indexOf(id) + 1} · ${mine ? 'glisse pour échanger' : 'lane validée'}</div>${tag}</div>`
}
function laneCol(state, side) {
  const t = TEAM[side], done = side === 'R'
  return `<section class="col" style="--c:${t.color}"><div class="thead"><div class="logo">${t.tag}</div><div style="min-width:0"><div class="nm">${t.name}</div><div class="sd">${t.side}</div></div><div class="wins"><b style="${done ? 'color:var(--win)' : ''}">${done ? '✓' : '3/5'}</b><span>${done ? 'Lanes validées' : 'en place'}</span></div></div>
  <div class="bans"><div class="lb">Bans</div>${state.bans[side].map((id) => `<div class="ban on"><img src="${icon(id)}"></div>`).join('')}</div>
  <div class="picks">${[0, 1, 2, 3, 4].map((i) => laneCard(state, side, i)).join('')}</div></section>`
}
function lanesPage() {
  const g1 = { B: ['Ornn', 'Sejuani', 'Orianna', 'Nautilus', 'Jinx'], R: ['Renekton', 'Viego', 'Azir', 'Kaisa', 'Rell'] }
  const st = { game: 1, bo: 5, fearless: true, view: 'asc', step: 20, done: true, results: null, bans: { B: ['Syndra', 'Ashe', 'Varus', 'Ekko', 'Alistar'], R: ['Leona', 'Xayah', 'Camille', 'Taliyah', 'Gwen'] }, lanes: g1, dragIdx: 4, dropIdx: 3, pickOrder: { B: ['Ornn', 'Sejuani', 'Orianna', 'Jinx', 'Nautilus'], R: ['Renekton', 'Viego', 'Azir', 'Kaisa', 'Rell'] } }
  const rows = LANES.map((l, i) => {
    const b = g1.B[i], r = g1.R[i]
    return `<div class="mrow${i >= 3 ? ' chg' : ''}"><div class="mc" style="--c:${BLUE}"><img src="${icon(b)}"><div><b>${nm(b)}</b><span>${PLAYERS.B[l]}</span></div></div><div class="mlane"><img src="../img/ui/${ROLE[l][0]}-gold.svg">${ROLE[l][1]}</div><div class="mc r" style="--c:${RED}"><img src="${icon(r)}"><div><b>${nm(r)}</b><span>${PLAYERS.R[l]}</span></div></div></div>`
  }).join('')
  const mid = `<div class="turn" style="border-top-color:var(--win)"><div class="who"><div class="ph">Game 1 sur 5 · draft terminée · chaque équipe place ses champions</div><div class="act" style="color:var(--hi)">Place tes champions sur leur <em style="color:${BLUE}">lane</em></div></div><div class="tm"><b>00:23</b><div class="bar"><i style="width:77%"></i></div><span>Temps restant</span></div></div>
  <div class="mx"><div class="mh"><b>Lane par lane</b><span>Se met à jour en direct pendant que chaque équipe place ses champions</span></div>${rows}</div>
  <div class="foot"><span class="note">Glisse un champion sur une autre lane pour l’échanger. À la fin du timer, les lanes actuelles sont gardées.</span><span class="sp"></span><span class="btn primary lg">Valider mes lanes</span></div>`
  fs.writeFileSync('src/4-fin-lanes.html', `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>4</title><link rel="stylesheet" href="room.css"></head><body><div class="app">${topbar(st)}${stepsStrip(st)}<main class="board">${laneCol(st, 'B')}<section class="mid">${mid}</section>${laneCol(st, 'R')}</main></div></body></html>`)
}
lanesPage()

// ---------- 6 / 7 · avant la draft : côté, puis « prêt » + pénalités ----------
function preCol(side, o) {
  const NEU = '#8A93AA', t = TEAM[side], c = o.sided ? t.color : NEU
  const sd = o.sided ? t.side : 'Côté à choisir'
  const rows = LANES.map((l, i) => `<div class="pl-row" style="--c:${c}"><img src="../img/ui/${ROLE[l][0]}-gold.svg"><b>${PLAYERS[side][l]}</b>${i === 0 ? `<span class="resp">Responsable</span>` : `<span>${side === 'B' ? 'compte Ascend' : 'OP.GG lié'}</span>`}</div>`).join('')
  const rd = o.ready[side]
  return `<section class="col" style="--c:${c}"><div class="thead"><div class="logo">${t.tag}</div><div style="min-width:0"><div class="nm">${t.name}</div><div class="sd">${sd}</div></div><div class="wins"><b>${side === 'B' ? 1 : 0}</b><span>Série</span></div></div>
  <div class="roster">${rows}</div><div class="rdy${rd ? ' ok' : ''}">${rd ? '✓ Prêt' : 'En attente'}</div></section>`
}
function prePage(file, o) {
  const st = { game: 2, bo: 5, fearless: true, view: o.view, results: ['b'], step: 1, done: false }
  const recapG = recap({ recapGames: [{ n: 1, B: ['Ornn', 'Sejuani', 'Orianna', 'Jinx', 'Nautilus'], R: ['Renekton', 'Viego', 'Azir', 'Kaisa', 'Rell'] }] })
  const stp = `<div class="stp"><div class="st ${o.step > 1 ? 'done' : 'now'}"><i>${o.step > 1 ? '✓' : '1'}</i>Choix du côté${o.step > 1 ? '<small>Karmine : rouge</small>' : '<small>sans limite de temps</small>'}</div><div class="st ${o.step === 2 ? 'now' : ''}"><i>2</i>Prêt des 2 responsables</div><div class="st"><i>3</i>Draft</div></div>`
  let body
  if (o.step === 1) {
    const my = o.chooser
    body = `<div class="panel"><h2>Karmine Academy a perdu la game 1 : elle choisit son côté</h2><p>${my ? 'Choisis le côté de ton équipe pour la game 2. La draft ne commence qu’après ce choix, il n’y a pas de limite de temps.' : 'L’équipe perdante choisit. La draft ne commence qu’après son choix, sans limite de temps. Cette page se met à jour toute seule.'}</p>
    <div class="sides"><div class="sd2${my ? '' : ' off'}" style="--c:${BLUE}"><div class="big">Bleu</div><div class="sm">Premier pick et dernier ban.<br>Côté gauche de la salle.</div>${my ? '<span class="btn lg">Choisir le côté bleu</span>' : ''}</div><div class="sd2${my ? '' : ' off'}" style="--c:${RED}"><div class="big">Rouge</div><div class="sm">Dernier pick, réponse en dernier.<br>Côté droit de la salle.</div>${my ? '<span class="btn lg">Choisir le côté rouge</span>' : ''}</div></div>
    ${my ? '' : `<div class="chk"><div class="bx no">…</div><div><b>En attente de Karmine Academy</b><p>Le responsable de Karmine Academy choisit son côté.</p></div></div>`}</div>`
  } else {
    body = `<div class="panel"><h2>Game 2 · prêts à commencer ?</h2><p>La draft démarre automatiquement quand les 2 responsables sont prêts.</p>
    <div class="rules"><div class="rule"><span>Format</span><b>Fearless complet · Bo5</b></div><div class="rule"><span>Timer</span><b>30 s par action</b></div><div class="rule"><span>Côtés</span><b>Ascend bleu · Karmine rouge</b></div></div>
    <div class="chk"><div class="bx">✓</div><div style="flex:1"><b>Pénalités activées</b><p>Si un champion change au dernier moment, ou si un champion est ajouté après un timer expiré, l’équipe lésée peut punir d’un ban en moins à la game suivante. Il faut l’accord des 2 équipes.</p><div class="agr"><span class="pillx ok">✓ Ascend Esport accepte</span><span class="pillx">… Karmine Academy : en attente</span></div></div></div>
    <div class="foot" style="margin-top:auto"><span class="note"><b class="hi">Ascend Esport</b> est prêt. En attente de Karmine Academy.</span><span class="sp"></span><span class="btn">Annuler « prêt »</span><span class="btn primary lg" style="opacity:.6">✓ Prêt</span></div></div>`
  }
  const mid = `${stp}${body}${recapG}`
  fs.writeFileSync(file, `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>pre</title><link rel="stylesheet" href="room.css"></head><body><div class="app">${topbar(st)}<div style="height:8px"></div><main class="board">${preCol('B', o)}<section class="mid">${mid}</section>${preCol('R', o)}</main></div></body></html>`)
}
prePage('src/6-cote-g2.html', { view: 'visitor', step: 1, chooser: true, sided: false, ready: { B: false, R: false } })
prePage('src/6b-cote-g2-attente.html', { view: 'asc', step: 1, chooser: false, sided: false, ready: { B: false, R: false } })
prePage('src/7-pret-penalites.html', { view: 'asc', step: 2, sided: true, ready: { B: true, R: false } })

// ---------- 8 · pénalité proposée à l'équipe lésée ----------
const s8 = S({ step: 10, view: 'asc', actor: 'B', game: 2, series: { B: 1, R: 0 }, results: ['b'], timer: '00:21', timerPct: 70, preview: 'Orianna', bans: { B: ['Syndra', 'Ashe', 'Varus', 'Ekko'], R: ['Leona', 'Xayah', 'Camille', 'Taliyah'] }, picks: { B: ['Ornn'], R: ['Viego', 'Ahri'] }, why: 'Réponse à Ahri · synergie avec Ornn', sb: 14,
  penalty: { title: 'Karmine Academy a changé de champion à 00:01 : Azir → Ahri', sub: 'Tu peux la punir d’un ban en moins à la game suivante. La draft continue pendant que tu décides.' } })
s8.banned = allBans(s8)
s8.fearlessLocked = new Map(); for (const side of ['B', 'R']) g1picks[side].forEach((id) => s8.fearlessLocked.set(id, 1))
s8.prep = { r: new Set(['Orianna', 'Sylas', 'Zed', 'Fizz']), s: new Set(['JarvanIV', 'Alistar', 'Lucian']) }
s8.rail = { kind: 'three', title: 'Ta préparation Draft Sim', sub: 'vs Karmine Academy · mise à jour des picks en direct', groups: [
  { cls: 'g-th', letter: '!', title: 'Menaces', hint: 'adverses', items: [{ id: 'Ahri', sub: 'pické', dead: true, chk: '✓' }, { id: 'Viego', sub: 'pické', dead: true, chk: '✓' }, { id: 'Maokai', sub: 'à venir' }, { id: 'Zac', sub: 'à venir' }, { id: 'Lissandra', sub: 'à venir' }] },
  { cls: 'g-rs', letter: 'R', title: 'Réponses', hint: 'à jouer maintenant', items: [{ id: 'Orianna', sub: 'vs Ahri' }, { id: 'Sylas', sub: 'vs Ahri' }, { id: 'Zed', sub: 'vs Ahri' }, { id: 'Fizz', sub: 'vs Ahri' }, { id: 'Sejuani', sub: 'vs Viego' }] },
  { cls: 'g-sy', letter: 'S', title: 'Synergies', hint: 'avec tes réponses', items: [{ id: 'JarvanIV', sub: 'Orianna' }, { id: 'Alistar', sub: 'Orianna' }, { id: 'Lucian', sub: 'Nautilus' }, { id: 'Nami', sub: 'Lucian' }, { id: 'Kalista', sub: 'Nautilus' }] }] }
s8.recapGames = [{ n: 1, B: g1picks.B, R: g1picks.R }]
page(s8, 'src/8-penalite.html')
console.log('ok')
