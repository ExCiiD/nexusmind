// Draft Sim › Préparation refaite (13-*) : Simulation / Draft libre, lien salle, 2 options de fusion avec Réponses.
// node src/build-prepa.cjs
const fs = require('fs')
const champs = require('./champs.json').champs
const NAME = Object.fromEntries(champs.map((c) => [c.id, c.name]))
const nm = (id) => NAME[id] || id
const ic = (id) => { if (!fs.existsSync(`img/icon/${id}.png`)) throw new Error('icon ' + id); return `../img/icon/${id}.png` }
const BLUE = '#77B7FE', RED = '#FE9790'
const TABS = ['Préparation', 'Réponses', 'Compositions', 'Journal']

function shell(W, file, title, inner, extraCss = '') {
  fs.writeFileSync(`src/${file}-${W}.html`, `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${title}</title><link rel="stylesheet" href="sim.css"><style>.sb{background-image:url(harness-dsim-${W}.png);height:100vh}.hd{background-image:url(harness-dsim-${W}.png);background-position:-232px 0}${extraCss}</style></head><body><div class="shell"><div class="sb"></div><div class="main"><div class="hd"></div><div class="cnt">${inner}</div></div></div></body></html>`)
}
const seg = (on) => `<div class="seg">${TABS.map((t) => `<span${t === on ? ' class="on"' : ''}>${t}</span>`).join('')}</div>`
const bar = (on, right) => `<div class="bar">${seg(on)}<div class="sp"></div>${right}</div>`
const prepRight = `<span class="btn2"><span class="tl">Pools de champions</span><span class="ts">Pools</span></span><span class="btn2 sv">Sauvegarder</span>`

// ---------- grille de champions ----------
function cell(id, mark, sel) {
  const cls = ['c']; let x = ''
  if (mark === 'ban') { cls.push('out'); x = '<span class="x xb">BAN</span>' }
  else if (mark === 'B') { cls.push('out'); x = '<span class="x pb">PICK</span>' }
  else if (mark === 'R') { cls.push('out'); x = '<span class="x pr">PICK</span>' }
  if (sel) cls.push('sel')
  return `<div class="${cls.join(' ')}"><div class="ic"><img src="${ic(id)}">${x}</div><div class="nm">${nm(id)}</div></div>`
}
function gridBox(used, sel) {
  const list = champs.slice().sort((a, b) => a.name.localeCompare(b.name, 'fr'))
  return `<div class="gridwrap"><div class="grid">${list.map((c) => cell(c.id, used[c.id], c.id === sel)).join('')}</div><div class="sbar"><i style="height:18%"></i></div></div>`
}
function tool(right) {
  const roles = [['Tous', null], ['Top', 'top'], ['JG', 'jungle'], ['Mid', 'mid'], ['ADC', 'bot'], ['Sup', 'support']]
  return `<div class="tool"><div class="search"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#A7B2CD" stroke-width="2"><path d="M4 4h12v12H4zM16 16l5 5"/></svg><span>Rechercher…</span></div><div class="roles">${roles.map(([l, r], i) => `<div class="rf${i === 0 ? ' on' : ''}">${r ? `<img src="../img/ui/${r}${i === 0 ? '-gold' : ''}.svg">` : ''}${l}</div>`).join('')}</div><div class="rf rsel">Rôle ▾</div>${right}</div>`
}

// ---------- colonnes d'équipe ----------
// st: { bans:[id|null x5], picks:[id|null x5], act:{kind,idx}|null, sel:{kind,idx}|null, hover:id, att:{pickIdx:{k,items}} }
function team(side, st, o = {}) {
  const col = side === 'B' ? BLUE : RED
  const act = st.act && st.act.side === side ? st.act : null
  const sel = st.sel && st.sel.side === side ? st.sel : null
  const bans = [0, 1, 2, 3, 4].map((i) => {
    const id = st.bans[i]
    const isAct = act && act.kind === 'ban' && act.idx === i
    const isSel = sel && sel.kind === 'ban' && sel.idx === i
    if (id) return `<div class="pbn on"><img src="${ic(id)}"></div>`
    if (isAct) return `<div class="pbn cur act">${st.hover ? `<img src="${ic(st.hover)}" style="opacity:.85">` : 'B' + (i + 1)}</div>`
    return `<div class="pbn emp${isSel ? ' sel' : ''}">${o.free ? '+' : 'B' + (i + 1)}</div>`
  }).join('')
  const slots = [0, 1, 2, 3, 4].map((i) => {
    const id = st.picks[i]
    const isAct = act && act.kind === 'pick' && act.idx === i
    const isSel = sel && sel.kind === 'pick' && sel.idx === i
    const att = st.att && st.att[side + i]
    const attHtml = att ? `<div class="at" style="--k:${att.k === 'R' ? 'var(--teal)' : 'var(--violet)'}"><em>${att.k}</em>${att.items.map((x) => `<img src="${ic(x)}" title="${nm(x)}">`).join('')}<u>+</u></div>` : ''
    const sg = st.sugg && st.sugg[side + i]
    if (sg) return `<div class="ps sug" style="--c:${col}"><b class="n">P${i + 1}</b><img class="ci" src="${ic(sg.id)}"><div class="t"><b>${nm(sg.id)}</b><span class="tgs">Suggestion joueur</span><div class="kp"><u class="ok">Garder</u><u>Refuser</u></div></div></div>`
    if (id) return `<div class="ps on${isSel ? ' sel' : ''}" style="--c:${col}"><b class="n">P${i + 1}</b><img class="ci" src="${ic(id)}"><div class="t"><b>${nm(id)}</b><span>${o.sub ? o.sub(side, i, id) : 'Pick ' + (i + 1)}</span>${attHtml}</div></div>`
    if (isAct) return `<div class="ps cur act" style="--c:${col}"><b class="n">P${i + 1}</b>${st.hover ? `<img class="ci" src="${ic(st.hover)}">` : '<div class="ci ph">?</div>'}<div class="t"><b>${st.hover ? nm(st.hover) : 'Choisis un champion'}</b><span>${st.hover ? 'Survol · pas validé' : 'Au tour de ce slot'}</span></div></div>`
    return `<div class="ps emp${isSel ? ' sel' : ''}" style="--c:${col}"><b class="n">P${i + 1}</b><span class="w">${isSel ? 'Slot choisi' : o.free ? 'Libre' : 'Plus tard'}</span><u>+</u></div>`
  }).join('')
  return `<section class="pcol" style="--c:${col}"><div class="phd"><div class="lg">${side === 'B' ? 'AE' : 'KA'}</div><div><b>${side === 'B' ? 'Bleu' : 'Rouge'}</b><span>${side === 'B' ? 'nous · Ascend Esport' : 'Karmine Academy'}</span></div></div><div class="pbans"><span>Bans</span>${bans}</div><div class="pslots">${slots}</div></section>`
}

// ---------- bandeau scénario (select, mode, côté, lien) ----------
function strip(mode, o = {}) {
  const m = `<div class="seg m"><span${mode === 'sim' ? ' class="on"' : ''}>▶ Simulation</span><span${mode === 'free' ? ' class="on"' : ''}>✎ Draft libre</span></div>`
  const side = `<div class="seg s"><span class="on">Bleu</span><span>Rouge</span></div>`
  const pick = o.tabs ? `<div class="stabs">${o.tabs.map(([n, c, on, sg]) => `<div class="stab${on ? ' on' : ''}${sg ? ' sg' : ''}"><b>${n}</b><span>${c}</span></div>`).join('')}<span class="btn2 sq">+</span></div>` : `<div class="sel13"><small>Scénario</small><b>${o.name || 'Azir mid · plan A'}</b><i>▾</i></div><span class="btn2 sq">+</span>`
  return `<div class="st13">${pick}${m}<div class="sd13"><small>Mon côté</small>${side}</div><div class="sp"></div><div class="lk13"><span class="ch">⛓</span><div><b>Karmine Academy</b><span>Scrim · jeu. 12 déc. 21:00</span></div><div class="on13"><i></i>Actif en salle</div></div></div>`
}

const USED = { Syndra: 'ban', Varus: 'ban', Ekko: 'ban', Leona: 'ban', Xayah: 'ban', Camille: 'ban', Ornn: 'B', Renekton: 'R', Azir: 'R' }
const SIM = { bans: ['Syndra', 'Varus', 'Ekko', null, null], picks: ['Ornn', null, null, null, null], act: { side: 'B', kind: 'pick', idx: 1 }, hover: 'Orianna' }
const simB = { ...SIM, bans: ['Syndra', 'Varus', 'Ekko', null, null], picks: ['Ornn', null, null, null, null] }
const simR = { bans: ['Leona', 'Xayah', 'Camille', null, null], picks: ['Renekton', 'Azir', null, null, null] }
const simState = (side) => ({ ...(side === 'B' ? simB : simR), act: SIM.act, hover: SIM.hover })

// ===================================================== 13 · simulation
function p13(W) {
  const stepTxt = `<span class="sline"><b>Étape 10 sur 20</b> · Bleu choisit son pick 2</span>`
  const inner = `${bar('Préparation', prepRight)}${strip('sim')}
<div class="pb13">${team('B', simState('B'))}<section class="gcol">${tool(`<span class="btn vbtn primary">✓ Valider</span>`)}<div class="stl">${stepTxt}<span class="hnt">Chaque validation passe au tour suivant. Tu joues les deux côtés.</span></div>${gridBox({ ...USED, Orianna: undefined }, 'Orianna')}</section>${team('R', simState('R'))}</div>`
  shell(W, '13-prepa-simulation', 'Préparation · Simulation', inner)
}
// ===================================================== 13b · draft libre
function p13b(W) {
  const B = { bans: [null, 'Syndra', null, null, 'Varus'], picks: ['Ornn', null, 'Orianna', null, null], sel: { side: 'B', kind: 'pick', idx: 1 } }
  const R = { bans: ['Leona', null, null, 'Camille', null], picks: [null, 'Azir', 'Kaisa', null, 'Rell'] }
  const used = { Syndra: 'ban', Varus: 'ban', Leona: 'ban', Camille: 'ban', Ornn: 'B', Orianna: 'B', Azir: 'R', Kaisa: 'R', Rell: 'R' }
  const st = (s) => ({ ...s, sel: B.sel })
  const inner = `${bar('Préparation', prepRight)}${strip('free', { name: 'Idées vs Karmine · libre' })}
<div class="pb13">${team('B', st(B), { free: true })}<section class="gcol">${tool(`<span class="btn vbtn off">Effacer</span>`)}<div class="stl"><span class="sline"><b>Pas d’ordre</b> · place picks et bans où tu veux</span><span class="hnt">Clique un slot puis un champion, ou glisse un champion sur un slot. Glisse un slot sur un autre pour échanger.</span></div>${gridBox(used, null)}</section>${team('R', st(R), { free: true })}</div>`
  shell(W, '13b-prepa-libre', 'Préparation · Draft libre', inner)
}
// ===================================================== 13c · lien avec la salle
function p13c(W) {
  const scen = [
    ['Karmine Academy', [['Azir mid · plan A', 'Simulation', 'Bleu', true, true], ['Plan B · sans Azir', 'Simulation', 'Bleu', true, false], ['Plan C · jungle first', 'Simulation', 'Rouge', false, false], ['Idées vs Karmine', 'Libre', 'Bleu', false, false]]],
    ['Vitality Academy', [['Lane swap bot', 'Simulation', 'Rouge', false, false], ['Contre le dive', 'Simulation', 'Bleu', false, false]]],
    ['Sans adversaire', [['Brouillon engage', 'Libre', 'Bleu', false, false], ['Compo scaling', 'Libre', 'Bleu', false, false]]],
  ]
  const list = scen.map(([adv, rows]) => `<div class="sg13"><div class="sgh"><b>${adv}</b><span>${rows.length}</span></div>${rows.map(([n, m, s, act, sel]) => `<div class="sc13${sel ? ' on' : ''}${adv === 'Sans adversaire' ? ' nolink' : ''}"><div class="si13"><b>${n}</b><span>${m} · ${s}</span></div>${adv === 'Sans adversaire' ? '<span class="tg13 off">non lié</span>' : `<span class="tg13${act ? ' on' : ''}"><i></i>${act ? 'Actif' : 'Inactif'}</span>`}</div>`).join('')}</div>`).join('')
  const form = `<div class="f13"><div class="fh13"><b>Lien avec la salle</b><span>Scénario sélectionné : Azir mid · plan A</span></div>
<div class="fld"><small>Adversaire</small><div class="inp"><img src="${ic('Azir')}" style="display:none"><b>Karmine Academy</b><i>▾</i></div></div>
<div class="fld"><small>Événement</small><div class="inp"><b>Scrim · jeu. 12 déc. 21:00</b><i>▾</i></div><em>ou « tous les événements contre cet adversaire »</em></div>
<div class="fld"><small>Mon côté dans ce scénario</small><div class="seg s2"><span class="on">Bleu</span><span>Rouge</span></div></div>
<div class="fld act13"><div class="sw2"></div><div><b>Actif en salle</b><em>Quand Karmine Academy est dans la salle, ce scénario nourrit les bulles d’aide du compte Ascend. Rien n’est envoyé à l’adversaire.</em></div></div>
<div class="fld"><small>Scénarios actifs pour ce lien</small><div class="ac13"><i>1</i><b>Azir mid · plan A</b><u>Retirer</u></div><div class="ac13"><i>2</i><b>Plan B · sans Azir</b><u>Retirer</u></div><em>Si deux scénarios proposent le même champion, le numéro 1 passe en premier dans la bulle.</em></div><div class="st2"><span class="ok">✓</span>2 scénarios actifs pour ce lien</div></div>`
  const feed = [
    ['!', 'var(--red)', 'Menaces non bannies', 'bulle des bans', ['Azir', 'Kaisa', 'Rell', 'Viego', 'Renekton'], 'Plan A · Plan B'],
    ['R', 'var(--teal)', 'Réponses', 'quand l’adversaire pick la menace', ['Orianna', 'Zed', 'Sylas', 'Jinx', 'Nautilus', 'Jax'], 'Plan A'],
    ['S', 'var(--violet)', 'Synergies', 'après ta réponse', ['JarvanIV', 'Alistar', 'Lucian', 'Sejuani'], 'Plan A · Plan B'],
    ['C', 'var(--co)', 'Compositions', 'bulle de composition', ['Ornn', 'Sejuani', 'Orianna', 'Jinx', 'Nautilus'], 'Engage Orianna'],
  ].map(([l, c, t, h, ids, from]) => `<div class="fd" style="--k:${c}"><div class="fdh"><i>${l}</i><b>${t}</b><span>${h}</span></div><div class="fdi">${ids.map((id) => `<img src="${ic(id)}">`).join('')}</div><div class="fdf">Vient de : <b>${from}</b></div></div>`).join('')
  const inner = `${bar('Préparation', `<span class="btn2 sl">Scénario · Azir mid ▾</span>` + prepRight)}
<div class="pl13"><aside class="jl"><div class="jlh"><b>Scénarios</b><span>par adversaire</span></div><div class="jlb2">${list}<div class="newsc">+ Nouveau scénario</div></div></aside>${form}<section class="fe"><div class="feh"><b>Ce que la salle utilisera</b><span>2 scénarios actifs contre Karmine Academy</span></div><div class="fes">${feed}</div></section></div>`
  shell(W, '13c-prepa-lien-salle', 'Préparation · Lien avec la salle', inner)
}
// ===================================================== 13i / 13j · plusieurs scénarios, suggestions joueur
const SCTABS = [['Plan A', 'Azir pické', true], ['Plan B', 'Viego pické', false], ['Plan C', 'autre pick', false]]
const branch = `<div class="brn"><b>Passer d’un plan à l’autre</b><span>À son pick 2, selon ce que Karmine choisit :</span><div class="bc"><img src="${ic('Azir')}"><i>→</i><u>Plan A</u></div><div class="bc"><img src="${ic('Viego')}"><i>→</i><u>Plan B</u></div><div class="bc"><em>autre</em><i>→</i><u>Plan C</u></div><span class="au">La salle bascule toute seule. Tu peux aussi changer de plan à la main.</span></div>`
function p13i(W) {
  const inner = `${bar('Préparation', prepRight)}${strip('sim', { tabs: SCTABS })}${branch}
<div class="pb13">${team('B', simState('B'))}<section class="gcol">${tool(`<span class="btn vbtn primary">✓ Valider</span>`)}<div class="stl"><span class="sline"><b>Étape 10 sur 20</b> · Bleu choisit son pick 2</span><span class="hnt">Plan A : suivi quand Karmine pick Azir.</span></div>${gridBox({ ...USED, Orianna: undefined }, 'Orianna')}</section>${team('R', simState('R'))}</div>`
  shell(W, '13i-prepa-scenarios', 'Préparation · Plusieurs scénarios', inner)
}
function p13j(W) {
  const st = { ...simState('B'), sugg: { B2: { id: 'Jinx', who: 'Oskr' } } }
  const tabs = [...SCTABS, ['Plan D', 'suggestion Oskr', false, true]]
  const inner = `${bar('Préparation', prepRight)}${strip('sim', { tabs })}
<div class="pb13">${team('B', st)}<section class="gcol">${tool(`<span class="btn vbtn primary">✓ Valider</span>`)}<div class="stl"><span class="sline"><b>Étape 10 sur 20</b> · Bleu choisit son pick 2</span><span class="hnt">Une suggestion de joueur reste grisée tant que le staff ne la garde pas.</span></div>${gridBox({ ...USED, Orianna: undefined }, 'Orianna')}</section>${team('R', simState('R'))}</div>`
  shell(W, '13j-prepa-suggestion-joueur', 'Préparation · Suggestion joueur', inner)
}
// ===================================================== 13d : option A · préparation (menaces choisies ici, réponses et synergies reprises de la bibliothèque)
const THREATS = [['Azir', '4 R'], ['Kaisa', '5 R'], ['Rell', '4 R'], ['Viego', '3 R'], ['Renekton', '4 R']]
function thrStrip(editable) {
  return `<div class="thr13"><div class="thl"><b>Menaces de Karmine</b><span>${editable ? 'tu choisis, la bibliothèque fournit le reste' : 'définies dans Réponses'}</span></div><div class="thc">${THREATS.map(([id, c], i) => `<div class="tc13${i === 0 ? ' on' : ''}" title="${nm(id)}"><img src="${ic(id)}"></div>`).join('')}${editable ? '<div class="tc13 add">+</div>' : ''}</div></div>`
}
function autoProp() {
  return `<div class="prop"><div class="pg1"><div class="pgh"><i style="background:var(--teal)">R</i>Réponses d’Azir · reprises de la bibliothèque</div><div class="pgc">${[['Orianna', 'Vey · 61 %'], ['Zed', 'Vey · 54 %'], ['Sylas', 'Vey · 58 %']].map(([id, s], i) => `<div class="pc${i === 0 ? ' hv' : ''}"><img src="${ic(id)}"><div><b>${nm(id)}</b><span>${s}</span></div></div>`).join('')}</div></div><div class="pg1 dim"><div class="pgh"><i style="background:var(--violet)">S</i>Synergies · après ton pick</div><div class="pgn">Reprises aussi, dès qu’Orianna est validée</div></div></div>`
}
function p13d(W) {
  const inner = `${bar('Préparation', prepRight)}${strip('sim')}
<div class="pb13">${team('B', simState('B'))}<section class="gcol">${tool(`<span class="btn vbtn primary">✓ Valider</span>`)}${thrStrip(true)}${autoProp()}${gridBox({ ...USED }, 'Orianna')}</section>${team('R', simState('R'))}</div>`
  shell(W, '13d-optionA-preparation', 'Option A · Préparation', inner)
}
// ===================================================== 13e : option A · Réponses = bibliothèque de l'équipe
function panels(kind, W) {
  const row = (id, sub, k, use, on) => `<div class="rw${on ? ' on' : ''}" style="--k:${k}"><img src="${ic(id)}"><div class="t"><b>${nm(id)}</b><span>${sub}</span></div>${use ? `<div class="pr">${use}</div>` : ''}<div class="x">✕</div></div>`
  const th = [['Azir', 'Mid · 4 R · 4 S', '3 adversaires', true], ['Kaisa', 'ADC · 5 R · 4 S', '2 adversaires'], ['Rell', 'Support · 4 R · 3 S', '1 adversaire'], ['Viego', 'Jungle · 3 R · 4 S', '2 adversaires'], ['Renekton', 'Top · 4 R · 3 S', '1 adversaire']].map(([id, s, u, on]) => row(id, s, 'var(--red)', u, on)).join('')
  const rs = [['Orianna', 'Vey · titulaire · 61 %', 'dans 4 plans', true], ['Zed', 'Vey · comfort · 54 %', 'dans 2 plans'], ['Sylas', 'Vey · flex · 58 %', 'dans 1 plan'], ['Syndra', 'Vey · comfort · 52 %', 'dans aucun plan']].map(([id, s, u, on]) => row(id, s, 'var(--teal)', u, on)).join('')
  const sy = [['JarvanIV', 'Brann · Engage + Shockwave', 'dans 3 plans'], ['Alistar', 'Mila · Headbutt dans le ball', 'dans 3 plans'], ['Nautilus', 'Mila · contrôle de zone en chaîne', 'dans 1 plan'], ['Sejuani', 'Brann · gel de zone', 'dans aucun plan']].map(([id, s, u]) => row(id, s, 'var(--violet)', u)).join('')
  const sug = (t, sb, ids) => `<div class="sg"><div class="gt">${t} <span>${sb}</span></div><div class="sgrid">${ids.map((id) => `<div class="sc"><i>+</i><img src="${ic(id)}"><span>${nm(id)}</span></div>`).join('')}</div></div>`
  const pn = (cls, n, t, sub, ct, rows, extra) => `<section class="pn ${cls}"><div class="ph"><div class="n">${n}</div><div style="min-width:0"><b>${t}</b><span>${sub}</span></div><div class="ct">${ct}</div></div><div class="pb">${rows}${extra}</div></section>`
  const right = `<div class="sel"><small>Équipe</small> Ascend Esport ▾</div><span class="btn2">Scouting</span>`
  const inner = `${bar('Réponses', right)}<div class="note13"><b>Bibliothèque de l’équipe</b><span>Les réponses et les synergies d’un champion valent contre tous les adversaires. Tu l’enrichis au fil du temps ; une préparation ne choisit que ses menaces.</span></div><div class="cols c13">${pn('th', '!', 'Menaces connues', 'Chaque champion garde ses réponses et ses synergies', 5, th, sug('Souvent joués par tes adversaires', 'scouting · clique pour ajouter', ['Ahri', 'Maokai', 'Varus', 'Ezreal', 'Vi', 'Jayce', 'Gragas', 'Rakan', 'Lissandra', 'Taliyah']))}${pn('rs', 'R', 'Réponses à Azir', 'Tes champions contre cette menace', 4, rs, sug('Dans le pool de Vey', 'qui répondent à Azir', ['Xerath', 'Fizz', 'Kassadin', 'Akali', 'Yone', 'Leblanc', 'Veigar', 'Viktor', 'Talon', 'Qiyana']))}${pn('sy', 'S', 'Synergies avec Orianna', 'Ce qui renforce cette réponse', 4, sy, sug('Synergies connues', 'pool de l’équipe', ['Lucian', 'Nami', 'Kalista', 'Sivir', 'Karma', 'Lulu', 'Rakan', 'Maokai', 'Hecarim', 'Xayah']))}</div>`
  shell(W, '13e-optionA-reponses', 'Option A · Réponses', inner)
}
// ===================================================== 13f : option B · préparation = scénarios seulement
function p13f(W) {
  const sub = (side, i) => (side === 'R' && i === 1 ? 'Menace · réponses reprises' : 'Pick ' + (i + 1))
  const inner = `${bar('Préparation', prepRight)}${strip('sim')}
<div class="pb13">${team('B', simState('B'), { sub })}<section class="gcol">${tool(`<span class="btn vbtn primary">✓ Valider</span>`)}${autoProp()}${gridBox({ ...USED }, 'Orianna')}</section>${team('R', simState('R'), { sub })}</div>`
  shell(W, '13f-optionB-preparation', 'Option B · Préparation', inner)
}
// ===================================================== 13g : option B · Réponses = bibliothèque + menaces par adversaire
function p13g(W) {
  const adv = [['Karmine Academy', '5 menaces', true], ['Vitality Academy', '4 menaces'], ['Solary', '5 menaces'], ['Gentle Mates', '3 menaces'], ['BDS Academy', '4 menaces']]
  const list = adv.map(([n, c, on]) => `<div class="sc13${on ? ' on' : ''}"><div class="si13"><b>${n}</b><span>${c}</span></div></div>`).join('')
  const row = (id, sub, k, use, on) => `<div class="rw${on ? ' on' : ''}" style="--k:${k}"><img src="${ic(id)}"><div class="t"><b>${nm(id)}</b><span>${sub}</span></div>${use ? `<div class="pr">${use}</div>` : ''}<div class="x">✕</div></div>`
  const thr = [['Azir', 'Mid · 63 % WR · 9×', 'P1', true], ['Viego', 'Jungle · 57 % WR · 7×', 'P2'], ['Kaisa', 'ADC · 55 % WR · 8×', 'P2'], ['Rell', 'Support · 52 % WR · 6×', 'P3'], ['Renekton', 'Top · 60 % WR · 5×', 'P3']].map(([id, s, u, on]) => row(id, s, 'var(--red)', u, on)).join('')
  const auto = [['Orianna', 'Vey · titulaire · 61 %'], ['Zed', 'Vey · comfort · 54 %'], ['Sylas', 'Vey · flex · 58 %'], ['Syndra', 'Vey · comfort · 52 %']].map(([id, s]) => row(id, s, 'var(--teal)', '', false).replace('<div class="x">✕</div>', '')).join('')
  const sug = `<div class="sg"><div class="gt">Souvent joués par Karmine <span>scouting · clique pour ajouter</span></div><div class="sgrid">${['Ahri', 'Maokai', 'Varus', 'Ezreal', 'Vi', 'Jayce', 'Gragas', 'Rakan', 'Lissandra', 'Taliyah'].map((id) => `<div class="sc"><i>+</i><img src="${ic(id)}"><span>${nm(id)}</span></div>`).join('')}</div></div>`
  const seg2 = `<div class="seg"><span>Bibliothèque</span><span class="on">Menaces par adversaire</span></div>`
  const inner = `${bar('Réponses', seg2)}
<div class="pl13 c13"><aside class="jl"><div class="jlh"><b>Adversaires</b><span>5</span></div><div class="jlb2">${list}<div class="newsc">+ Nouvel adversaire</div></div></aside>
<section class="pn th"><div class="ph"><div class="n">!</div><div style="min-width:0"><b>Menaces de Karmine Academy</b><span>Tu choisis les menaces ici</span></div><div class="ct">5</div></div><div class="pb">${thr}${sug}</div></section>
<section class="pn rs"><div class="ph"><div class="n">R</div><div style="min-width:0"><b>Réponses à Azir</b><span>Reprises de la bibliothèque, valables partout</span></div><div class="ct">4</div></div><div class="pb">${auto}<div class="add13">Modifier dans la bibliothèque ›</div></div></section></div>`
  shell(W, '13g-optionB-reponses', 'Option B · Réponses', inner)
}
// ===================================================== 13h : comparatif des options
function p13h(W) {
  const card = (t, tag, schema, pros, cons, when, reco, steps) => `<section class="op${reco ? ' reco' : ''}"><div class="oph"><i>${tag}</i><b>${t}</b>${reco ? '<span class="rc">Recommandé</span>' : ''}</div><div class="sch">${schema}</div><div class="lst"><div><h4>Avantages</h4>${pros.map((p) => `<p class="p">${p}</p>`).join('')}</div><div><h4>Inconvénients</h4>${cons.map((p) => `<p class="c">${p}</p>`).join('')}</div></div><div class="exs"><h4>Exemple : préparer Karmine Academy</h4>${steps.map((x, i) => `<div class="ex"><i>${i + 1}</i><span>${x}</span></div>`).join('')}</div><div class="whn">${when}</div></section>`
  const schemaA = `<div class="bx"><b>Réponses</b><span>Bibliothèque de l’équipe : champion → réponses → synergies. Valable pour tous.</span></div><div class="ar">→ reprise auto</div><div class="bx g"><b>Préparation</b><span>Par adversaire : ses menaces, et les scénarios de draft.</span></div>`
  const schemaB = `<div class="bx"><b>Réponses</b><span>Bibliothèque + menaces de chaque adversaire.</span></div><div class="ar">→ reprise auto</div><div class="bx g"><b>Préparation</b><span>Scénarios de draft seulement.</span></div>`
  const inner = `${bar('Préparation', prepRight)}<div class="ops">${card('Option A · menaces dans la Préparation, Réponses = bibliothèque', 'A', schemaA,
    ['Tout ce qui est propre à un adversaire est au même endroit : ses menaces et ses scénarios', 'Réponses reste une bibliothèque pure, jamais mélangée à un adversaire', 'On prépare une rencontre sans changer d’onglet', 'Les réponses et synergies déjà saisies sont conservées'],
    ['Préparation gagne une ligne (les menaces) : à garder très compacte', 'Il faut aller dans Réponses pour enrichir la bibliothèque'], 'Ton équipe prépare surtout des adversaires précis et complète sa bibliothèque à part.', true,
    ['Dans Réponses, la bibliothèque dit déjà ce qui répond à Azir (une fois pour toutes).', 'Dans la Préparation de Karmine, tu ajoutes Azir à ses menaces.', 'Les réponses et synergies d’Azir apparaissent seules dans les scénarios, puis dans les bulles de la salle.'])}${card('Option B · menaces dans Réponses, Préparation = scénarios seuls', 'B', schemaB,
    ['Préparation est la plus épurée possible : uniquement des scénarios de draft', 'Tout ce qui est « connaissance » (champions, menaces) est dans un seul onglet'],
    ['Les menaces d’un adversaire sont loin de ses scénarios : deux onglets pour une rencontre', 'Réponses contient deux vues (bibliothèque, menaces par adversaire) : l’onglet se charge', 'Un scénario ne montre pas directement les menaces qu’il utilise'], 'Ton équipe veut une Préparation réduite à la draft et accepte un onglet Réponses plus riche.', false,
    ['Dans Réponses › Menaces par adversaire, tu choisis Karmine puis tu ajoutes Azir.', 'La bibliothèque fournit ses réponses et synergies, comme pour tout autre adversaire.', 'Dans la Préparation, les scénarios les reprennent seuls, puis la salle les affiche en bulles.'])}</div>
<div class="rcb"><b>Recommandation : option A.</b><span>Les menaces appartiennent à la rencontre, donc à la Préparation ; Réponses reste la bibliothèque de l’équipe, indépendante des adversaires. Le coût est une ligne de menaces dans la Préparation, que le bandeau garde compacte. L’option B vide la Préparation mais éclate la rencontre sur deux onglets.</span></div>`
  shell(W, '13h-options-fusion', 'Options de fusion', inner)
}
for (const W of [1440, 1920, 1024]) { p13(W); p13b(W); p13c(W); p13d(W); p13f(W); p13g(W); p13h(W); p13i(W); p13j(W); panels('a', W) }
console.log('ok')
