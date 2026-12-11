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
