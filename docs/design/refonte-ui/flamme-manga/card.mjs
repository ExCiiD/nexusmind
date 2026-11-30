import { flameSvg, palette, VIEW } from './flame.mjs';
export const PAL = {
  grey: { deep: '#3f4652', mid: '#8b93a1', light: '#d6dbe3', glow: 'rgba(170,178,192,0.55)', core: '#eef1f5' },
  white: { deep: '#9fb0c8', mid: '#e6ecf5', light: '#ffffff', glow: 'rgba(240,246,255,0.75)', core: '#ffffff' },
  blue: { deep: '#1e40af', mid: '#3b82f6', light: '#bfdbfe', glow: 'rgba(59,130,246,0.75)', core: '#e0f2fe' },
  red: { deep: '#7f1d1d', mid: '#ef4444', light: '#fecaca', glow: 'rgba(239,68,68,0.75)', core: '#fff1e6' },
  purple: { deep: '#581c87', mid: '#a855f7', light: '#f0abfc', glow: 'rgba(192,38,211,0.8)', core: '#fdf4ff' },
};
export const TIER_FR = { grey: 'gris', white: 'blanc', blue: 'bleu', red: 'rouge', purple: 'violet' };
// A Lobby card mock in the frame box, with the flame over it. `crop` = optional viewBox override.
export function cardSvg(style, stage, frame, tier = 'red', o = {}) {
  const p = PAL[tier], pal = palette(p, tier);
  const T = o.theme || { surface: '#1d1710', rule: '#3a2f22', textHi: '#f4ecdc', textLow: '#a89a85', ground: '#110c07' };
  const glow = stage === 6 ? `<rect x="5.4" y="9.4" width="89.2" height="156.2" rx="4" fill="url(#g6)" opacity="${0.35 + 0.25 * Math.sin(Math.PI * 2 * frame / 10) ** 2}"/>` : '';
  const vb = o.crop || `${VIEW.x} ${VIEW.y} ${VIEW.w} ${VIEW.h}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" style="overflow:hidden;display:block;width:100%;height:100%">
<defs><linearGradient id="g6" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="${p.glow}"/><stop offset=".45" stop-color="${p.glow}" stop-opacity="0"/></linearGradient>
<linearGradient id="art" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a3046"/><stop offset="1" stop-color="${T.surface}"/></linearGradient></defs>
<rect x="5.4" y="9.4" width="89.2" height="156.2" rx="4" fill="${T.surface}" stroke="${T.rule}" stroke-width=".6"/>
<rect x="8" y="12" width="84" height="82" rx="2.5" fill="url(#art)"/>
<circle cx="50" cy="48" r="17" fill="#4a3d58"/><path d="M27 94C29 74 40 68 50 68S71 74 73 94Z" fill="#4a3d58"/>
<text x="50" y="108" text-anchor="middle" font-family="Bahnschrift, Segoe UI" font-weight="700" font-size="9" fill="${T.textHi}">Kaelis</text>
<text x="50" y="117" text-anchor="middle" font-family="Segoe UI" font-size="5" fill="${T.textLow}">Mid · Émeraude II</text>
<g font-family="Segoe UI" font-size="4.2" fill="${T.textLow}"><text x="14" y="134">KDA</text><text x="14" y="141" font-size="6" fill="${T.textHi}" font-weight="700">3,4</text><text x="42" y="134">Winrate</text><text x="42" y="141" font-size="6" fill="${T.textHi}" font-weight="700">58 %</text><text x="72" y="134">Série</text><text x="72" y="141" font-size="6" fill="${T.textHi}" font-weight="700">6 sem.</text></g>
<rect x="30" y="150" width="40" height="8" rx="4" fill="none" stroke="${T.rule}" stroke-width=".6"/><text x="50" y="155.6" text-anchor="middle" font-family="Segoe UI" font-size="4" fill="${T.textHi}">MVP de la semaine</text>
<path d="M50 6.4L53 9.4L50 12.4L47 9.4Z" fill="${pal.outer}" stroke="${T.rule}" stroke-width=".5"/>
${glow}
<g style="filter:drop-shadow(0 0 1.2px ${p.glow})">${flameSvg(style, stage, frame, pal, { inner: true })}</g>
</svg>`;
}
