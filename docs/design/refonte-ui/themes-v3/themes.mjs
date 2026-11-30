import { oklchToHex, hexToOklch } from './color.mjs';
import { derive, check } from './derive.mjs';
import { writeFileSync } from 'node:fs';
const k = (L, C, H) => oklchToHex(L, C, H);
// id, nom, famille, fond, primaire, secondaire (OKLCH)
export const PRESETS = [
  ['or', 'Or', 'sombre profond · défaut', '#110C07', '#F3DE8C', k(0.82, 0.03, 85)],
  ['noir', 'Noir', 'sombre profond · neutre', '#000000', '#F2F2F2', '#9A9A9A'],
  ['graphite', 'Graphite', 'sombre doux · neutre', k(0.27, 0.004, 260), k(0.80, 0.09, 300), k(0.75, 0.02, 260)],
  ['abysse', 'Abysse', 'sombre profond · bleu marine', k(0.14, 0.045, 262), k(0.86, 0.09, 205), k(0.72, 0.08, 265)],
  ['marine', 'Marine', 'sombre doux · bleu marine', k(0.25, 0.05, 258), k(0.88, 0.08, 98), k(0.74, 0.06, 230)],
  ['acier', 'Acier', 'sombre doux · bleu acier', k(0.30, 0.02, 235), k(0.92, 0.06, 195), k(0.76, 0.03, 235)],
  ['givre', 'Givre', 'clair · bleu glace', k(0.965, 0.012, 230), k(0.42, 0.12, 258), k(0.55, 0.09, 210)],
  ['cuir', 'Cuir', 'sombre doux · marron', k(0.26, 0.035, 52), k(0.90, 0.045, 92), k(0.74, 0.05, 235)],
  ['cafe', 'Café', 'sombre profond · marron', k(0.15, 0.025, 55), k(0.93, 0.025, 85), k(0.74, 0.04, 185)],
  ['bronze', 'Bronze', 'sombre doux · marron', k(0.24, 0.03, 70), k(0.88, 0.065, 88), k(0.76, 0.06, 190)],
  ['cramoisi', 'Cramoisi', 'sombre profond · rouge', k(0.16, 0.06, 20), k(0.90, 0.07, 95), k(0.78, 0.08, 340)],
  ['bordeaux', 'Bordeaux', 'sombre doux · rouge vin', k(0.25, 0.055, 5), k(0.92, 0.045, 85), k(0.76, 0.06, 330)],
  ['foret', 'Forêt', 'sombre profond · vert', k(0.16, 0.02, 165), k(0.89, 0.06, 85), k(0.75, 0.05, 175)],
  ['craie', 'Craie', 'clair · crème', k(0.955, 0.012, 80), k(0.40, 0.10, 265), k(0.50, 0.045, 80)],
];
// Custom examples: what a user could type in the custom theme.
export const CUSTOM = [
  ['perso-blanc', 'Perso · blanc pur', '#FFFFFF', '#1F6FEB', '#6E40C9'],
  ['perso-rouge', 'Perso · rouge vif', '#B3122E', '#FFE08A', '#FFFFFF'],
  ['perso-gris', 'Perso · gris moyen', '#7F7F7F', '#E85D2A', '#3A7BD5'],
];
const out = {}; const lines = ['# Thèmes Ascend v3 (30/11/2026)', '# Tous dérivés par derive() à partir de (fond, primaire, secondaire). APCA 0.0.98G-4g, |Lc|.', ''];
let totalFails = 0;
for (const [id, name, fam, bg, p, s] of [...PRESETS.map(x => x), ...CUSTOM.map(([id, name, bg, p, s]) => [id, name, 'personnalisé', bg, p, s])]) {
  const r = derive({ bg, primary: p, secondary: s }); const c = check(r.tokens);
  out[id] = { name, family: fam, input: { bg, primary: p, secondary: s }, polarity: r.polarity, tokens: r.tokens, warnings: r.warnings, adjusted: r.adjusted };
  if (!id.startsWith('perso')) totalFails += c.fails;
  lines.push(`== ${name} (${id}) · ${fam} · ${r.polarity}`, `entrée : fond ${bg} · primaire ${p} · secondaire ${s}`);
  lines.push('tokens : ' + Object.entries(r.tokens).map(([t, v]) => `${t} ${v}`).join(' · '));
  for (const a of r.adjusted) lines.push('ajusté : ' + a);
  for (const w of r.warnings) lines.push('ALERTE : ' + w);
  lines.push(...c.rows, c.fails ? `${c.fails} échec(s)` : 'aucun échec', '');
}
lines.push(totalFails ? `ÉCHECS SUR LES THÈMES PRÉDÉFINIS : ${totalFails}` : 'Thèmes prédéfinis : aucun échec.');
writeFileSync(process.argv[2] || 'themes-v3.txt', lines.join('\n') + '\n');
writeFileSync(process.argv[3] || 'themes-v3.json', JSON.stringify(out, null, 2));
console.log(lines.slice(-1)[0]);
for (const [id, v] of Object.entries(out)) if (v.warnings.length || v.adjusted.length) console.log(id, '|', v.warnings.join(' / '), '|', v.adjusted.join(' / '));
