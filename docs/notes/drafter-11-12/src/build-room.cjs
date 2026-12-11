// Builds the 4 room mockups (1-visiteur, 2-compte-ascend, 3-fearless-g2, 4-fin-roles) as static HTML. Run: node src/build-room.cjs
const fs = require('fs')
const champs = require('./champs.json').champs
const NAME = Object.fromEntries(champs.map((c) => [c.id, c.name]))
const SPLASH = new Set(fs.readdirSync('img/splash').map((f) => f.replace('.jpg', '')))
const nm = (id) => NAME[id] || id
const icon = (id) => `../img/icon/${id}.png`
const BLUE = '#77B7FE', RED = '#FE9790'
const ROLE = { TOP: ['top', 'Top'], JGL: ['jungle', 'Jungle'], MID: ['mid', 'Mid'], ADC: ['bot', 'ADC'], SUP: ['support', 'Support'] }

// Draft order: 20 steps (3 bans each, 6 picks, 2 bans each, 4 picks).
const STEPS = [['B', 'ban'], ['R', 'ban'], ['B', 'ban'], ['R', 'ban'], ['B', 'ban'], ['R', 'ban'], ['B', 'pick'], ['R', 'pick'], ['R', 'pick'], ['B', 'pick'], ['B', 'pick'], ['R', 'pick'], ['R', 'ban'], ['B', 'ban'], ['R', 'ban'], ['B', 'ban'], ['R', 'pick'], ['B', 'pick'], ['B', 'pick'], ['R', 'pick']]
const TEAM = { B: { name: 'Ascend Esport', tag: 'AE', color: BLUE, side: 'Équipe bleue' }, R: { name: 'Karmine Academy', tag: 'KA', color: RED, side: 'Équipe rouge' } }
const PLAYERS = { B: { TOP: 'Kaelis', JGL: 'Brann', MID: 'Vey', ADC: 'Oskr', SUP: 'Mila' }, R: { TOP: 'Hadrien', JGL: 'Lowen', MID: 'Marek', ADC: 'Tiago', SUP: 'Nils' } }

const svg = {
  search: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#A7B2CD" stroke-width="2"><path d="M4 4h12v12H4zM16 16l5 5"/></svg>',
  lock: '<svg viewBox="0 0 24 24" fill="none" stroke="#C7CFE1" stroke-width="2"><path d="M6 11h12v9H6zM9 11V7h6v4"/></svg>',
  link: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#A7B2CD" stroke-width="2"><path d="M9 7H5v10h4M15 7h4v10h-4M8 12h8"/></svg>',
}

function slotFor(state, side, kind, idx) {
  const arr = state[kind === 'ban' ? 'bans' : 'picks'][side]
  return arr[idx]
}
function curInfo(state) {
  const [side, kind] = STEPS[state.step - 1]
  let idx = 0
  for (let i = 0; i < state.step - 1; i++) if (STEPS[i][0] === side && STEPS[i][1] === kind) idx++
  return { side, kind, idx }
}

const banSlots = (state, side, cur) => {
  let h = ''
  for (let i = 0; i < 5; i++) {
    const id = state.bans[side][i]
    const isCur = !state.done && cur.side === side && cur.kind === 'ban' && cur.idx === i
    if (id) h += `<div class="ban on" title="${nm(id)}"><img src="${icon(id)}"></div>`
    else h += `<div class="ban ${isCur ? 'cur act' : 'empty'}">${isCur && state.preview ? `<img src="${icon(state.preview)}" style="filter:none;opacity:.85">` : 'B' + (i + 1)}${isCur ? `<div class="tbar"><i style="width:${state.timerPct}%"></i></div>` : ''}</div>`
  }
  return h
}

const pickCard = (state, side, i, cur) => {
  const col = TEAM[side].color
  const id = state.picks[side][i]
  const isCur = !state.done && cur.side === side && cur.kind === 'pick' && cur.idx === i
  const role = state.roleOf && id ? state.roleOf[id] : null
  const thr = state.threats && state.threats[id] && side === 'R' ? `<div class="thr">Menace · réponse <b>${state.threats[id]}</b></div>` : ''
  const rl0 = state.assign && side === 'B' ? (role ? `<div class="rl"><img src="../img/ui/${ROLE[role][0]}-gold.svg">${role}</div>` : `<div class="rl q">RÔLE ?</div>`) : ''
  const rl = rl0 + thr
  if (id) {
    const art = SPLASH.has(id) ? `<div class="art" style="background-image:url(../img/splash/${id}.jpg)"></div>` : ''
    const pl = role ? `${PLAYERS[side][role]} · ${ROLE[role][1]}` : ''
    return `<div class="pick${state.beat === id ? ' beat' : ''}" style="--c:${col}">${art}<div class="shade v"></div><div class="pn">PICK ${i + 1}</div>${state.beat === id ? '<div class="okt">Validé</div>' : ''}${rl}<div class="cn">${nm(id)}</div><div class="pl">${pl || '&nbsp;'}</div></div>`
  }
  if (isCur) {
    const pv = state.preview
    const art = pv && SPLASH.has(pv) ? `<div class="art" style="background-image:url(../img/splash/${pv}.jpg)"></div>` : ''
    return `<div class="pick cur prev act" style="--c:${col}">${art}<div class="shade v"></div><div class="pn">PICK ${i + 1}</div>${pv ? '<div class="tag hov">Survol</div>' : '<div class="tag">En cours</div>'}<div class="cn">${pv ? nm(pv) : ''}</div><div class="pl">${pv ? 'survol visible de tous' : 'choisit un champion'}</div><div class="tdig">${state.timer}</div><div class="tbar"><i style="width:${state.timerPct}%"></i></div></div>`
  }
  return `<div class="pick empty" style="--c:${col}"><div class="pn">PICK ${i + 1}</div><div class="big">${i + 1}</div><div class="wait">En attente</div></div>`
}

const teamCol = (state, side, cur) => {
  const t = TEAM[side]
  const wins = state.series ? state.series[side] : null
  return `<section class="col" style="--c:${t.color}">
  <div class="thead"><div class="logo">${t.tag}</div><div style="min-width:0"><div class="nm">${t.name}</div><div class="sd">${t.side}</div></div>${wins !== null ? `<div class="wins"><b>${wins}</b><span>Série</span></div>` : ''}</div>
  <div class="bans">${!state.done && cur.side === side && cur.kind === 'ban' ? `<div class="lb t">${state.timer}</div>` : '<div class="lb">Bans</div>'}${banSlots(state, side, cur)}</div>
  <div class="picks">${[0, 1, 2, 3, 4].filter((i) => !coveredBy(state, side, i)).map((i) => `<div class="pw" style="grid-row:${i + 1}">${pickCard(state, side, i, cur)}</div>`).join('')}${bubbleFor(state, side)}</div>
</section>`
}

const stepsStrip = (state) => {
  let h = ''
  STEPS.forEach(([s, k], i) => {
    const n = i + 1
    const cls = [s === 'B' ? 'b' : 'r', k === 'ban' ? 'ban' : '', state.done || n < state.step ? 'done' : '', !state.done && n === state.step ? 'cur' : '', n === 7 || n === 13 || n === 17 ? 'sep' : ''].join(' ')
    h += `<i class="${cls}"></i>`
  })
  return `<div class="steps">${h}</div>`
}

const topbar = (state) => {
  const g = []
  for (let i = 1; i <= state.bo; i++) {
    const w = state.results ? state.results[i - 1] : null
    g.push(`<span class="g ${i < state.game ? 'done ' + (w || '') : i === state.game ? 'now' : 'todo'}">G${i}</span>`)
  }
  const viewer = state.view === 'asc'
    ? `<div class="viewer asc"><span class="dot"></span>Compte Ascend <span class="dim" style="color:#CDB27A">· responsable de draft</span></div>`
    : `<div class="viewer">Vue visiteur <span class="dim">· Karmine Academy (rouge)</span></div>`
  return `<header class="top">
  <div class="brand"><img src="../img/ui/ascend-marque-or.svg"><b>Ascend</b><span>Drafter</span></div><div class="vr"></div>
  <div class="evt">${svg.link}Scrim <i>·</i> jeu. 12 déc. <i>·</i> 21:00</div>
  <div class="series"><span class="fmt">${state.fearless ? 'Fearless' : 'Standard'} · Bo${state.bo}</span>${g.join('')}</div>
  <div class="sp"></div>${viewer}
  <span class="btn ghost">Transmettre la responsabilité</span><span class="btn">Copier le lien</span>
</header>`
}

const turnBanner = (state, cur) => {
  if (state.done) {
    return `<div class="turn" style="border-top-color:var(--win)"><div class="who"><div class="ph">Game ${state.game} sur ${state.bo} · draft terminée</div><div class="act" style="color:var(--win)">Draft verrouillée · attribue les rôles</div></div><div class="stepn"><b>20/20</b><span>Étapes</span></div></div>`
  }
  const t = TEAM[cur.side]
  const phase = state.step <= 6 ? 'Bans · phase 1' : state.step <= 12 ? 'Picks · phase 1' : state.step <= 16 ? 'Bans · phase 2' : 'Picks · phase 2'
  const verb = cur.kind === 'ban' ? 'Ban' : 'Pick'
  return `<div class="turn"><div class="who" style="--c:${t.color}"><div class="ph">${phase} · ${verb} ${cur.idx + 1} sur 5 · game ${state.game}</div><div class="act"><em>${t.name}</em> ${cur.kind === 'ban' ? 'bannit' : 'choisit'}</div></div>
  <div class="tm"><b>${state.timer}</b><div class="bar"><i style="width:${state.timerPct}%"></i></div><span>Temps restant</span></div>
  <div class="stepn"><b>${state.step}/20</b><span>Étape</span></div></div>`
}

const tool = (state, cur) => {
  const roles = [['Tous', null], ['Top', 'top'], ['JG', 'jungle'], ['Mid', 'mid'], ['ADC', 'bot'], ['Sup', 'support']]
  const act = state.roleFilter || 'Tous'
  const can = cur && state.actor === cur.side && state.preview
  return `<div class="tool"><div class="search">${svg.search}<span>Rechercher un champion…</span></div><div class="roles">${roles.map(([l, r]) => `<div class="rf${l === act ? ' on' : ''}">${r ? `<img src="../img/ui/${r}${l === act ? '-gold' : ''}.svg">` : ''}${l}</div>`).join('')}</div><span class="btn vbtn${can ? ' primary' : ' off'}">✓ Valider</span></div>`
}

const item = (id, sub, o = {}) => `<div class="it${o.used ? ' used' : ''}${o.dead ? ' dead' : ''}"><div class="ic"><img src="${icon(id)}">${o.chk ? `<span class="chk">${o.chk}</span>` : ''}</div><div class="lbl">${nm(id)}</div><div class="sub">${sub || '&nbsp;'}</div></div>`

function rail(state) {
  if (!state.rail) return ''
  const r = state.rail
  if (STEPS[state.step - 1][1] === 'pick') return `<div class="rail min"><i>↻</i><b>${r.title}</b><span>Rebannir : un clic, la section se rouvre toute seule aux bans</span><span class="hide">Déplier ▾</span></div>`
  const groups = r.groups.map((g) => `<div class="rg ${g.cls}"><div class="gt"><i>${g.letter}</i>${g.title}<span>${g.hint}</span></div><div class="ri">${g.items.map((x) => item(x.id, x.sub, x)).join('')}</div></div>`).join('')
  return `<div class="rail"><div class="rh">${r.title}<span>${r.sub}</span><span class="hide">Réduire ▴</span></div><div class="rb ${r.kind}">${groups}</div></div>`
}

function gridCell(state, c) {
  const id = c.id
  const out = state.banned.has(id), pickedB = state.picks.B.includes(id), pickedR = state.picks.R.includes(id), prev = state.fearlessLocked && state.fearlessLocked.has(id)
  const cls = ['c']
  let badge = '', x = '', lk = ''
  if (prev) { cls.push('fl'); x = `<span class="x fx">G${state.fearlessLocked.get(id)}</span>`; lk = `<div class="lk">${svg.lock}</div>` }
  else if (out) { cls.push('out'); x = '<span class="x xb">BAN</span>' }
  else if (pickedB || pickedR) { cls.push('out'); x = `<span class="x ${pickedB ? 'pb' : 'pr'}">PICK</span>` }
  else if (state.prep && state.prep.k && state.prep.k.has(id)) { cls.push('k'); badge = '<span class="bd">C</span>' }
  else if (state.prep && state.prep.m && state.prep.m.has(id)) { cls.push('m'); badge = '<span class="bd">M</span>' }
  else if (state.prep && state.prep.r.has(id)) { cls.push('r'); badge = '<span class="bd">R</span>' }
  else if (state.prep && state.prep.s.has(id)) { cls.push('s'); badge = '<span class="bd">S</span>' }
  if (state.preview === id) cls.push('sel')
  return `<div class="${cls.join(' ')}"><div class="ic"><img src="${icon(id)}">${badge}${x}${lk}</div><div class="nm">${nm(id)}</div></div>`
}

function gridHtml(state) {
  let list = champs.slice().sort((a, b) => a.name.localeCompare(b.name, 'fr'))
  let h = ''
  if (false) {
    const pm = state.prep.m ? [...state.prep.m] : [], pr = [...state.prep.r].filter((id) => NAME[id]), ps = [...state.prep.s].filter((id) => NAME[id])
    const avail = (id) => !(state.banned.has(id) || state.picks.B.includes(id) || state.picks.R.includes(id) || (state.fearlessLocked && state.fearlessLocked.has(id)))
    const first = [...pm.filter(avail), ...pr.filter(avail), ...ps.filter(avail)]
    h += `<div class="gh ${pm.length ? 'm' : 'k'}">De ta préparation Draft Sim · ${pm.length ? first.length + ' à bannir ou à surveiller' : first.length + ' disponibles'}</div>` + first.map((id) => gridCell(state, { id })).join('') + `<div class="gh">Tous les champions · A–Z</div>`
    list = list.filter((c) => !first.includes(c.id))
  }
  h += list.map((c) => gridCell(state, c)).join('')
  return h
}

const footer = (state, cur) => {
  if (state.done) return ''
  const t = TEAM[cur.side]
  const pv = state.preview
  const canAct = state.actor === cur.side
  if (!canAct) return `<div class="foot"><span class="note">Au tour de ${t.name}. Tu pourras choisir au prochain tour de ton équipe.</span><span class="sp"></span><span class="btn lg off">Verrouiller</span></div>`
  const verb = cur.kind === 'ban' ? 'Bannir' : 'Verrouiller le pick'
  return `<div class="foot">${pv ? `<div class="sel"><img src="${icon(pv)}"><div><b>${nm(pv)}</b><span>${cur.kind === 'ban' ? 'sera banni' : 'sera pické'} par ${t.name}</span></div></div>` : '<span class="note">Choisis un champion dans la grille.</span>'}${state.why ? `<span class="why">${state.why}</span>` : ''}<span class="sp"></span><span class="btn">Annuler</span><span class="btn primary lg">${cur.kind === 'ban' ? `Bannir ${pv ? nm(pv) : ''}` : verb}</span></div>`
}

function page(state, file) {
  const cur = curInfo(state)
  const mid = `${penaltyBar(state)}${tool(state, cur)}${recap(state)}${rail(state)}<div class="gridwrap"><div class="grid">${gridHtml(state)}</div><div class="sbar"><i style="height:${state.sb || 22}%"></i></div></div>`
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${file}</title><link rel="stylesheet" href="room.css"></head><body><div class="app">${topbar(state)}<main class="board">${teamCol(state, 'B', cur)}<section class="mid">${mid}</section>${teamCol(state, 'R', cur)}</main></div></body></html>`
  fs.writeFileSync(file, html)
}

const KC = { co: ['var(--co)', 'C', 'Composition possible'], th: ['var(--red)', '!', 'Menaces non bannies'], rs: ['var(--teal)', 'R', 'Réponses'], sy: ['var(--violet)', 'S', 'Synergies'] }
function hint(state) {
  if (!state.hint) return ''
  const [c, l, t] = KC[state.hint.k]
  const gs = state.hint.groups.map((g) => g.raw ? `<div class="hg">${g.raw}</div>` : `<div class="hg">${g.label ? `<span class="hl">${g.label}</span>` : ''}${g.items.map((id) => `<span class="ch2"><img src="${icon(id)}">${nm(id)}</span>`).join('')}</div>`).join('')
  return `<div class="hint ${state.hint.k}" style="--k:${c}"><div class="ht"><i>${l}</i>${state.hint.title || t}</div>${gs}</div>`
}
function coveredBy(state, side, i) {
  return [state.hint, state.hint2].some((h) => h && h.col === side && i >= h.i && i < h.i + h.n)
}
function bubbleFor(state, side) {
  return [state.hint, state.hint2].filter((h) => h && h.col === side).map((h) => bubbleOne(state, h)).join('')
}
function bubbleOne(state, h) {
  const [c, l, t] = KC[h.k]
  const chips = h.items ? `<div class="bchips">${h.items.map((x) => { const o = typeof x === 'string' ? { id: x } : x; return `<div class="bchip${o.sel ? ' sel' : ''}"><img src="${icon(o.id)}"><span>${nm(o.id)}</span>${o.sub ? `<em>${o.sub}</em>` : ''}</div>` }).join('')}</div>` : ''
  const rows = h.rows ? `<div class="brows">${h.rows.map((r) => `<div class="brow${r.sel ? ' sel' : ''}${r.tag ? ' done' : ''}"><img src="${icon(r.id)}"><span class="m">${nm(r.id)}</span>${r.tag ? `<span class="o">${r.tag}</span>` : ''}${r.alts.length ? '<span class="o">ou</span>' : ''}${r.alts.map((a) => `<img class="a" src="${icon(a)}" title="${nm(a)}">`).join('')}</div>`).join('')}</div>` : ''
  return `<div class="bub${h.notch ? ' notch' : ''}${h.n === 1 ? ' one' : ''}" style="--k:${c};--r:${h.i + 1} / span ${h.n}"><div class="bh2"><i>${l}</i><b>${h.title || t}</b><u>✕</u></div>${h.sub ? `<div class="bsub">${h.sub}</div>` : ''}${chips}${rows}<div class="bf">Clique un champion pour le survoler</div></div>`
}
function penaltyBar(state) {
  if (!state.penalty) return ''
  return `<div class="pen"><div class="pi">!</div><div class="pt"><b>${state.penalty.title}</b><span>${state.penalty.sub}</span></div><span class="btn danger">Punir : 1 ban en moins</span><span class="btn">Laisser passer</span></div>`
}
const LN = ['top', 'jungle', 'mid', 'bot', 'support'], LNAME = ['Top', 'Jungle', 'Mid', 'ADC', 'Support']
function recap(state) {
  if (!state.recapGames) return ''
  const n = state.recapGames.length, sz = n >= 3 ? 30 : n === 2 ? 36 : 44
  const groups = [0, 1, 2, 3, 4].map((i) => `<div class="rg2"><div class="rl2"><img src="../img/ui/${LN[i]}-gold.svg">${LNAME[i]}</div><div class="rgrid" style="--sz:${sz}px;--n:${n}">${state.recapGames.map((g) => `<img style="--bc:${BLUE}" src="${icon(g.B[i])}" title="G${g.n}"><img style="--bc:${RED}" src="${icon(g.R[i])}" title="G${g.n}">`).join('')}</div></div>`).join('')
  if (state.recapMin) {
    const g2 = [0, 1, 2, 3, 4].map((i) => `<div class="rg2"><div class="rl2"><img src="../img/ui/${LN[i]}-gold.svg"></div><div class="rgrid" style="--sz:${n >= 3 ? 24 : 28}px;--n:${n}">${state.recapGames.map((g) => `<img style="--bc:${BLUE}" src="${icon(g.B[i])}"><img style="--bc:${RED}" src="${icon(g.R[i])}">`).join('')}</div></div>`).join('')
    return `<div class="recap2 min"><div class="rgs">${g2}</div><span class="rhide">Déplier ▾</span></div>`
  }
  return `<div class="recap2"><div class="rt">Injouables · fearless <span>${n * 10} champions, par lane</span></div><span class="rhide">Réduire ▴</span><div class="rgs">${groups}</div></div>`
}
function rolesBoard_unused(state) {
  const order = ['TOP', 'JGL', 'MID', 'ADC', 'SUP']
  const byRole = {}
  Object.entries(state.roleOf).forEach(([id, r]) => (byRole[r] = id))
  const slots = order.map((r) => {
    const id = byRole[r]
    const head = `<div class="sh"><img src="../img/ui/${ROLE[r][0]}${id ? '-gold' : ''}.svg">${ROLE[r][1]}<span>${PLAYERS.B[r]}</span></div>`
    if (id) return `<div class="slot">${head}<div class="sb"><div class="art" style="background-image:url(../img/splash/${id}.jpg)"></div><div class="shade"></div><div class="cn">${nm(id)}</div><div class="ok">Attribué à ${PLAYERS.B[r]}</div></div></div>`
    const sg = state.suggest[r]
    return `<div class="slot ph">${head}<div class="sb"><div class="art" style="background-image:url(../img/splash/${sg}.jpg)"></div><div class="shade"></div><span class="sug">Suggéré</span><div class="sg"><div class="cn">${nm(sg)}</div><small>Rôle habituel : ${ROLE[r][1]}</small><span class="btn primary">Placer en ${ROLE[r][1]}</span></div></div></div>`
  }).join('')
  const left = state.picks.B.filter((id) => !state.roleOf[id])
  const tray = left.map((id) => `<div class="tc${id === state.selected ? ' sel' : ''}"><img src="${icon(id)}"><div><b>${nm(id)}</b><span>Rôles habituels : <em>${state.usual[id]}</em></span></div></div>`).join('')
  return `<div class="board2"><div class="b2h"><b>Attribution des rôles</b><span>Ascend Esport · chaque champion reçoit son rôle, les joueurs viennent de l’événement.</span></div>
  <div class="slots">${slots}</div>
  <div class="tray"><div class="tl"><b>À placer</b><span>${left.length} champions restants</span></div>${tray}<div class="btn" style="align-self:center;height:44px">Proposer selon les rôles habituels</div></div></div>
  <div class="fin"><span class="st"><b>3 sur 5</b> rôles attribués</span><span class="sp"></span><span class="btn">Garder sans rôles</span><span class="btn primary lg">Valider et ranger dans le journal Draft Sim</span></div>`
}

const S = (o) => Object.assign({ game: 1, bo: 5, fearless: true, banned: new Set(), view: 'visitor', actor: 'R', timer: '00:27', timerPct: 62, series: null, results: null, preview: null }, o)
const allBans = (s) => new Set([...s.bans.B, ...s.bans.R])

// 1 · visiteur (capitaine rouge), game 1, étape 9 : Rouge pick 2, Azir présélectionné
const s1 = S({ step: 9, view: 'visitor', actor: 'R', preview: 'Azir', bans: { B: ['Syndra', 'Varus', 'Ekko'], R: ['Leona', 'Xayah', 'Camille'] }, picks: { B: ['Ornn'], R: ['Viego'] }, game: 1, sb: 18 })
s1.banned = allBans(s1)
page(s1, 'src/1-visiteur.html')
const s1b = S(Object.assign({}, s1, { step: 10, actor: 'B', preview: null, timer: '00:30', timerPct: 100, picks: { B: ['Ornn'], R: ['Viego', 'Azir'] }, beat: 'Azir' }))
s1b.actor = 'R'
s1b.banned = allBans(s1b)
page(s1b, 'src/1b-visiteur-valide.html')

// 2a/2b/2c · aide ciblée, 3 moments d'une même draft (compte Ascend, game 1)
function moment(file, o) {
  const st = S(Object.assign({ view: 'asc', actor: 'B', game: 1 }, o))
  st.banned = allBans(st)
  page(st, file)
}
moment('src/2a-aide-bans.html', { step: 5, preview: 'Rell', timer: '00:22', timerPct: 70, why: 'Menace de la préparation · non bannie', bans: { B: ['Viego', 'Syndra'], R: ['Leona', 'Xayah'] }, picks: { B: [], R: [] }, prep: { m: new Set(['Azir', 'Kaisa', 'Rell', 'Renekton']), r: new Set(), s: new Set() },
  hint: { k: 'th', col: 'B', i: 0, n: 1, notch: true, title: 'Menaces non bannies', sub: 'Les champions que Karmine joue le plus, encore libres.', items: [{ id: 'Azir', sub: 'Mid' }, { id: 'Kaisa', sub: 'ADC' }, { id: 'Rell', sub: 'Sup', sel: true }, { id: 'Renekton', sub: 'Top' }] } })
moment('src/2b-aide-reponses.html', { step: 10, preview: 'Orianna', timer: '00:19', timerPct: 42, why: 'Réponse à Azir', bans: { B: ['Viego', 'Syndra', 'Varus'], R: ['Leona', 'Xayah', 'Camille'] }, picks: { B: ['Ornn'], R: ['Renekton', 'Azir'] }, threats: { Azir: 'Orianna' }, prep: { r: new Set(['Orianna', 'Zed', 'Sylas']), s: new Set() },
  hint: { k: 'rs', col: 'R', i: 2, n: 1, notch: true, title: 'Réponses à Azir', sub: 'Tes champions pour le contrer.', items: [{ id: 'Orianna', sel: true, sub: 'Vey · 61 %' }, { id: 'Zed', sub: 'Vey · 54 %' }, { id: 'Sylas', sub: 'Vey · 58 %' }] } })
moment('src/11-aide-composition.html', { step: 11, preview: 'Jinx', timer: '00:25', timerPct: 52, why: 'Compo « Engage Orianna » · lane ADC', bans: { B: ['Viego', 'Syndra', 'Varus'], R: ['Leona', 'Xayah', 'Camille'] }, picks: { B: ['Braum', 'Orianna'], R: ['Renekton', 'Azir'] }, prep: { k: new Set(['Ornn', 'Jax', 'Malphite', 'Sejuani', 'Jinx', 'Ashe', 'Ezreal']), m: new Set(['Kaisa', 'Rell']), r: new Set(), s: new Set() },
  hint: { k: 'co', col: 'B', i: 3, n: 2, notch: true, title: 'Engage Orianna possible', sub: 'Avec Braum et Orianna · Kai’Sa écarté', rows: [{ id: 'Ornn', alts: ['Jax', 'Malphite'] }, { id: 'Sejuani', alts: [] }, { id: 'Jinx', sel: true, alts: ['Ashe', 'Ezreal'] }, { id: 'Braum', alts: [], tag: 'Support · déjà pické' }] },
  hint2: { k: 'th', col: 'R', i: 3, n: 1, notch: true, title: 'Menaces pas encore bannies', sub: 'Pour les bans de la phase 2.', items: [{ id: 'Kaisa', sub: 'ADC' }, { id: 'Rell', sub: 'Sup' }] } })
moment('src/2c-aide-synergies.html', { step: 11, preview: 'JarvanIV', timer: '00:26', timerPct: 55, why: 'Synergie avec Orianna', bans: { B: ['Viego', 'Syndra', 'Varus'], R: ['Leona', 'Xayah', 'Camille'] }, picks: { B: ['Ornn', 'Orianna'], R: ['Renekton', 'Azir'] }, prep: { r: new Set(), s: new Set(['JarvanIV', 'Alistar', 'Nautilus', 'Lucian']) },
  hint: { k: 'sy', col: 'B', i: 3, n: 1, notch: true, title: 'Synergies avec Orianna', sub: 'Ce qui prolonge ton Orianna.', items: [{ id: 'JarvanIV', sel: true }, { id: 'Alistar' }, { id: 'Nautilus' }, { id: 'Lucian' }] } })

// 3 · game 2 fearless, compte Ascend, étape 3 : Bleu ban 2 (Syndra déjà rebanni d'un clic)
const g1picks = { B: ['Ornn', 'Sejuani', 'Orianna', 'Jinx', 'Nautilus'], R: ['Renekton', 'Viego', 'Azir', 'Kaisa', 'Rell'] }
const g1bans = { B: ['Syndra', 'Ashe', 'Varus', 'Ekko', 'Alistar'], R: ['Leona', 'Xayah', 'Camille', 'Taliyah', 'Gwen'] }
const s3 = S({ step: 3, view: 'asc', actor: 'B', game: 2, series: { B: 1, R: 0 }, results: ['b'], preview: 'Ashe', timer: '00:24', timerPct: 80, bans: { B: ['Syndra'], R: ['Leona'] }, picks: { B: [], R: [] }, why: 'Ton ban de la game 1 · un clic', sb: 12 })
s3.banned = allBans(s3)
s3.fearlessLocked = new Map()
for (const side of ['B', 'R']) g1picks[side].forEach((id) => s3.fearlessLocked.set(id, 1))
s3.prep = { m: new Set(['Ahri', 'Sylas', 'Maokai', 'Zed']), r: new Set(), s: new Set() }
s3.hint = { k: 'th', col: 'B', i: 0, n: 1, notch: true, title: 'Menaces non bannies', sub: 'À bannir ou à surveiller.', items: ['Ahri', 'Sylas', 'Maokai', 'Zed'] }
s3.rail = {
  kind: 'two', title: 'Game 2 · fearless', sub: 'les picks de la game 1 sont injouables · les bans, un clic suffit',
  groups: [
    { cls: 'g-rb', letter: '↻', title: 'Rebannir', hint: 'tes bans de la game 1 · 1 clic', items: g1bans.B.map((id, i) => ({ id, sub: i === 0 ? 'rebanni' : '', used: i === 0, chk: i === 0 ? '✓' : null })) },
    { cls: 'g-rb', letter: '↻', title: 'Rebannir', hint: 'bans de Karmine en game 1', items: g1bans.R.map((id) => ({ id, sub: id === 'Leona' ? 'rebanni' : '', used: id === 'Leona', chk: id === 'Leona' ? '✓' : null })) },
  ],
}
const G2L = { B: ['Jax', 'Hecarim', 'Viktor', 'Kalista', 'Braum'], R: ['Fiora', 'Nocturne', 'Cassiopeia', 'Ezreal', 'Thresh'] }, G3L = { B: ['Malphite', 'Zac', 'Lissandra', 'Draven', 'Rakan'], R: ['KSante', 'Elise', 'Xerath', 'Samira', 'Pyke'] }
const g1lane = { B: ['Ornn', 'Sejuani', 'Orianna', 'Jinx', 'Nautilus'], R: g1picks.R }
s3.recapGames = [{ n: 1, ...g1lane }]
// 3b · game 4 d'un Bo5 : 3 games jouées
const s3b = S(Object.assign({}, s3, { game: 4, series: { B: 2, R: 1 }, results: ['b', 'r', 'b'], recapGames: [{ n: 1, ...g1lane }, { n: 2, ...G2L }, { n: 3, ...G3L }] }))
s3b.fearlessLocked = new Map()
s3b.recapGames.forEach((g) => ['B', 'R'].forEach((sd) => g[sd].forEach((id) => s3b.fearlessLocked.set(id, g.n))))
s3b.banned = allBans(s3b)
s3b.rail = JSON.parse(JSON.stringify(s3.rail))
s3b.rail.title = 'Game 4 · fearless'
s3b.rail.sub = 'les picks des games 1 à 3 sont injouables · les bans de la game 3, un clic suffit'
s3b.rail.groups[0].hint = 'tes bans de la game 3 · 1 clic'
s3b.rail.groups[1].hint = 'bans de Karmine en game 3'
s3b.why = 'Ton ban de la game 3 · un clic'
page(s3b, 'src/3b-fearless-g4.html')
page(s3, 'src/3-fearless-g2.html')

// ---------- 4 · fin de draft : chaque équipe place ses champions sur ses lanes (~30 s) ----------
const LANES = ['TOP', 'JGL', 'MID', 'ADC', 'SUP']
function laneCard(state, side, i) {
  const col = TEAM[side].color, id = state.lanes[side][i], mine = side === 'B'
  const l = LANES[i]
  const cls = ['pick', 'lane', mine && state.dragIdx === i ? 'drag' : '', mine && state.dropIdx === i ? 'drop' : ''].join(' ')
  const art = SPLASH.has(id) ? `<div class="art" style="background-image:url(../img/splash/${id}.jpg)"></div>` : ''
  const tag = mine && state.dragIdx === i ? '<div class="dtag">En déplacement</div>' : mine && state.dropIdx === i ? `<div class="dtag">Échange avec ${nm(state.lanes.B[state.dragIdx])}</div>` : ''
  return `<div class="${cls}" style="--c:${col}"><div class="ln"><img src="../img/ui/${ROLE[l][0]}-gold.svg"><span>${l}</span></div>${art}<div class="shade v"></div><div class="pn">${PLAYERS[side][l]}</div>${mine ? '<div class="grip">≡</div>' : ''}<div class="cn">${nm(id)}</div><div class="pl">Pick ${state.pickOrder[side].indexOf(id) + 1}</div>${tag}</div>`
}
function laneCol(state, side) {
  const t = TEAM[side], done = side === 'R'
  return `<section class="col" style="--c:${t.color}"><div class="thead"><div class="logo">${t.tag}</div><div style="min-width:0"><div class="nm">${t.name}</div><div class="sd">${t.side}</div></div><div class="wins"><b style="${done ? 'color:var(--win)' : ''}">${done ? '✓' : '3/5'}</b><span>${done ? 'Validé' : 'En place'}</span></div></div>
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
function fbig() {
  const g = { B: ['Ornn', 'Sejuani', 'Orianna', 'Jinx', 'Nautilus'], R: ['Renekton', 'Viego', 'Azir', 'Kaisa', 'Rell'] }
  const row = (side) => `<div class="frow" style="--tc:${TEAM[side].color}"><div class="t">${TEAM[side].name}</div>${g[side].map((id) => `<div class="c1"><img src="../img/splash/${id}.jpg"><span>${nm(id)}</span></div>`).join('')}</div>`
  return `<div class="fbig"><div class="fh"><b>Fearless · picks devenus injouables</b><span>10 champions, visibles à chaque game</span></div><div class="fgrow"><div class="gl">G1<small>Ascend</small></div>${row('B')}${row('R')}</div></div>`
}
function prePage(file, o) {
  const st = { game: 2, bo: 5, fearless: true, view: o.view, results: ['b'], step: 1, done: false }
  const recapG = recap({ recapGames: [{ n: 1, B: ['Ornn', 'Sejuani', 'Orianna', 'Jinx', 'Nautilus'], R: ['Renekton', 'Viego', 'Azir', 'Kaisa', 'Rell'] }] })
  const stp = `<div class="stp"><div class="st ${o.step > 1 ? 'done' : 'now'}"><i>${o.step > 1 ? '✓' : '1'}</i>Choix du côté${o.step > 1 ? '<small>Karmine : rouge</small>' : '<small>sans limite de temps</small>'}</div><div class="st ${o.step === 2 ? 'now' : ''}"><i>2</i>Prêt des 2 responsables</div><div class="st"><i>3</i>Draft</div></div>`
  let body
  if (o.step === 1) {
    const my = o.chooser
    body = `<div class="panel"><h2>Karmine Academy a perdu la game 1 : elle choisit son côté</h2><p>${my ? 'Choisis le côté de ton équipe pour la game 2. La draft ne commence qu’après ce choix, il n’y a pas de limite de temps.' : 'L’équipe perdante choisit. La draft ne commence qu’après son choix, sans limite de temps. Cette page se met à jour toute seule.'}</p>
    <div class="sides" style="flex:none;height:300px"><div class="sd2${my ? '' : ' off'}" style="--c:${BLUE}"><div class="big">Bleu</div><div class="sm">Premier pick · côté gauche de la salle</div><small class="l">Ordre des picks</small><div class="ord">${[1,2,3,4,5,6,7,8,9,10].map((n) => `<i class="${[1,4,5,8,9].includes(n) ? 'me' : ''}">${n}</i>`).join('')}</div>${my ? '<span class="btn primary lg">Choisir le côté bleu</span>' : ''}</div><div class="sd2${my ? '' : ' off'}" style="--c:${RED}"><div class="big">Rouge</div><div class="sm">Dernier pick · côté droit de la salle</div><small class="l">Ordre des picks</small><div class="ord">${[1,2,3,4,5,6,7,8,9,10].map((n) => `<i class="${[2,3,6,7,10].includes(n) ? 'me' : ''}">${n}</i>`).join('')}</div>${my ? '<span class="btn primary lg">Choisir le côté rouge</span>' : ''}</div></div>
    ${my ? '' : `<div class="chk"><div class="bx no">…</div><div><b>En attente de Karmine Academy</b><p>Le responsable de Karmine Academy choisit son côté.</p></div></div>`}${fbig()}</div>`
  } else {
    body = `<div class="panel"><h2>Game 2 · prêts à commencer ?</h2><p>La draft démarre automatiquement quand les 2 responsables sont prêts.</p>
    <div class="rules"><div class="rule"><span>Format</span><b>Fearless complet · Bo5</b></div><div class="rule"><span>Timer</span><b>30 s par action</b></div><div class="rule"><span>Côtés</span><b>Ascend bleu · Karmine rouge</b></div></div>
    <div class="chk"><div class="bx">✓</div><div style="flex:1"><b>Pénalités activées</b><p>Si un champion change au dernier moment, ou si un champion est ajouté après un timer expiré, l’équipe lésée peut punir d’un ban en moins à la game suivante. Il faut l’accord des 2 équipes.</p><div class="agr"><span class="pillx ok">✓ Ascend Esport accepte</span><span class="pillx">… Karmine Academy : en attente</span></div></div></div>
    ${fbig()}<div class="foot"><span class="note"><b class="hi">Ascend Esport</b> est prêt. En attente de Karmine Academy.</span><span class="sp"></span><span class="btn">Annuler « prêt »</span><span class="btn primary lg" style="opacity:.6">✓ Prêt</span></div></div>`
  }
  const mid = `${stp}${body}`
  fs.writeFileSync(file, `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>pre</title><link rel="stylesheet" href="room.css"></head><body><div class="app">${topbar(st)}<div style="height:8px"></div><main class="board">${preCol('B', o)}<section class="mid">${mid}</section>${preCol('R', o)}</main></div></body></html>`)
}
prePage('src/6-cote-g2.html', { view: 'visitor', step: 1, chooser: true, sided: false, ready: { B: false, R: false } })
prePage('src/6b-cote-g2-attente.html', { view: 'asc', step: 1, chooser: false, sided: false, ready: { B: false, R: false } })
prePage('src/7-pret-penalites.html', { view: 'asc', step: 2, sided: true, ready: { B: true, R: false } })

// ---------- 8 · pénalité proposée à l'équipe lésée ----------
const s8 = S({ step: 10, view: 'asc', actor: 'B', game: 2, series: { B: 1, R: 0 }, results: ['b'], timer: '00:21', timerPct: 70, preview: 'Orianna', bans: { B: ['Syndra', 'Ashe', 'Varus', 'Ekko'], R: ['Leona', 'Xayah', 'Camille', 'Taliyah'] }, picks: { B: ['Ornn'], R: ['Viego', 'Ahri'] }, why: 'Réponse à Ahri · synergie avec Ornn', sb: 14,
  penalty: { title: 'Karmine a changé de champion à 00:01 : Azir → Ahri', sub: 'Tu peux la punir d’un ban en moins à la game suivante. La draft continue pendant que tu décides.' } })
s8.banned = allBans(s8)
s8.fearlessLocked = new Map(); for (const side of ['B', 'R']) g1picks[side].forEach((id) => s8.fearlessLocked.set(id, 1))
s8.prep = { r: new Set(['Orianna', 'Sylas', 'Zed', 'Fizz']), s: new Set() }
s8.hint = { k: 'rs', col: 'R', i: 2, n: 1, notch: true, title: 'Réponses à Ahri', sub: 'Tes champions pour la contrer.', items: [{ id: 'Orianna', sel: true }, 'Sylas', 'Zed', 'Fizz'] }
s8.recapGames = [{ n: 1, B: ['Ornn', 'Sejuani', 'Orianna', 'Jinx', 'Nautilus'], R: g1picks.R }]
s8.rail = JSON.parse(JSON.stringify(s3.rail)); s8.rail.title = 'Game 2 · fearless'
s8.recapMin = true
page(s8, 'src/8-penalite.html')
// ---------- 9 · feuille d'états : survol, validé, battement ----------
{
  const art = '<div class="art" style="background-image:url(../img/splash/Azir.jpg)"></div><div class="shade v"></div>'
  const hov = `<div class="pick cur prev" style="--c:${RED};flex:none;height:170px">${art}<div class="pn">PICK 2</div><div class="tag hov">Survol</div><div class="cn">Azir</div><div class="pl" style="color:#F7D58E">survol visible de tous · pas validé</div></div>`
  const peak = `<div class="pick beat" style="--c:${RED};flex:none;height:170px">${art}<div class="pn">PICK 2</div><div class="okt">Validé</div><div class="cn">Azir</div><div class="pl">&nbsp;</div></div>`
  const rest = `<div class="pick" style="--c:${RED};flex:none;height:170px">${art}<div class="pn">PICK 2</div><div class="cn">Azir</div><div class="pl">&nbsp;</div></div>`
  const cell = (cls, badge) => `<div class="c ${cls}" style="width:84px"><div class="ic"><img src="${icon('Azir')}">${badge}</div><div class="nm">Azir</div></div>`
  const bars = [['0 ms', 1.0], ['120 ms', 1.06], ['240 ms', 1.0], ['340 ms', 1.03], ['600 ms', 1.0]].map(([t, v]) => `<div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:6px"><b class="hi">×${v.toFixed(2)}</b><div style="width:46px;height:${(v - 0.96) * 1500}px;background:${v > 1.01 ? 'var(--accent)' : 'var(--rule-strong)'}"></div><span style="color:var(--low);font-weight:700">${t}</span></div>`).join('')
  const col = (n, title, card, extra, txt) => `<div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:12px;background:var(--surface);border:1px solid var(--rule);border-radius:5px;padding:16px"><div class="cond hi" style="font-size:20px;font-weight:800"><span style="color:var(--accent)">${n}</span> · ${title}</div>${card}<div style="display:flex;gap:10px;align-items:flex-start">${extra}</div><p style="color:var(--text);line-height:1.45;font-size:13.5px">${txt}</p></div>`
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>9</title><link rel="stylesheet" href="room.css"></head><body><div class="app"><header class="top"><div class="brand"><img src="../img/ui/ascend-marque-or.svg"><b>Ascend</b><span>Drafter · états d’un champion</span></div></header>
  <div style="flex:1;min-height:0;padding:14px;display:flex;flex-direction:column;gap:12px">
   <div style="display:flex;gap:12px;flex:none">
    ${col('1', 'Survol', hov, cell('sel', ''), 'Dès que le responsable clique un champion, tout le monde le voit : l’adversaire, les spectateurs et son équipe. La carte garde son fond sombre, le tag « Survol » est en pointillés, la case de la grille a le cadre or. Rien n’est verrouillé : il peut changer.')}
    ${col('2', 'Validé · pic du battement', peak, cell('out', '<span class="x pr">PICK</span>'), 'Au clic sur « Verrouiller », la carte prend le plein fond, le tag « Validé » apparaît et le cadre intérieur prend la couleur de l’équipe. C’est l’image à t = 120 ms, le moment où l’illustration est la plus grande.')}
    ${col('3', 'Validé · repos', rest, cell('out', '<span class="x pr">PICK</span>'), 'Après le battement, le tag disparaît à 1,5 s. La carte reste pleine, la case de la grille est grisée avec la marque PICK, et la phase suivante commence.')}
   </div>
   <div style="flex:1;min-height:0;display:grid;grid-template-columns:1.1fr 1fr;gap:12px">
    <div class="panel"><h2>Animation « heartbeat » · 1 battement, 600 ms</h2><p>Un battement = deux pulsations rapides (« toum-toum »). Seule l’illustration de la carte change d’échelle, à l’intérieur du cadre fixe : rien ne dépasse, aucun voisin n’est touché.</p>
    <div style="flex:1;min-height:0;display:flex;align-items:flex-end;gap:8px;border-top:1px solid var(--rule);padding-top:10px">${bars}</div></div>
    <div class="panel"><h2>Réglages</h2>
     <div class="rules" style="grid-template-columns:1fr 1fr"><div class="rule"><span>Durée</span><b>600 ms, une seule fois</b></div><div class="rule"><span>Échelle</span><b>1 → 1,06 → 1 → 1,03 → 1</b></div><div class="rule"><span>Courbe</span><b>ease-out sur chaque montée</b></div><div class="rule"><span>Cadre</span><b>3 px, opacité 1 → 0</b></div></div>
     <p>Les montées durent 120 ms (1 → 1,06) puis 100 ms (1 → 1,03), les retours 120 ms et 260 ms. Le tag « Validé » reste 1,5 s.<br>Mouvement réduit (<span class="mono" style="color:var(--accent)">prefers-reduced-motion</span>) : pas de changement d’échelle, seulement un éclair du cadre de 200 ms.</p>
     <p style="color:var(--low)">Le battement se joue chez tous les participants au moment où la validation arrive du serveur, y compris pour le champion adverse.</p></div>
   </div></div></div></body></html>`
  fs.writeFileSync('src/9-survol-valide.html', html)
}
console.log('ok2')
