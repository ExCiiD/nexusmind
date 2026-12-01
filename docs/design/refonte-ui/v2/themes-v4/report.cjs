// node report.cjs → themes-v4.json + themes-v4.txt (APCA of every readable pair, adjustments, distinctness)
const fs = require('fs'), vm = require('vm');
vm.runInThisContext(fs.readFileSync(__dirname + '/kit.js', 'utf8'));
const K = globalThis.ThemeKit;
const lines = ['# Thèmes Ascend v4 (02/12/2026) · APCA 0.0.98G-4g, |Lc| · seuils : titre 90, texte 75, secondaire 60, accent 60, bouton 75, données 60, bordure 7', ''];
let fails = 0;
for (const p of K.PALETTES) {
  const rows = K.check(p.tokens); const f = rows.filter((r) => !r.ok);
  fails += f.length;
  lines.push(`== ${p.name} (${p.id}) · ${p.light ? 'clair' : 'sombre'} · ${p.origin} · licence ${p.licence}${p.url ? ' · ' + p.url : ''}`);
  lines.push('tokens : ' + Object.entries(p.tokens).map(([k, v]) => `${k} ${v}`).join(' · '));
  for (const a of p.adjusted) lines.push('ajusté : ' + a);
  lines.push(rows.map((r) => `${r.ok ? 'ok ' : 'NON'} ${r.name} Lc ${r.lc} (≥ ${r.min})`).join('\n'));
  lines.push('');
}
// distinctness: OKLab distance between palettes on (ground, sidebar, accent), smallest pair reported
const sig = (p) => [p.tokens.ground, p.tokens.sidebar, p.tokens.accent];
let minPair = null;
for (let i = 0; i < K.PALETTES.length; i++) for (let j = i + 1; j < K.PALETTES.length; j++) {
  const a = K.PALETTES[i], b = K.PALETTES[j]; const d = sig(a).reduce((s, c, k) => s + K.dE(c, sig(b)[k]), 0) / 3;
  if (!minPair || d < minPair.d) minPair = { d, a: a.name, b: b.name };
}
lines.push(`Paire la plus proche : ${minPair.a} / ${minPair.b}, distance OKLab moyenne ${minPair.d.toFixed(3)} (fond, barre, accent).`);
lines.push(fails ? `ÉCHECS : ${fails}` : 'Palettes de base : aucun échec.');
fs.writeFileSync(__dirname + '/themes-v4.txt', lines.join('\n') + '\n');
fs.writeFileSync(__dirname + '/themes-v4.json', JSON.stringify(K.PALETTES.map(({ id, name, origin, licence, url, light, tokens, adjusted }) => ({ id, name, origin, licence, url, light, tokens, adjusted })), null, 1));
console.log(lines.filter((l) => l.startsWith('==') || l.startsWith('ajusté') || l.startsWith('NON') || l.startsWith('Paire') || l.startsWith('ÉCHECS') || l.startsWith('Palettes')).join('\n'));
