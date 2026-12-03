// v2/48 · Lot 22 : éditeur de l'annonce « Looking for team » sans formulaire. L'image occupe la fenêtre ;
// on clique une zone repérée pour la modifier dans une petite pop-up ancrée ; les réglages globaux sont dans
// une barre compacte au-dessus de l'image. Les images sont les vraies affiches du harness (lft-src/, rendues par
// LftPoster le 03/12), avec les zones et les pop-ups dessinées par-dessus.
// node 48-lft-editeur.mjs [regex] → v2/48-<vue>[-<largeur>].png/.html + mesures
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const require = createRequire('D:/DEV/NexusMind/NexusMind/package.json');
const { chromium } = require('playwright');
const OUT = 'D:/DEV/NexusMind/NexusMind/docs/design/refonte-ui/v2/48-';
const T = { ground: '#0D0A06', panel: 'rgba(28,20,12,.94)', bronze: '#6B5330', line: '#3D2F1F', text: '#D9CDB8', low: '#A8987D', hi: '#F5E3BE', gold: '#D4A24C', goldB: '#F0C873', win: '#7FCB8E', grave: '#F0A860', side: '#6C9BD2', red: '#E0707A' };
const ROLE = (r) => `../../../../src/assets/roles/${r}-gold.svg`;
const EMBLEM = (t) => `https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default/images/ranked-emblem/emblem-${t}.png`;
const CH = (id) => `https://ddragon.leagueoflegends.com/cdn/16.23.1/img/champion/${id}.png`;

const css = (W) => `*{box-sizing:border-box;margin:0}body{background:${T.ground};color:${T.text};font:13.5px/1.4 "Sofia Sans",system-ui;-webkit-font-smoothing:antialiased;width:${W}px;height:100vh;overflow:hidden}
.ed{display:flex;flex-direction:column;height:100vh;padding:12px 20px 10px;gap:10px}.ed>*{flex:none}
.top{display:flex;align-items:center;gap:14px;min-height:36px}.top h1{font:800 24px/1 "Big Shoulders Display";letter-spacing:.03em;text-transform:uppercase;color:${T.hi}}.top .r{margin-left:auto;display:flex;gap:8px;align-items:center}
.btn{display:inline-flex;align-items:center;gap:6px;font:600 13px "Sofia Sans";padding:6px 12px;border-radius:7px;border:1px solid ${T.gold}99;color:${T.goldB};white-space:nowrap}.btn.p{background:linear-gradient(180deg,${T.goldB},${T.gold});color:#1a1006;border:0}.btn.q{border-color:${T.line};color:${T.low}}.btn.s{padding:3px 9px;font-size:12px}.btn.x{border:0;color:${T.low};font-size:18px;padding:2px 6px}
.note{color:${T.low};font-size:12px}
.sbar{display:flex;align-items:center;gap:8px;padding:6px 10px;border:1px solid ${T.bronze}77;border-radius:8px;background:${T.panel};position:relative;z-index:10;white-space:nowrap}
.sbar>*{flex:none}.grp{display:inline-flex;align-items:center;gap:7px}.grp.push{margin-left:auto}.dd{white-space:nowrap}.zl2{display:none}.wl{display:none!important}
@media (min-width:1600px){.wl{display:inline!important}.ed{display:grid;grid-template-columns:236px minmax(0,1fr);grid-template-rows:auto minmax(0,1fr) auto;column-gap:16px;row-gap:10px}.top,.foot{grid-column:1/3}
.sbar{flex-direction:column;align-items:stretch;white-space:normal;gap:9px;padding:12px;min-height:0}.sbar .sep{width:auto;height:1px;margin:0}.grp{justify-content:space-between}.grp.push{margin-left:0}.grp>.dd{flex:1}.grp .sl i{width:110px}
.sbar .pop{top:0!important;left:calc(100% + 12px)!important}
.zl2{display:flex;flex-direction:column;flex:1 1 auto;min-height:0;border-top:1px solid #3D2F1F;padding-top:10px;gap:2px}.zr{flex:1 1 0;max-height:44px;min-height:26px;display:flex;align-items:center;gap:8px;padding:0 8px;border-radius:6px;font-size:12.5px}.zr small{margin-left:auto;color:#A8987D;font-size:11.5px;max-width:96px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.zr.on{background:#D4A24C1F;color:#F5E3BE;box-shadow:inset 2px 0 0 #D4A24C}}
.sbar .lab{font-size:11.5px;color:${T.low}}.sep{width:1px;height:22px;background:${T.line};flex:none;margin:0 2px}
.seg{display:inline-flex;border:1px solid ${T.line};border-radius:6px;overflow:hidden}.seg a{padding:3px 9px;font-size:12.5px;white-space:nowrap}.seg a.on{background:${T.gold}2E;color:${T.goldB};font-weight:600}
.dot{width:16px;height:16px;border-radius:50%;display:inline-block;border:2px solid transparent}.dot.on{border-color:${T.hi};box-shadow:0 0 0 2px ${T.ground} inset}
.dd{display:inline-flex;align-items:center;gap:6px;font-size:12.5px;padding:3px 9px;border:1px solid ${T.bronze};border-radius:6px;color:${T.hi}}.dd small{color:${T.low};font-size:11.5px}.dd.open{border-color:${T.goldB};background:${T.gold}1A}
.sl{display:inline-flex;align-items:center;gap:6px;font-size:12px;color:${T.low}}.sl i{width:52px;height:4px;border-radius:2px;background:${T.line};position:relative;display:inline-block}.sl i b{position:absolute;left:0;top:0;bottom:0;border-radius:2px;background:${T.gold}}.sl i u{position:absolute;top:-4px;width:12px;height:12px;border-radius:50%;background:${T.goldB};transform:translateX(-50%)}
.stage{flex:1 1 auto;min-height:0;position:relative;display:flex;align-items:center;justify-content:center}
.img{position:relative;flex:none}.img>img.poster{width:100%;height:100%;display:block;border-radius:6px;box-shadow:0 18px 50px #000c}
.z{position:absolute;border-radius:6px}
.reveal .z{outline:1px dashed ${T.goldB}55;outline-offset:2px}
.z.hov{outline:2px dashed ${T.goldB}!important;outline-offset:3px;background:${T.goldB}14}.z.sel{outline:2px solid ${T.goldB}!important;outline-offset:3px;background:${T.goldB}10;box-shadow:0 0 0 9999px #0d0a0655}
.zl{position:absolute;left:-3px;top:-26px;font:600 11.5px "Sofia Sans";color:#1a1006;background:${T.goldB};padding:2px 8px;border-radius:5px 5px 5px 0;white-space:nowrap}
.addph{position:absolute;display:flex;align-items:center;justify-content:center;border:1.5px dashed ${T.goldB}aa;border-radius:999px;color:${T.goldB};font-weight:600;background:#0d0a06aa;white-space:nowrap}
.pop{position:absolute;z-index:30;background:#1e160d;border:1px solid ${T.bronze};border-radius:10px;box-shadow:0 18px 44px #000d;padding:12px 14px;display:flex;flex-direction:column;gap:10px;font-size:13px}
.pop h4{font:800 14px "Big Shoulders Display";letter-spacing:.06em;text-transform:uppercase;color:${T.hi};display:flex;align-items:center;gap:8px}.pop h4 small{font:400 12px "Sofia Sans";text-transform:none;letter-spacing:0;color:${T.low}}
.pop .rowp{display:flex;align-items:center;gap:8px;white-space:nowrap}.pop .lab{font-size:11.5px;color:${T.goldB};font-weight:600;letter-spacing:.03em}
.pop .ft{display:flex;gap:8px;align-items:center;border-top:1px solid ${T.line};padding-top:10px}
.ta{border:1px solid ${T.bronze};border-radius:7px;background:#0d0a06;padding:8px 10px;color:${T.hi};min-height:64px;line-height:1.45}.ta .cur{display:inline-block;width:1.5px;height:15px;background:${T.goldB};vertical-align:-2px;margin-left:1px}
.sw{width:30px;height:17px;border-radius:9px;background:${T.line};position:relative;flex:none}.sw::after{content:"";position:absolute;top:2px;left:2px;width:13px;height:13px;border-radius:50%;background:${T.low}}.sw.on{background:${T.gold}}.sw.on::after{left:15px;background:#1a1006}
.ck{display:inline-flex;align-items:center;gap:6px;font-size:12.5px;padding:3px 9px 3px 6px;border:1px solid ${T.line};border-radius:6px}.ck i{width:13px;height:13px;border-radius:3px;border:1px solid ${T.low};font:700 10px/12px system-ui;text-align:center;font-style:normal}.ck.on{border-color:${T.bronze};color:${T.hi}}.ck.on i{background:${T.gold};border-color:${T.gold};color:#1a1006}
.opt{flex:1;border:1px solid ${T.line};border-radius:8px;padding:7px 9px;display:flex;align-items:center;gap:8px}.opt.on{border-color:${T.gold};background:${T.gold}14}.opt b{color:${T.hi}}
.rl{width:26px;height:26px;border:1px solid ${T.line};border-radius:6px;display:grid;place-items:center}.rl.on{border-color:${T.gold};background:${T.gold}22}.rl img{width:16px;height:16px}
.th{width:34px;height:34px;border-radius:6px;border:1px solid ${T.line}}.th.on{outline:2px solid ${T.goldB};outline-offset:1px}
.lis{width:32px;height:54px;border-radius:3px;background:#2a1f12 center/100% 100% no-repeat;border:1px solid ${T.line};flex:none}.lis.on{outline:2px solid ${T.goldB};outline-offset:1px}.lis.rw{background-size:contain;background-color:#1a130b}
.chip{display:inline-flex;align-items:center;gap:5px;font-size:12px;padding:2px 9px;border:1px solid ${T.line};border-radius:12px;white-space:nowrap}.chip.on{border-color:${T.gold};color:${T.goldB}}.chip.add{border-style:dashed;color:${T.low}}
.blk{display:flex;flex-direction:column;gap:8px;border:1px solid ${T.line};border-radius:8px;padding:9px 10px}.bgos{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}.bgo{display:flex;flex-direction:column;gap:4px;align-items:center;font-size:11.5px;color:${T.low};text-align:center;line-height:1.2}.bgo.on{color:${T.hi}}.bgp{width:100%;height:38px;border-radius:6px;border:1px solid ${T.line}}.bgo.on .bgp{outline:2px solid ${T.goldB};outline-offset:1px}.hex{font:12px ui-monospace,Consolas,monospace;border:1px solid ${T.bronze};border-radius:5px;padding:2px 6px;color:${T.hi};margin-left:auto}
.pat{width:30px;height:30px;border-radius:6px;border:1px solid ${T.line}}.pat.on{outline:2px solid ${T.goldB};outline-offset:1px}
.foot{display:flex;align-items:center;gap:14px;min-height:18px}
.n{display:none!important}
@media (max-width:1200px){.w{display:none!important}.n{display:inline-flex!important}.top h1{font-size:20px}.btn{padding:5px 10px;font-size:12.5px}}`;

// Zones de l'affiche (en % de l'image), relevées sur le rendu de LftPoster.
const ZM = {
  format: ['Format · accroche', 43.4, 4.6, 13.2, 4.2], title: ['Titre', 29, 7.6, 42.2, 9.8], region: ['Région', 25.4, 16.6, 4.6, 5.2], sub: ['Sous-titre', 31.6, 16.6, 23.6, 5.2], lang: ['Langues', 57.2, 16.6, 17.4, 5.2],
  strengths: ['Points forts recherchés', 14.2, 21.2, 40, 4.2], required: ['Minimum requis', 56.2, 21.2, 29.6, 4.2],
  seat1: ['Rôle recherché', 8.2, 27.6, 15.7, 52.1], seat2: ['Rôle recherché', 25.2, 27.6, 15.7, 52.1], seat3: ['Rôle recherché', 42.2, 27.6, 15.7, 52.1], p1: ['Carte joueur', 59.1, 27.6, 15.7, 52.1], p2: ['Carte joueur', 76.1, 27.6, 15.7, 52.1],
  tags: ['Tags', 37, 81.6, 26, 4.6], msg: ['Texte libre', 29.6, 87, 40.8, 6.4], discord: ['Discord', 3.6, 88.8, 15.2, 4.8],
};
const ZS = {
  kicker: ['Format · accroche', 42.4, 4.4, 15.2, 3], seek: ['Sous-titre', 3.8, 6.4, 20, 8.6], lang: ['Langues', 81.6, 6.4, 14.6, 8.6], region: ['Région', 44.8, 7.6, 10.4, 10],
  role: ['Rôle', 46.4, 23.6, 7.4, 13.8], name: ['Joueur', 41.6, 38, 17, 21.4], rank: ['Rang et stats', 31.6, 60.8, 38.2, 13.4], mains: ['Champions affichés', 81.6, 23.6, 15.4, 57],
  tags: ['Tags', 36.2, 80.8, 27.8, 5.2], msg: ['Texte libre', 28.8, 86.8, 42.6, 6.6], discord: ['Discord', 3.6, 88.6, 16.2, 5.2],
};
const zone = ([lab, x, y, w, h], cls = '', label = false) => `<div class="z ${cls}" style="left:${x}%;top:${y}%;width:${w}%;height:${h}%">${label ? `<span class="zl">${lab} ✎</span>` : ''}</div>`;

// ---------------------------------------------------------------- barres
const ACC = ['#D4A24C', '#4FB3C9', '#C9404C', '#4FAE7B', '#8A6BD1'];
const TOP = `<div class="top"><h1>Annonce LFT</h1><span class="note w">Clique une zone de l’image pour la modifier</span><div class="r"><span class="btn q">⧉ Copier l’image</span><span class="btn p">⤓ Enregistrer en PNG</span><span class="btn x" title="Fermer">✕</span></div></div>`;
const sl = (l, v) => `<span class="sl">${l} <i><b style="width:${v}%"></b><u style="left:${v}%"></u></i></span>`;
const g = (lab, ctl, cls = '') => `<span class="grp ${cls}">${lab ? `<span class="lab">${lab}</span>` : ''}${ctl}</span>`;
const ZLIST = [['Format · accroche', 'Multi search'], ['Titre', 'auto'], ['Région', 'EUW'], ['Sous-titre', 'Team SLE ou équivalent'], ['Langues', 'Français, English'], ['Points forts recherchés', '3 dont 1 écrit'], ['Minimum requis', '2'], ['Rôles recherchés', 'Top, Jungle, Mid'], ['Cartes joueur', 'Gemox, めいい (invitée)'], ['Tags', '3'], ['Texte libre', '78 / 140'], ['Discord', 'hexa_gemox']];
const SBAR = (open, menu = '', sel = '') => `<div class="sbar">${g('Format', '<span class="seg"><a class="on">16:9</a><a>2:1</a></span>')}<span class="sep"></span>
${g('<span class="w">Couleur</span>', ACC.map((c, i) => `<span class="dot${i === 0 ? ' on' : ''}" style="background:${c}"></span>`).join(''))}<span class="sep"></span>
${g('Fond', '<span class="dd"><span class="dot" style="width:12px;height:12px;background:linear-gradient(135deg,#3a2614,#120d09)"></span>Comme les cartes ▾</span>', 'w')}${g('', sl('Filtre', 40), 'w')}${g('', sl('Lumière', 55), 'w')}${g('', sl('Flou', 20), 'w')}
${g('', `<span class="dd${open === 'style' ? ' open' : ''}" style="position:relative">✦ Style<span class="w"> du fond</span> ▾${open === 'style' ? menu : ''}</span>`)}<span class="sep"></span>
${g('', `<span class="dd${open === 'rank' ? ' open' : ''}" style="position:relative">Rangs : <b style="color:${T.hi}">actuels</b><small class="w"> · LP, WR, parties</small> ▾${open === 'rank' ? menu : ''}</span>`)}
${g('<span class="w wl">Langue de l’image</span>', '<span class="seg"><a class="on">FR</a><a>EN</a></span>', 'push')}${g('', '<span class="btn q s w">↻ Relire les rangs</span>')}
<div class="zl2"><span class="lab" style="color:${T.goldB};font-weight:600">ZONES DE L’IMAGE</span><span class="note">aussi au clavier : Tab puis Entrée</span>${ZLIST.map(([l, v]) => `<span class="zr${l === sel ? ' on' : ''}"><span>${l}</span><small>${v}</small></span>`).join('')}</div></div>`;
const FOOT = (t) => `<div class="foot"><span class="note">${t}</span><span class="note w" style="margin-left:auto">1920 × 1080 px · rien n’est publié tant que tu n’as pas copié ou enregistré l’image</span></div>`;

// ---------------------------------------------------------------- pop-ups
const pop = (x, y, w, body, cls = '') => `<div class="pop ${cls}" data-clamp style="left:${x}%;top:${y}%;width:${w}px">${body}</div>`;
const sw = (on) => `<span class="sw${on ? ' on' : ''}"></span>`;
const ck = (l, on) => `<span class="ck${on ? ' on' : ''}"><i>${on ? '✓' : ''}</i>${l}</span>`;
const POP_TEXT = pop(29.6, 87, 400, `<h4>Texte libre <small>une phrase, sous les tags</small></h4>
<div class="ta">Je main ADC, je cherche une team sérieuse afin de participer à des tournois.<span class="cur"></span></div>
<div class="rowp"><span class="note">78 / 140</span><span class="note" style="margin-left:auto">Affiché sur l’image</span>${sw(1)}</div>
<div class="ft"><span class="btn q s">Effacer</span><span class="note" style="margin-left:auto">Entrée pour valider · Échap pour annuler</span><span class="btn p s">OK</span></div>`, 'above');
const emb = (t, w) => { const iw = w / 0.3, ih = (iw * 9) / 16; return `<span style="position:relative;width:${w}px;height:${Math.round(w * 0.75)}px;display:inline-block;overflow:hidden;flex:none"><img src="${EMBLEM(t)}" style="position:absolute;width:${iw}px;height:${ih}px;max-width:none;left:${(w - iw) / 2}px;top:${(w * 0.75) / 2 - ih * 0.475}px"></span>`; };
const tagc = (t, perso) => `<span class="chip on"${perso ? ' style="border-style:dashed"' : ''}>${t}${perso ? ' <small style="color:' + T.low + '">perso</small>' : ''} <span style="color:${T.low}">✕</span></span>`;
const POP_STR = pop(14.2, 21.2, 400, `<h4>Points forts recherchés <small>4 au plus · écris-les ou pioche dans la liste</small></h4>
<div style="display:flex;flex-wrap:wrap;gap:6px">${tagc('Maîtrise')}${tagc('Conscience de la carte')}${tagc('Shotcall en anglais', 1)}</div>
<div class="rowp"><div class="ta" style="min-height:0;flex:1;padding:6px 10px">Calme en<span class="cur"></span><span class="note"> · Entrée pour ajouter</span></div><span class="dd open">Liste ▾</span></div>
<div style="display:flex;flex-direction:column;gap:6px"><span class="lab">SUGGESTIONS <span class="note" style="font-weight:400;letter-spacing:0">fondamentaux, facultatif</span></span><div style="display:flex;flex-wrap:wrap;gap:6px">${['Calme en teamfight', 'Gestion des waves', 'Trades', 'Jungle tracking', 'Contrôle de la vision', 'Tempo', 'Prise de décision'].map((t, i) => `<span class="chip${i === 0 ? ' on' : ''}" style="${i === 0 ? 'background:' + T.gold + '1F' : ''}">+ ${t}</span>`).join('')}</div><span class="note">La liste suit ce que tu tapes ; une étiquette écrite à la main est gardée telle quelle.</span></div>
<div class="ft"><span class="note">3 / 4</span><span class="note" style="margin-left:auto">Affiché sur l’image</span>${sw(1)}<span class="btn p s">OK</span></div>`);
const TIERS = ['iron', 'bronze', 'silver', 'gold', 'platinum', 'emerald', 'diamond', 'master', 'grandmaster', 'challenger'];
const POP_SEAT = pop(8.2, 27.6, 372, `<h4>Poste recherché <small>place 1 sur 3</small><span class="btn x" style="margin-left:auto;font-size:15px">✕</span></h4>
<div class="rowp"><span class="lab" style="width:74px">RÔLE</span>${['top', 'jungle', 'mid', 'bot', 'support'].map((r) => `<span class="rl${r === 'top' ? ' on' : ''}"><img src="${ROLE(r)}"></span>`).join('')}</div>
<div style="display:flex;flex-direction:column;gap:7px"><div class="rowp"><span class="lab" style="width:74px">RANG MIN.</span><span class="seg"><a>Aucun</a><a class="on">Choisir</a></span></div>
<div class="rowp" style="gap:3px;padding-left:82px">${TIERS.map((t) => `<span title="${t}" style="width:24px;height:24px;border-radius:5px;border:1px solid ${t === 'diamond' ? T.goldB : T.line};background:${t === 'diamond' ? T.gold + '22' : 'transparent'};display:grid;place-items:center;overflow:hidden">${emb(t, 22)}</span>`).join('')}</div>
<div class="rowp"><span style="width:74px"></span><span class="seg"><a class="on">IV</a><a>III</a><a>II</a><a>I</a></span><span class="note" style="margin-left:auto">ou plus</span></div>
<span class="note" style="padding-left:82px;white-space:normal">Sur l’image : « TOP RECHERCHÉ » puis « DIAMANT IV+ » avec l’emblème. Dès Maître, pas de division.</span></div>
<div class="rowp"><span class="lab" style="width:74px">TEXTE</span><div class="ta" style="min-height:0;flex:1;padding:6px 10px">Lane dominante, TP propre<span class="cur"></span></div></div>
<div class="rowp"><span style="width:74px"></span><span class="note">facultatif · 24 / 40</span></div>
<div class="ft"><span class="btn q s">Retirer la place</span><span class="note" style="margin-left:auto">ou y mettre un joueur</span><span class="btn p s">OK</span></div>`, 'right');
const POP_PLAYER = pop(59.1, 27.6, 384, `<h4>Carte de Gemox <small>compte Ascend</small><span class="btn x" style="margin-left:auto;font-size:15px">✕</span></h4>
<div class="rowp"><span class="lab" style="width:62px">PLACE</span>${['top', 'jungle', 'mid', 'bot', 'support'].map((r) => `<span class="rl${r === 'bot' ? ' on' : ''}"><img src="${ROLE(r)}"></span>`).join('')}<span class="dd" style="margin-left:auto">Gemox ▾</span></div>
<div style="display:flex;flex-direction:column;gap:6px"><div class="rowp"><span class="lab" style="width:62px">NOM</span><b style="color:${T.hi}">Gemox</b><span class="note">nom Ascend</span></div>
<div class="rowp"><span style="width:62px"></span><span class="note">Afficher le Riot ID en petit</span><span class="note" style="color:${T.text}">SLAY Gemox#ADC</span>${sw(1).replace('class="sw on"', 'class="sw on" style="margin-left:auto"')}</div></div>
<div class="rowp"><span class="lab" style="width:62px">LISERÉ</span>${[['ancien', 'Ancien liseré'], ['asiatique', 'Asiatique'], ['hextech', 'Hextech']].map(([k, t]) => `<span class="lis${k === 'asiatique' ? ' on' : ''}" title="${t}" style="background-image:url(../cadres-v3/defaut/${k}.svg)"></span>`).join('')}<span class="sep" style="height:30px"></span><span class="lis rw" title="Cadre MVP (récompense)" style="background-image:url(../cadres-v3/hd/mvp.webp)"></span><span class="note" style="white-space:normal;line-height:1.25">Asiatique<br>+ cadre MVP gagné</span></div>
<div class="rowp"><span class="lab" style="width:62px">ART</span>${['Tristana', 'Jinx', 'Ezreal', 'Kaisa', 'Xayah'].map((c, i) => `<img class="th${i === 0 ? ' on' : ''}" src="${CH(c)}">`).join('')}<span class="dd" style="margin-left:auto">Skin ▾</span></div>
<div style="display:flex;flex-direction:column;gap:7px"><div class="rowp"><span class="lab">RANG</span><span class="note" style="margin-left:auto">Afficher</span>${sw(1)}</div>
<div class="rowp" style="gap:8px"><span class="opt">${emb('diamond', 30)}<span><b>Actuel</b><br><span class="note">Diamant IV · 12 LP</span></span></span><span class="opt on">${emb('master', 30)}<span><b>Peak</b><br><span class="note">Maître · 312 LP</span></span></span></div>
<span class="note" style="white-space:normal">Peak : le plus haut rang de la saison (12/11). Dès Maître, les LP s’écrivent avec le rang (« PEAK MAÎTRE · 312 LP »), même si les stats sont masquées.</span></div>
<div style="display:flex;flex-direction:column;gap:7px"><div class="rowp"><span class="lab">STATS</span><span class="note" style="margin-left:auto">Afficher</span>${sw(1)}</div><div class="rowp"><span class="ck" style="opacity:.5" title="Dès Maître, les LP sont dans le rang"><i>✓</i>LP dans le rang</span>${ck('Winrate', 1)}${ck('Parties', 1)}</div></div>
<div class="rowp"><span class="lab" style="width:62px">CHAMPIONS</span><span class="seg"><a>0</a><a>1</a><a>2</a><a class="on">3</a></span></div>
<div class="rowp" style="flex-wrap:wrap;gap:6px"><span class="lab" style="margin-right:2px">POINTS FORTS</span><span class="chip on">Trades</span><span class="chip on">Gestion des waves</span><span class="chip add">+ Ajouter</span></div>
<div class="ft"><span class="btn q s">Retirer de l’annonce</span><span class="note" style="margin-left:auto;text-decoration:underline">Rang et stats pour tous</span><span class="btn p s">OK</span></div>`, 'left');
const POP_SOLO = pop(31.6, 60.8, 360, `<h4>Rang et stats <small>Nyra#MID</small><span class="btn x" style="margin-left:auto;font-size:15px">✕</span></h4>
<div class="rowp"><span class="lab">RANG</span><span class="note" style="margin-left:auto">Afficher</span>${sw(1)}</div>
<div class="rowp" style="gap:8px"><span class="opt on">${emb('emerald', 30)}<span><b>Actuel</b><br><span class="note">Émeraude I · 78 LP</span></span></span><span class="opt">${emb('diamond', 30)}<span><b>Peak</b><br><span class="note">Diamant IV · saison 2026</span></span></span></div>
<div class="rowp"><span class="lab">FILE</span><span class="seg" style="margin-left:auto"><a class="on">Solo/Duo</a><a>Flex</a></span></div>
<div class="rowp"><span class="lab">STATS</span><span class="note" style="margin-left:auto">Afficher</span>${sw(1)}</div><div class="rowp">${ck('LP', 1)}${ck('Winrate', 1)}${ck('Parties', 1)}</div>
<div class="ft"><span class="note">Rang lu chez Riot il y a 4 min</span><span class="btn q s" style="margin-left:auto">↻ Relire</span><span class="btn p s">OK</span></div>`, 'above');
const PATS = ['#2a2014', 'repeating-linear-gradient(45deg,#2a2014 0 6px,#3a2c1a 6px 9px)', 'radial-gradient(circle at 50% 50%,#4a381f 0 3px,#2a2014 4px)', 'repeating-linear-gradient(0deg,#2a2014 0 7px,#3a2c1a 7px 9px)', 'conic-gradient(from 45deg,#2a2014 25%,#3a2c1a 0 50%,#2a2014 0 75%,#3a2c1a 0)', 'repeating-radial-gradient(circle,#2a2014 0 5px,#3a2c1a 5px 7px)', 'linear-gradient(160deg,#4a381f,#1a130b)'];
const BGOPT = (k, t, prev, on, inner = '') => `<span class="bgo${on ? ' on' : ''}"><span class="bgp" style="${prev}">${inner}</span><span>${t}</span></span>`;
const STYLE_MENU = `<div class="pop" style="top:calc(100% + 8px);left:0;width:372px;white-space:normal"><h4>Style</h4>
<div class="blk"><span class="lab">FOND DE L’ANNONCE <span class="note" style="font-weight:400;letter-spacing:0">derrière les cartes</span></span>
<div class="bgos">${BGOPT('same', 'Comme les cartes', 'background:linear-gradient(135deg,#3a2614,#120d09)')}${BGOPT('app', 'Fond Ascend', 'background:url(../../../../src/assets/ascend-bg-swirl-1.jpg) center/cover')}${BGOPT('img', 'Image du PC', 'background:#1a130b;display:grid;place-items:center;color:' + T.low + ';font-size:16px', 0, '⤒')}${BGOPT('uni', 'Couleur unie', 'background:#12262A', 1)}</div>
<div class="rowp" style="gap:6px"><span class="lab" style="width:56px">COULEUR</span>${['#12262A', '#1A1410', '#2A1220', '#101A2E', '#1C2414'].map((c, i) => `<span class="dot${i === 0 ? ' on' : ''}" style="background:${c};width:20px;height:20px;border-color:${i === 0 ? T.hi : T.line}"></span>`).join('')}<span class="hex">#12262A</span><span class="dot" style="width:20px;height:20px;background:conic-gradient(#e0707a,#f0c873,#7fcb8e,#81bcef,#a98be0,#e0707a)" title="Autre couleur"></span></div>
<div class="rowp"><span class="lab" style="width:56px">FILTRE</span>${sl('', 0)}<span class="note" style="margin-left:auto">0 %</span></div>
<div class="rowp"><span class="lab" style="width:56px">LUMIÈRE</span>${sl('', 50)}<span class="note" style="margin-left:auto">50 %</span></div>
<div class="rowp"><span class="lab" style="width:56px">FLOU</span>${sl('', 0)}<span class="note" style="margin-left:auto">0 %</span></div>
<span class="note">Image du PC : choisie puis cadrée (zoom et position, à la souris sur l’affiche). Filtre, lumière et flou ne touchent que ce fond, jamais les cartes ni les textes.</span></div>
<div class="blk"><span class="lab">FOND DES CARTES</span>
<div class="rowp"><span class="seg"><a class="on">Art du champion</a><a>Motif</a></span><span class="note" style="margin-left:auto">par carte : depuis la carte</span></div>
<div class="rowp" style="gap:6px">${PATS.map((p, i) => `<span class="pat${i === 2 ? ' on' : ''}" style="background:${p};width:26px;height:26px"></span>`).join('')}</div></div>
<div class="rowp"><span class="lab" style="width:56px">CADRE</span><span class="note" style="flex:1">liseré doré et coins de l’affiche</span>${sw(1)}</div>
<div class="ft"><span class="btn q s">Réinitialiser</span><span class="note" style="margin-left:auto">S’applique à toute l’image</span></div></div>`;
const RANK_MENU = `<div class="pop" style="top:calc(100% + 8px);left:0;width:320px;white-space:normal"><h4>Rangs et stats <small>pour tous les joueurs</small></h4>
<div class="rowp"><span class="lab" style="width:60px">RANG</span><span class="seg"><a class="on">Actuel</a><a>Peak</a><a>Masqué</a></span></div>
<div class="rowp"><span class="lab" style="width:60px">STATS</span>${ck('LP', 1)}${ck('WR', 1)}${ck('Parties', 1)}</div>
<span class="note">Une carte réglée à part garde son choix : 1 sur 2 (Gemox, peak).</span></div>`;

// ---------------------------------------------------------------- vues
const IMG = (src, inner, cls = '') => `<div class="stage"><div class="img ${cls}" data-ar="1.7778"><img class="poster" src="lft-src/${src}.png">${inner}</div></div>`;
const zonesOf = (Z, hov, sel) => Object.entries(Z).map(([k, z]) => zone(z, k === hov ? 'hov' : k === sel ? 'sel' : '', k === hov || k === sel)).join('');
const PEAK = `<div style="position:absolute;left:60.4%;top:58.4%;width:13.2%;height:13.4%;background:linear-gradient(180deg,#120d0900,#100c08 16%,#100c08);display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:2%"><span style="display:flex;justify-content:center;width:100%;height:50%"><img src="${EMBLEM('master')}" style="height:250%;margin-top:-30%"></span><span data-fs="0.0158" style="font:800 1px 'Big Shoulders Display';color:${T.hi};letter-spacing:.02em;line-height:1;display:flex;align-items:center;gap:.28em;white-space:nowrap"><span data-fs="0.0078" style="font:700 1px 'Sofia Sans';letter-spacing:.12em;color:#1a1006;background:${T.goldB};padding:.15em .45em;border-radius:3px">PEAK</span>MAÎTRE<span style="color:${T.goldB}">·</span>312 LP</span><span data-fs="0.0071" style="font:500 1px ui-monospace,Consolas,monospace;color:#cbbfa8;letter-spacing:.02em;white-space:nowrap;margin-bottom:2%">52 % WR · 186 parties</span></div>`;
const ADD_TAG = `<div class="addph" data-fs="0.0105" style="left:63.6%;top:82.2%;width:7.6%;height:3.6%;font-size:1px">+ tag</div>`;
const VIEWS = [
  ['1-repos', `<div class="ed">${TOP}${SBAR()}${IMG('multi3', zonesOf(ZM))}${FOOT('Survole l’image : les zones modifiables s’entourent ; clique pour modifier. Les cartes gardent le liseré choisi au Lobby.')}</div>`],
  ['2-survol', `<div class="ed">${TOP}${SBAR('', '', 'Titre')}${IMG('multi3', zonesOf(ZM, 'title') + ADD_TAG, 'reveal')}${FOOT('Titre : « On cherche 3 joueurs » se remplit seul ; clique pour l’écrire toi-même.')}</div>`],
  ['3-popup-texte', `<div class="ed">${TOP}${SBAR('', '', 'Points forts recherchés')}${IMG('multi3', zonesOf(ZM, null, 'strengths') + POP_STR)}${FOOT('« Shotcall en anglais » est écrit à la main ; les fondamentaux ne sont plus qu’une suggestion. Même logique pour Minimum requis.')}</div>`],
  ['4-popup-joueur', `<div class="ed">${TOP}${SBAR('', '', 'Cartes joueur')}${IMG('multi3', PEAK + zonesOf(ZM, null, 'p1') + POP_PLAYER)}${FOOT('Gemox (compte Ascend) : nom Ascend, Riot ID en petit, liseré asiatique, peak Maître avec ses LP sur la ligne du rang. めいい (invitée) : nom LoL, ancien liseré.')}</div>`],
  ['5-style', `<div class="ed">${TOP}${SBAR('style', STYLE_MENU).replace('linear-gradient(135deg,#3a2614,#120d09)"></span>Comme les cartes ▾', '#12262A"></span>Couleur unie ▾')}${IMG('multi-uni', zonesOf(ZM))}${FOOT('Fond de l’annonce en couleur unie ; les cartes gardent leur art et leur liseré.')}</div>`],
  ['6-rangs-tous', `<div class="ed">${TOP}${SBAR('rank', RANK_MENU)}${IMG('multi3', PEAK + zonesOf(ZM))}${FOOT('Le réglage commun vaut pour chaque carte, sauf celles réglées à part.')}</div>`],
  ['8-poste-recherche', `<div class="ed">${TOP}${SBAR('', '', 'Rôles recherchés').replace('Top, Jungle, Mid', 'Top (Diamant IV+), Jungle, Mid')}${IMG('multi3-seat', zonesOf(ZM, null, 'seat1') + POP_SEAT)}${FOOT('Une place recherchée peut demander un rang minimum et une courte précision.')}</div>`],
  ['7-solo-rang', `<div class="ed">${TOP}${SBAR('', '', 'Rang et stats').replace(/<div class="zl2">[\s\S]*?<\/div><\/div>$/, `<div class="zl2"><span class="lab" style="color:${T.goldB};font-weight:600">ZONES DE L’IMAGE</span><span class="note">aussi au clavier : Tab puis Entrée</span>${[['Format · accroche', 'Solo'], ['Sous-titre', 'Team SLE ou équivalent'], ['Région', 'EUW'], ['Langues', 'Français, English'], ['Rôle', 'Mid'], ['Joueur', 'Nyra'], ['Rang et stats', 'actuel'], ['Champions affichés', '5'], ['Tags', '3'], ['Texte libre', '78 / 140'], ['Discord', 'hexa_gemox']].map(([l, v]) => `<span class="zr${l === 'Rang et stats' ? ' on' : ''}"><span>${l}</span><small>${v}</small></span>`).join('')}</div></div>`)}${IMG('solo', zonesOf(ZS, null, 'rank') + POP_SOLO)}${FOOT('Solo : les mêmes zones, autour d’un seul joueur.')}</div>`],
];

// Mise en page : l'image en « contain » dans la scène, tailles de police relatives à l'image, pop-ups gardées dans la fenêtre.
const LAYOUT = `<script>(function(){function go(){var st=document.querySelector('.stage'),im=st.querySelector('.img');var ar=+im.dataset.ar,sw=st.clientWidth,sh=st.clientHeight;var w=Math.min(sw,sh*ar),h=w/ar;im.style.width=w+'px';im.style.height=h+'px';
[].forEach.call(document.querySelectorAll('[data-fs]'),function(e){e.style.fontSize=(w*+e.dataset.fs)+'px'});
[].forEach.call(im.querySelectorAll('.pop[data-clamp]'),function(p){var x=parseFloat(p.style.left)/100*w,y=parseFloat(p.style.top)/100*h,ph=p.offsetHeight,pw=p.offsetWidth,z=im.querySelector('.z.sel'),zr=z?{l:z.offsetLeft,t:z.offsetTop,w:z.offsetWidth,h:z.offsetHeight}:{l:x,t:y,w:0,h:0};
var L,Tp;if(p.classList.contains('left')){L=zr.l-pw-14;Tp=zr.t+zr.h/2-ph/2}else if(p.classList.contains('right')){L=zr.l+zr.w+14;Tp=zr.t+zr.h/2-ph/2}else if(p.classList.contains('above')){L=zr.l+zr.w/2-pw/2;Tp=zr.t-ph-14}else{L=zr.l;Tp=zr.t+zr.h+14}
var r=im.getBoundingClientRect();var minL=8-r.left,maxL=innerWidth-8-r.left-pw,minT=8-r.top,maxT=innerHeight-8-r.top-ph;L=Math.max(minL,Math.min(maxL,L));Tp=Math.max(minT,Math.min(maxT,Tp));p.style.left=L+'px';p.style.top=Tp+'px'});
[].forEach.call(document.querySelectorAll('.sbar .pop'),function(p){var r=p.getBoundingClientRect();if(r.right>innerWidth-8)p.style.left=(parseFloat(getComputedStyle(p).left)-(r.right-innerWidth+8))+'px'});
document.body.setAttribute('data-ready','1')}
Promise.all(['400 13px "Sofia Sans"','600 13px "Sofia Sans"','800 20px "Big Shoulders Display"'].map(function(f){return document.fonts.load(f)})).then(function(){return document.fonts.ready}).then(go,go)})();</script>`;
const page = (W, body) => `<!doctype html><html lang="fr"><head><meta charset="utf-8"><link href="https://fonts.googleapis.com/css2?family=Sofia+Sans:wght@400;500;600;700&family=Big+Shoulders+Display:wght@700;800&display=swap" rel="stylesheet"><style>${css(W)}</style></head><body>${body}${LAYOUT}</body></html>`;

const ONLY = process.argv[2] ? new RegExp(process.argv[2]) : null;
const b = await chromium.launch({ channel: 'msedge' });
const rep = [];
for (const [id, body] of VIEWS) for (const W of [1440, 1024, 1920]) {
  if (ONLY && !ONLY.test(id)) continue;
  const H = W === 1024 ? 768 : W === 1920 ? 1080 : 900;
  const f = `${OUT}lft-${id}${W === 1440 ? '' : '-' + W}`;
  writeFileSync(f + '.html', page(W, body));
  const p = await b.newPage({ viewport: { width: W, height: H } }); await p.goto('file:///' + f + '.html');
  await p.waitForLoadState('networkidle'); await p.waitForFunction(() => document.body.dataset.ready === '1'); await p.waitForTimeout(200);
  const m = await p.evaluate(() => {
    const st = document.querySelector('.stage').getBoundingClientRect(), im = document.querySelector('.img').getBoundingClientRect();
    const out = [...document.querySelectorAll('.pop')].map((e) => e.getBoundingClientRect()).filter((r) => r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight).length;
    const bar = document.querySelector('.sbar'); const barOver = bar.scrollWidth - bar.clientWidth;
    return { scroll: document.documentElement.scrollHeight - innerHeight, sideGap: Math.round(Math.max(im.left - st.left, st.right - im.right)), vGap: Math.round(Math.max(im.top - st.top, st.bottom - im.bottom)), img: `${Math.round(im.width)}×${Math.round(im.height)}`, out, barOver };
  });
  await p.screenshot({ path: f + '.png' }); await p.close();
  rep.push(`lft-${id} @${W}×${H}: image ${m.img} · marge côtés ${m.sideGap} px · marge haut/bas ${m.vGap} px · ${m.scroll > 0 ? 'SCROLL ' + m.scroll : 'sans scroll'}${m.out ? ' · POP-UP HORS FENÊTRE' : ''}${m.barOver > 1 ? ' · BARRE DÉBORDE ' + m.barOver : ''}`);
}
await b.close(); console.log(rep.join('\n'));
