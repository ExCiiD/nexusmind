/**
 * Export des stats: the social card (maquette validated 12/12, notes/export-stats/maquette/carte-c*.png) as one SVG
 * string, pure. Every text is escaped; the fonts, the Ascend mark, the role icons and the champion squares come in
 * `assets` as data: URLs, so the SVG loads nothing and the canvas that draws it is never tainted (exportIo.rasterize).
 * Two formats: 1080×1080 (Instagram, Facebook) and 1200×675 (X, Discord). Obsidian ground, one gold accent, sober bars,
 * no decorative curve; a thin frame and nothing drawn outside it; « asc3nd.app » at the bottom right.
 */
import { esc } from '../matchupExportCore'
import type { BarSeries, CardSpec, Kpi } from './types'

export type CardFormat = 'square' | 'landscape'
export const CARD_SIZE: Record<CardFormat, { w: number; h: number }> = { square: { w: 1080, h: 1080 }, landscape: { w: 1200, h: 675 } }

export interface CardAssets {
  /** @font-face sources (data: URLs of the woff2 files); absent = the system's sans-serif. */
  fontSans?: string
  fontCond?: string
  /** The gold Ascend mark. */
  mark?: string
  /** Role icon per role key (top, jungle, mid, bot, support). */
  roles?: Record<string, string>
  /** Champion square per DDragon key. */
  champions?: Record<string, string>
}

const C = { ground: '#07080C', surface: '#0E1118', raised: '#161C28', rule: '#373F50', ruleStrong: '#4B556A', accent: '#E5A93C', text: '#C7CFE1', hi: '#F4F6FA', low: '#A7B2CD', win: '#2ED573' }
const COND = "'Ascend Cond', 'Sofia Sans Condensed', 'Arial Narrow', sans-serif"
const SANS = "'Ascend Sans', 'Sofia Sans', 'Segoe UI', Arial, sans-serif"

/** Rough width of a text (the SVG is drawn without a layout engine): good enough to place a block after it. */
export const textWidth = (s: string, size: number, cond = false): number => [...s].reduce((w, ch) => w + (/[0-9]/.test(ch) ? 0.56 : /[%]/.test(ch) ? 0.86 : /[ .,:·]/.test(ch) ? 0.3 : /[A-Z]/.test(ch) ? 0.64 : 0.54), 0) * size * (cond ? 0.82 : 1)

/** Cuts a text to a width with « … ». */
export function fit(s: string, size: number, maxW: number, cond = false): string {
  if (textWidth(s, size, cond) <= maxW) return s
  const chars = [...s]
  while (chars.length > 1 && textWidth(chars.join('') + '…', size, cond) > maxW) chars.pop()
  return chars.join('') + '…'
}

const roleKey = (r?: string): string | null => {
  const k = (r ?? '').toLowerCase()
  if (/top/.test(k)) return 'top'
  if (/jun|jgl/.test(k)) return 'jungle'
  if (/mid/.test(k)) return 'mid'
  if (/bot|adc|bottom/.test(k)) return 'bot'
  if (/sup|utility/.test(k)) return 'support'
  return null
}

type El = string
const t = (x: number, y: number, s: string, o: { size: number; fill?: string; weight?: number; cond?: boolean; anchor?: 'start' | 'middle' | 'end'; spacing?: number; upper?: boolean }): El =>
  `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-family="${o.cond ? COND : SANS}" font-size="${+o.size.toFixed(2)}" font-weight="${o.weight ?? 500}" fill="${o.fill ?? C.text}"${o.anchor ? ` text-anchor="${o.anchor}"` : ''}${o.spacing ? ` letter-spacing="${o.spacing}"` : ''}>${esc(o.upper ? s.toLocaleUpperCase() : s)}</text>`
const rect = (x: number, y: number, w: number, h: number, o: { fill?: string; stroke?: string; r?: number; sw?: number; opacity?: number }): El =>
  `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${Math.max(0, w).toFixed(1)}" height="${Math.max(0, h).toFixed(1)}" rx="${o.r ?? 0}" fill="${o.fill ?? 'none'}"${o.stroke ? ` stroke="${o.stroke}" stroke-width="${o.sw ?? 1.5}"` : ''}${o.opacity != null ? ` fill-opacity="${o.opacity}"` : ''}/>`
const line = (x1: number, y1: number, x2: number, y2: number, stroke = C.rule, sw = 1.5): El => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="${sw}"/>`
/** Cyber SE-2: only embedded pictures and fonts, so an exported SVG never contacts any host. */
const DATA_IMAGE = /^data:image\//
const DATA_FONT = /^data:(font|application\/(font|x-font)[a-z0-9.+-]*)\//i
export const safeImage = (href: string | undefined): string | undefined => (href && DATA_IMAGE.test(href) ? href : undefined)
export const safeFont = (src: string | undefined): string | undefined => (src && DATA_FONT.test(src) ? src : undefined)
const img = (raw: string | undefined, x: number, y: number, w: number, h: number, r = 0): El => {
  const href = safeImage(raw)
  if (!href) return ''
  if (!r) return `<image href="${esc(href)}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid meet"/>`
  const id = `c${Math.round(x)}_${Math.round(y)}`
  return `<clipPath id="${id}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}"/></clipPath><image href="${esc(href)}" x="${x}" y="${y}" width="${w}" height="${h}" clip-path="url(#${id})" preserveAspectRatio="xMidYMid slice"/>`
}
const chip = (x: number, y: number, s: string, size: number, up: boolean, anchor: 'start' | 'end' = 'start'): El => {
  const w = textWidth(s, size) + size * 1.3
  const x0 = anchor === 'end' ? x - w : x
  const col = up ? C.win : C.low
  return rect(x0, y - size * 1.1, w, size * 1.65, { fill: col, opacity: 0.1, stroke: up ? 'rgba(46,213,115,.45)' : C.rule, r: 6 }) + t(x0 + size * 0.65, y + size * 0.08, s, { size, fill: col, weight: 700 })
}
const arrow = (up: boolean) => (up ? '▲ ' : '▼ ')

/** The KPI strip: n equal cells in a framed box. */
function kpiBox(kpis: Kpi[], x: number, y: number, w: number, h: number, s: number): El[] {
  const out: El[] = [rect(x, y, w, h, { stroke: C.rule, r: 8 })]
  const cw = w / kpis.length
  kpis.forEach((k, i) => {
    const cx = x + i * cw
    if (i) out.push(line(cx, y, cx, y + h))
    const pad = 22 * s
    out.push(t(cx + pad, y + 34 * s, fit(k.label, 17 * s, cw - pad * 2, true), { size: 17 * s, cond: true, weight: 700, fill: C.low, spacing: 1.6 * s, upper: true }))
    out.push(t(cx + pad, y + 92 * s, fit(k.value, 56 * s, cw - pad * 2, true), { size: 56 * s, cond: true, weight: 800, fill: C.hi }))
    if (k.delta) out.push(t(cx + pad, y + 128 * s, arrow(k.delta.up) + k.delta.text, { size: 19 * s, weight: 700, fill: k.delta.up ? C.win : C.low }))
    else if (k.sub) out.push(t(cx + pad, y + 128 * s, fit(k.sub, 16 * s, cw - pad * 2), { size: 16 * s, fill: C.low }))
  })
  return out
}

/** Bars from the axis `min` (0 by default), value above, label under; the last one in gold. */
function bars(b: BarSeries, x: number, y: number, w: number, h: number, s: number): El[] {
  const vals = b.points.map((p) => p.value).filter((v): v is number => v != null)
  const min = b.min ?? 0
  const max = b.max ?? Math.max(min + 1, ...vals) * 1.05
  const n = Math.max(1, b.points.length)
  const gap = Math.min(26 * s, (w / n) * 0.18)
  const bw = (w - gap * (n - 1)) / n
  const labelH = 34 * s
  const top = y + 46 * s
  const base = y + h - labelH
  const out: El[] = [line(x, base, x + w, base, C.ruleStrong)]
  b.points.forEach((p, i) => {
    const bx = x + i * (bw + gap)
    const last = i === n - 1 && b.highlightLast !== false
    if (p.value != null) {
      const bh = Math.max(2, ((p.value - min) / (max - min)) * (base - top))
      out.push(rect(bx, base - bh, bw, bh, { fill: last ? C.accent : C.ruleStrong, r: 4 * s }))
      out.push(t(bx + bw / 2, base - bh - 12 * s, p.text ?? String(p.value), { size: Math.min(32 * s, bw * 0.4), cond: true, weight: 800, fill: C.hi, anchor: 'middle' }))
    } else {
      out.push(t(bx + bw / 2, base - 12 * s, '—', { size: 24 * s, fill: C.low, anchor: 'middle' }))
    }
    const lab = p.note ? `${p.label} ${p.note}` : p.label
    out.push(t(bx + bw / 2, base + 26 * s, fit(lab, 18 * s, bw + gap, false), { size: 18 * s, fill: C.low, anchor: 'middle' }))
  })
  return out
}

function header(card: CardSpec, a: CardAssets, x: number, y: number, right: number, s: number): El[] {
  return [
    img(a.mark, x, y - 30 * s, 26 * s, 38 * s),
    t(x + 38 * s, y, 'ASCEND', { size: 22 * s, cond: true, weight: 800, fill: C.hi, spacing: 3 * s }),
    t(right, y, fit(card.kicker, 20 * s, (right - x) * 0.62, true), { size: 20 * s, cond: true, weight: 700, fill: C.low, spacing: 2.4 * s, anchor: 'end', upper: true }),
  ]
}

function titleRow(card: CardSpec, a: CardAssets, x: number, y: number, maxW: number, size: number, s: number): El[] {
  const out: El[] = []
  let cx = x
  const rk = roleKey(card.role)
  if (card.tag) {
    const box = size * 0.95
    out.push(rect(cx, y - box * 0.82, box, box, { stroke: C.accent, r: 8 * s }), t(cx + box / 2, y - box * 0.82 + box * 0.66, card.tag.slice(0, 3), { size: box * 0.42, cond: true, weight: 800, fill: C.accent, anchor: 'middle' }))
    cx += box + 18 * s
  } else if (rk && a.roles?.[rk]) {
    out.push(img(a.roles[rk], cx, y - size * 0.72, size * 0.7, size * 0.7))
    cx += size * 0.7 + 18 * s
  }
  const title = fit(card.title, size, maxW - (cx - x) - (card.titleSub ? 120 * s : 0), true)
  out.push(t(cx, y, title, { size, cond: true, weight: 800, fill: C.hi }))
  if (card.titleSub) {
    const tw = textWidth(title, size, true)
    const subX = cx + tw + 22 * s
    if (subX + 80 * s < x + maxW) out.push(t(subX, y - 4 * s, fit(card.titleSub, 22 * s, x + maxW - subX), { size: 22 * s, fill: C.low }))
  }
  return out
}

function hero(card: CardSpec, x: number, y: number, size: number, maxSideW: number, s: number): El[] {
  if (!card.hero) return []
  const h = card.hero
  const out: El[] = [t(x, y, h.value, { size, cond: true, weight: 800, fill: C.accent, spacing: -0.02 * size })]
  const sx = x + textWidth(h.value, size, true) + 36 * s
  out.push(t(sx, y - size * 0.47, h.label, { size: 22 * s, cond: true, weight: 700, fill: C.low, spacing: 2.2 * s, upper: true }))
  if (h.sub) out.push(t(sx, y - size * 0.47 + 38 * s, fit(h.sub, 26 * s, maxSideW), { size: 26 * s, fill: C.text }))
  if (h.delta) out.push(chip(sx, y - size * 0.47 + 92 * s, arrow(h.delta.up) + h.delta.text, 21 * s, h.delta.up))
  return out
}

function table(card: CardSpec, a: CardAssets, x: number, y: number, w: number, rowH: number, s: number): El[] {
  if (!card.table) return []
  const tb = card.table
  const nameW = w * 0.42
  const cw = (w - nameW) / Math.max(1, tb.columns.length - 1)
  const out: El[] = []
  tb.columns.forEach((c, i) => out.push(t(i === 0 ? x : x + nameW + cw * i, y, fit(c, 15 * s, i === 0 ? nameW : cw - 8, true), { size: 15 * s, cond: true, weight: 700, fill: C.low, spacing: 1.5 * s, anchor: i === 0 ? 'start' : 'end', upper: true })))
  tb.rows.forEach((r, ri) => {
    const ry = y + 14 * s + ri * rowH
    out.push(line(x, ry, x + w, ry))
    const mid = ry + rowH / 2 + 9 * s
    let nx = x
    const rk = roleKey(r.role)
    if (rk && a.roles?.[rk]) { out.push(img(a.roles[rk], nx, mid - 22 * s, 28 * s, 28 * s)); nx += 40 * s }
    const nm = fit(r.name, 26 * s, nameW - (nx - x) - (r.sub ? 70 * s : 0))
    out.push(t(nx, mid, nm, { size: 26 * s, weight: 700, fill: C.hi }))
    if (r.sub) out.push(t(nx + textWidth(nm, 26 * s) + 12 * s, mid - 2 * s, fit(r.sub, 16 * s, 90 * s), { size: 16 * s, fill: C.low }))
    r.cells.forEach((cell, ci) => out.push(t(x + nameW + cw * (ci + 1), mid, cell, { size: 26 * s, weight: 600, fill: r.best?.includes(ci) ? C.accent : C.hi, anchor: 'end' })))
  })
  return out
}

/** Champion squares in a row (square card) or one under the other (landscape: the line under the name keeps its room). */
function champions(card: CardSpec, a: CardAssets, x: number, y: number, w: number, s: number, vertical = false, rowH = 70): El[] {
  const list = (card.champions ?? []).slice(0, 3)
  if (!list.length) return []
  if (vertical) {
    const h = rowH
    return list.flatMap((c, i) => {
      const cy = y + i * (h + 10)
      return [
        rect(x, cy, w, h, { fill: C.raised, stroke: C.rule, r: 8 }),
        a.champions?.[c.key] ? img(a.champions[c.key], x + 12, cy + (h - 48) / 2, 48, 48, 6) : rect(x + 12, cy + (h - 48) / 2, 48, 48, { fill: C.surface, r: 6 }),
        t(x + 76, cy + h / 2 + 8, fit(c.name, 22, w * 0.45), { size: 22, weight: 700, fill: C.hi }),
        t(x + w - 16, cy + h / 2 + 7, fit(c.line, 18, w * 0.45), { size: 18, fill: C.low, anchor: 'end' }),
      ]
    })
  }
  const gap = 18 * s
  const cw = (w - gap * (list.length - 1)) / list.length
  const h = 94 * s
  return list.flatMap((c, i) => {
    const cx = x + i * (cw + gap)
    return [
      rect(cx, y, cw, h, { fill: C.raised, stroke: C.rule, r: 8 * s }),
      a.champions?.[c.key] ? img(a.champions[c.key], cx + 15 * s, y + 15 * s, 64 * s, 64 * s, 6 * s) : rect(cx + 15 * s, y + 15 * s, 64 * s, 64 * s, { fill: C.surface, r: 6 * s }),
      t(cx + 95 * s, y + 42 * s, fit(c.name, 24 * s, cw - 110 * s), { size: 24 * s, weight: 700, fill: C.hi }),
      t(cx + 95 * s, y + 70 * s, fit(c.line, 19 * s, cw - 110 * s), { size: 19 * s, fill: C.low }),
    ]
  })
}

function strip(card: CardSpec, x: number, y: number, w: number, s: number, label: string): El[] {
  const list = (card.strip ?? []).slice(-15)
  if (!list.length) return []
  const gap = 10 * s
  const bw = (w - gap * (list.length - 1)) / list.length
  const h = 62 * s
  const out: El[] = [t(x, y, label, { size: 18 * s, cond: true, weight: 700, fill: C.low, spacing: 1.8 * s, upper: true })]
  list.forEach((won, i) => {
    const bx = x + i * (bw + gap)
    out.push(rect(bx, y + 16 * s, bw, h, { fill: won ? C.win : 'none', opacity: won ? 0.12 : undefined, stroke: won ? 'rgba(46,213,115,.5)' : C.rule, r: 6 * s }))
    out.push(t(bx + bw / 2, y + 16 * s + h / 2 + 8 * s, won ? 'V' : 'D', { size: 24 * s, cond: true, weight: 800, fill: won ? C.win : C.low, anchor: 'middle' }))
  })
  return out
}

/** The @font-face rules, data: sources only (SE-2). */
function fontFaces(a: Pick<CardAssets, 'fontSans' | 'fontCond'>): string {
  const sans = safeFont(a.fontSans)
  const cond = safeFont(a.fontCond)
  return [sans && `@font-face{font-family:'Ascend Sans';src:url(${sans}) format('woff2');font-weight:1 1000}`, cond && `@font-face{font-family:'Ascend Cond';src:url(${cond}) format('woff2');font-weight:1 1000}`].filter(Boolean).join('')
}

export interface CardLabels { winLoss: string; best: string; site: string }

/** The whole card. `labels.winLoss` heads the strip (« Les 12 parties, dans l'ordre »). */
export function cardSvg(card: CardSpec, format: CardFormat, a: CardAssets, labels: CardLabels): string {
  const { w, h } = CARD_SIZE[format]
  const sq = format === 'square'
  const m = sq ? 36 : 28
  const pad = sq ? 52 : 40
  const s = sq ? 1 : 0.8
  const x0 = m + pad
  const x1 = w - m - pad
  const els: El[] = [rect(0, 0, w, h, { fill: C.ground }), rect(m, m, w - 2 * m, h - 2 * m, { fill: C.surface, stroke: C.rule, r: 10 })]
  const topY = m + (sq ? 64 : 50)
  els.push(...header(card, a, x0, topY, x1, s))
  const footY = h - m - (sq ? 40 : 28)
  if (card.foot) els.push(t(x0, footY, fit(card.foot, 18 * s, (x1 - x0) * 0.7), { size: 18 * s, fill: C.low }))
  els.push(t(x1, footY, labels.site, { size: 18 * s, weight: 600, fill: C.text, anchor: 'end', spacing: 0.6 }))
  const bodyBottom = footY - (sq ? 44 : 30)

  if (card.bars && !card.table) {
    // Progression: title, « from → to » and its chip, then the bars.
    const ty = topY + (sq ? 92 : 70)
    els.push(t(x0, ty, fit(card.title, 54 * s, x1 - x0, true), { size: 54 * s, cond: true, weight: 800, fill: C.hi, upper: true }))
    let by = ty + 30 * s
    if (card.hero) {
      const hy = ty + (sq ? 150 : 120)
      const sub = card.hero.sub ?? ''
      let hx = x0
      if (sub) { els.push(t(hx, hy, sub, { size: 96 * s, cond: true, weight: 800, fill: C.low })); hx += textWidth(sub, 96 * s, true) + 26 * s; els.push(t(hx, hy - 20 * s, '→', { size: 60 * s, fill: C.low })); hx += 80 * s }
      els.push(t(hx, hy, card.hero.value, { size: 150 * s, cond: true, weight: 800, fill: C.accent }))
      hx += textWidth(card.hero.value, 150 * s, true) + 30 * s
      if (card.hero.delta) els.push(chip(hx, hy - 50 * s, arrow(card.hero.delta.up) + card.hero.delta.text, 26 * s, card.hero.delta.up))
      by = hy + 20 * s
    }
    const capH = card.bars.caption ? 40 * s : 0
    els.push(...bars(card.bars, x0, by, x1 - x0, bodyBottom - by - capH, s))
    if (card.bars.caption) els.push(t(x0, bodyBottom - 4 * s, fit(card.bars.caption, 20 * s, x1 - x0), { size: 20 * s, fill: C.low }))
  } else if (sq) {
    const ty = topY + 86
    els.push(...titleRow(card, a, x0, ty, x1 - x0, 64, 1))
    let y = ty
    if (card.hero) { els.push(...hero(card, x0, ty + 212, 210, x1 - x0 - 380, 1)); y = ty + 262 }
    if (card.kpis?.length) {
      // Without a third line (delta, sub) the box is shorter: no empty band in it.
      const kh = card.kpis.slice(0, 4).some((k) => k.delta || k.sub) ? 166 : 124
      els.push(...kpiBox(card.kpis.slice(0, 4), x0, y, x1 - x0, kh, 1)); y += kh + 34
    }
    if (card.table) {
      // No big figure: the table starts under the title, not on it.
      if (!card.hero && !card.kpis?.length) y = ty + 70
      const rows = card.table.rows.length || 1
      const rowH = Math.min(84, (bodyBottom - y - 34) / rows)
      els.push(...table(card, a, x0, y + 20, x1 - x0, rowH, 1))
      // A short table leaves room: the card's bars fill it (Comparer: the players side by side).
      const after = y + 34 + rows * rowH + 40
      if (card.bars && bodyBottom - after > 220) {
        els.push(t(x0, after + 10, fit(card.bars.title, 20, x1 - x0, true), { size: 20, cond: true, weight: 700, fill: C.low, spacing: 2, upper: true }))
        els.push(...bars({ ...card.bars, highlightLast: false }, x0, after + 20, x1 - x0, bodyBottom - after - 20, 1))
      }
    } else {
      if (card.champions?.length) { els.push(...champions(card, a, x0, y, x1 - x0, 1)); y += 130 }
      // The strip in the middle of the room left, so no gap piles up on one side.
      if (card.strip?.length) els.push(...strip(card, x0, y + 16 + Math.max(0, (bodyBottom - 82 - (y + 16)) / 2), x1 - x0, 1, labels.winLoss))
    }
  } else {
    // Landscape: the subject and its big figure on the left, the detail on the right.
    const lw = 400
    const ty = topY + 76
    els.push(...titleRow(card, a, x0, ty, lw, 44, s))
    if (!card.hero && card.table && card.bars) {
      // Landscape without a big figure: the bars on the left, under the title.
      els.push(t(x0, ty + 46, fit(card.bars.title, 16, lw, true), { size: 16, cond: true, weight: 700, fill: C.low, spacing: 1.6, upper: true }))
      els.push(...bars({ ...card.bars, highlightLast: false }, x0, ty + 40, lw, bodyBottom - ty - 40, 0.8))
    }
    if (card.hero) {
      els.push(t(x0, ty + 150, card.hero.value, { size: 150, cond: true, weight: 800, fill: C.accent }))
      if (card.hero.sub) els.push(t(x0, ty + 196, fit(card.hero.sub, 21, lw), { size: 21, fill: C.text }))
      if (card.hero.delta) els.push(chip(x0, ty + 246, arrow(card.hero.delta.up) + card.hero.delta.text, 19, card.hero.delta.up))
    }
    const rx = x0 + lw + 40
    const rw = x1 - rx
    if (card.table) {
      // The KPIs under the figure, the table on the right (maquette carte-c2).
      if (card.kpis?.length) {
        // Two rows of two under the figure (up to 4), from the bottom up.
        const k4 = card.kpis.slice(0, 4)
        const rowsK = Math.ceil(k4.length / 2)
        const kh = 72
        const top = bodyBottom - rowsK * kh + 8
        els.push(line(x0, top - 22, x0 + lw, top - 22))
        const kw = lw / 2
        k4.forEach((k, i) => {
          const kx = x0 + (i % 2) * kw
          const ky = top + Math.floor(i / 2) * kh
          els.push(t(kx, ky, fit(k.label, 14, kw - 10, true), { size: 14, cond: true, weight: 700, fill: C.low, spacing: 1.4, upper: true }))
          els.push(t(kx, ky + 38, fit(k.value, 38, kw - 10, true), { size: 38, cond: true, weight: 800, fill: C.hi }))
        })
      }
      const rows = card.table.rows.length || 1
      // Few rows (Comparer with 2 players): taller rows, so the column has no empty half.
      els.push(...table(card, a, rx, ty - 24, rw, Math.min(rows <= 3 ? 150 : 84, (bodyBottom - ty + 10) / rows), 1))
    } else {
      let y = ty - 30
      if (card.kpis?.length) {
        const k4 = card.kpis.slice(0, 4)
        const cols = k4.length === 3 ? 3 : 2
        const cw = rw / cols
        const ch = 118
        els.push(rect(rx, y, rw, ch * Math.ceil(k4.length / cols), { stroke: C.rule, r: 8 }))
        k4.forEach((k, i) => {
          const kx = rx + (i % cols) * cw
          const ky = y + Math.floor(i / cols) * ch
          if (i % cols) els.push(line(kx, ky, kx, ky + ch))
          if (i >= cols && i % cols === 0) els.push(line(rx, ky, rx + rw, ky))
          els.push(t(kx + 20, ky + 32, fit(k.label, 15, cw - 40, true), { size: 15, cond: true, weight: 700, fill: C.low, spacing: 1.4, upper: true }))
          // The delta under the value when the cell is narrow (3 columns), beside it otherwise: the value is never cut.
          const dText = k.delta ? arrow(k.delta.up) + k.delta.text : ''
          const beside = !!k.delta && cols === 2
          els.push(t(kx + 20, ky + (beside || !k.delta ? 82 : 74), fit(k.value, 46, cw - 40 - (beside ? textWidth(dText, 18) + 16 : 0), true), { size: 46, cond: true, weight: 800, fill: C.hi }))
          if (k.delta) els.push(beside ? t(kx + cw - 20, ky + 82, dText, { size: 18, weight: 700, fill: k.delta.up ? C.win : C.low, anchor: 'end' }) : t(kx + 20, ky + 102, dText, { size: 16, weight: 700, fill: k.delta.up ? C.win : C.low }))
        })
        y += ch * Math.ceil(k4.length / cols) + 24
      }
      if (card.champions?.length) {
        // Rows as tall as the room left allows (70 to 96 px), the strip keeps its place under them.
        const n = Math.min(3, card.champions.length)
        const room = bodyBottom - y - (card.strip?.length ? 96 : 0)
        const rowH = Math.max(70, Math.min(96, room / n - 10))
        els.push(...champions(card, a, rx, y, rw, 0.82, true, rowH)); y += n * (rowH + 10)
      }
      if (card.strip?.length && y + 90 < bodyBottom + 10) els.push(...strip(card, rx, Math.max(y + 14, bodyBottom - 64), rw, 0.8, labels.winLoss))
    }
  }

  const fonts = fontFaces(a)
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${fonts ? `<style>${fonts}</style>` : ''}${els.join('')}</svg>`
}

/**
 * One chart alone, for the analysts' own visuals (DECISIONS 12/12): transparent background, the same bars, the title
 * above. `theme: 'dark'` for a dark design, 'light' for a white page.
 */
export function chartSvg(b: BarSeries, theme: 'dark' | 'light', a: Pick<CardAssets, 'fontSans' | 'fontCond'> = {}): string {
  const w = 1200
  const h = 675
  const body = bars(b, 40, 90, w - 80, h - 150, 1)
  const title = t(40, 60, b.title, { size: 34, cond: true, weight: 800, fill: C.hi, upper: true })
  const cap = b.caption ? t(40, h - 20, b.caption, { size: 18, fill: C.low }) : ''
  let svg = body.join('') + title + cap
  if (theme === 'light') svg = svg.replaceAll(C.hi, '#1D2230').replaceAll(C.low, '#5A6275').replaceAll(C.ruleStrong, '#B9C0CF').replaceAll(C.accent, '#B97E12')
  const fonts = fontFaces(a)
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${fonts ? `<style>${fonts}</style>` : ''}${svg}</svg>`
}
