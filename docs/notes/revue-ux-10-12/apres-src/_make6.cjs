// Builds 6-adversaire.html from 2-planning.html and applies the one-line rule to both.
const fs = require('fs')
let s = fs.readFileSync('2-planning.html', 'utf8')
const typeOld = /<div class="row wrap" style="gap:6px;margin-bottom:8px">\s*<span class="chip on">Scrim<\/span>.*?<\/div>/s
const typeNew = `<div class="row" style="gap:6px;margin-bottom:8px"><span class="chip on">Scrim</span><span class="chip">Tournoi</span><span class="chip">Review VOD</span><span class="chip">Autre ▾</span></div>`
const advOld = /<div class="row wrap" style="gap:6px;margin-bottom:6px">\s*<span class="chip on">Kryptos<\/span>.*?<\/div>\s*<div class="input" style="margin-bottom:8px">\+ Nouvelle équipe \(nom, OP.GG multi\)<\/div>/s
const advNew = `<div class="row" style="gap:6px;margin-bottom:8px"><span class="chip on">Kryptos</span><span class="chip">Karmine</span><span class="chip">Aegis</span><span class="chip" style="ID">+11 ▾</span></div>`
s = s.replace(typeOld, typeNew).replace(advOld, advNew.replace(' style="ID"', ''))
fs.writeFileSync('2-planning.html', s)

let t = s.replace('<span class="chip">+11 ▾</span>', '<span class="chip on" style="border-style:solid">+11 ▾</span>')
t = t.replace('<span class="chip on">Kryptos</span>', '<span class="chip">Kryptos</span>')
const rows = [
  ['KC', 'Karmine Academy', 'scrim il y a 2 j', '#4DA3FF', true],
  ['KR', 'Kryptos', 'scrim il y a 5 j', '#FF9F43'],
  ['AE', 'Aegis Academy', 'scrim il y a 9 j', '#2ED573'],
  ['NV', 'Nova Esports', 'tournoi · 1 déc.', '#C084FC'],
  ['KO', 'Kollektiv', 'scrim · 28 nov.', '#FF5E5B'],
  ['KN', 'Knights Ac.', 'scrim · 21 nov.', '#E5A93C'],
  ['SL', 'Solary Ac.', 'scrim · 14 nov.', '#4DA3FF'],
]
const list = rows.map(([ini, name, when, col, hi]) => `<div class="row" style="height:36px;padding:0 10px;gap:10px;${hi ? 'background:#1E2535;' : ''}"><span style="width:24px;height:24px;border-radius:4px;background:${col}22;border:1px solid ${col};color:${col};font-size:10px;font-weight:800;display:grid;place-items:center">${ini}</span><span style="font-size:13px;font-weight:700;flex:1">${name}</span><span class="small steel">${when}</span></div>`).join('')
const pop = `
<div class="layer raised" style="left:1062px;top:398px;width:340px;padding:8px 0 0;border-color:#E5A93C;box-shadow:0 12px 30px #000c;z-index:60">
  <div style="padding:0 8px 8px"><div class="input" style="color:#F4F6FA">⌕ k<span style="border-left:1px solid #E5A93C;height:16px;margin-left:1px"></span><span class="small steel" style="margin-left:auto">14 équipes</span></div></div>
  <div class="small steel" style="padding:2px 10px 4px;letter-spacing:.06em">RÉCENTES D'ABORD · FILTRÉ « k »</div>
  ${list}
  <div class="small steel" style="padding:6px 10px">+ 2 autres plus anciennes…</div>
  <div class="row" style="height:40px;padding:0 10px;border-top:1px solid #2A3244;gap:8px"><span class="gold h">+ Nouvelle équipe</span><span class="small steel">nom, tag, lien OP.GG multi</span></div>
</div>`
t = t.replace('<span class="tag" style="left:1136px;top:131px">Proposé</span>', '<span class="tag" style="left:1136px;top:131px">Proposé</span>' + pop)
t = t.replace(/<div class="note"[^>]*>.*?<\/div>/s, `<div class="note" style="left:640px;top:740px;max-width:410px">Règle : une rangée de puces ne passe jamais à la ligne. Les 3 adversaires les plus récents en puces, le reste (« +11 ») dans un sélecteur avec recherche, logo et date du dernier match. « + Nouvelle équipe » vit en bas de ce sélecteur. Avec 3 ou 30 équipes, le panneau garde la même hauteur.</div>`)
fs.writeFileSync('6-adversaire.html', t)
console.log('ok')
