/**
 * 03/12/2026 · session sheets of outside games (.rofl of pros or amateur tournaments, not ours), DECISIONS 03/12 and
 * docs/prod/RAPPORT_ROFL_EXTERIEURS_03-12.md. Pure, no IO (externalRofl.ts does the files, the database, the exports).
 * A replay has the end-of-game scoreboard only: the sheet comes from the engine's own builders (buildSessionCollective,
 * buildPlayerSessionStats) fed without a timeline, so the timeline blocks stay empty by construction.
 */
import { buildMatchFromRofl, type RoflMetadata, type RoflPlayer } from './roflCore'
import { buildSessionCollective, type SessionCollective } from '../../src/lib/teamCollectiveStatsCore'
import { buildPlayerSessionStats, type PlayerGameInput, type PlayerSessionStats } from '../../src/lib/playerSessionStatsCore'
import type { RiotIdMember } from '../../src/lib/teamSessionStatsCore'

/** One stored game of a series, as externalRofl.ts reads it back. */
export interface ExternalGameData {
  id: string
  position: number
  matchId: string | null
  gameVersion: string
  gameLengthMs: number
  fileDate: number | null
  players: RoflPlayer[]
  ourTeamId: 100 | 200 | null
}

/** The current season's patch major: 16 in 2026 (the game version's first number is the year minus 2010). */
export function seasonMajor(now: number = Date.now()): number {
  return new Date(now).getFullYear() - 2010
}

/** Only replays of the current season are imported (project rule: no older season data). */
export function isCurrentSeason(gameVersion: string, now: number = Date.now()): boolean {
  const major = Number(/^(\d{1,3})\./.exec(gameVersion)?.[1])
  return Number.isInteger(major) && major === seasonMajor(now)
}

/** « name#tag », case and spaces folded: how a player of the followed team is recognised from one game to the next. */
export const riotKey = (name: string | null | undefined, tag: string | null | undefined): string | null => {
  const n = (name ?? '').replace(/\s+/g, '').toLowerCase()
  const t = (tag ?? '').replace(/\s+/g, '').toLowerCase()
  return n ? `${n}#${t}` : null
}

/** The default order G1, G2…: the files' dates, then the match ids (same platform: game order), then the names. */
export function defaultOrder<T extends { fileDate: number | null; matchId: string | null; name: string }>(files: readonly T[]): T[] {
  const num = (id: string | null) => Number(id?.split('_')[1] ?? NaN)
  return [...files].sort((a, b) => {
    // A dated file comes before an undated one; two dated files by date.
    if (a.fileDate != null && b.fileDate != null && a.fileDate !== b.fileDate) return a.fileDate - b.fileDate
    if ((a.fileDate == null) !== (b.fileDate == null)) return a.fileDate == null ? 1 : -1
    const m = num(a.matchId) - num(b.matchId)
    if (Number.isFinite(m) && m !== 0) return m
    return a.name.localeCompare(b.name)
  })
}

/** The players of one side, as the followed team (chosen in G1). */
export function followedOf(players: readonly RoflPlayer[], side: 100 | 200): string[] {
  return players.filter((p) => p.teamId === side).map((p) => riotKey(p.riotIdGameName, p.riotIdTagline)).filter((k): k is string => !!k)
}

/** The followed team's side in a game: the side holding at least 3 of its players, else null (the user picks). */
export function sideOf(players: readonly RoflPlayer[], followed: readonly string[]): 100 | 200 | null {
  const set = new Set(followed)
  for (const side of [100, 200] as const) {
    if (players.filter((p) => p.teamId === side && set.has(riotKey(p.riotIdGameName, p.riotIdTagline) ?? '')).length >= 3) return side
  }
  return null
}

/** The engine's inputs: one match-v5 body per game (positions deduced, objectives summed), no timeline. */
export function sheetInputs(games: readonly ExternalGameData[], followed: readonly string[]): { inputs: PlayerGameInput[]; members: RiotIdMember[] } {
  const ordered = [...games].sort((a, b) => a.position - b.position)
  const inputs: PlayerGameInput[] = ordered.map((g, i) => {
    const meta: RoflMetadata = { gameLengthMs: g.gameLengthMs, players: g.players }
    const matchId = g.matchId ?? `EXT_${i + 1}`
    const matchJson = buildMatchFromRofl({ matchId, gameVersion: g.gameVersion, meta, gameEndAt: new Date(g.fileDate ?? 0), queueType: 'custom' })
    return { id: g.id, matchId, matchJson, ourTeamId: g.ourTeamId, timelineSummary: null }
  })
  // The followed players, by Riot ID (their raw puuid stays on this PC: it only matches them across the games).
  const byKey = new Map<string, RiotIdMember>()
  for (const g of ordered) {
    for (const p of g.players) {
      const key = riotKey(p.riotIdGameName, p.riotIdTagline)
      if (!key || !followed.includes(key) || byKey.has(key)) continue
      byKey.set(key, { userId: `ext:${key}`, riotId: `${p.riotIdGameName ?? ''}#${p.riotIdTagline ?? ''}`, displayName: p.riotIdGameName, puuid: p.puuid })
    }
  }
  return { inputs, members: [...byKey.values()] }
}

export interface ExternalSheet {
  team: SessionCollective | null
  players: PlayerSessionStats[]
}

/** The series' sheet: the engine's builders, nothing recomputed here. */
export function buildExternalSheet(games: readonly ExternalGameData[], followed: readonly string[]): ExternalSheet {
  const { inputs, members } = sheetInputs(games, followed)
  if (inputs.length === 0) return { team: null, players: [] }
  return {
    team: buildSessionCollective(inputs, members),
    players: buildPlayerSessionStats(inputs, members).filter((p) => p.source === 'team' && p.gamesCounted > 0),
  }
}

// ── CSV (no dependency) ─────────────────────────────────────────────────────────────────────────────────────────

/**
 * One CSV cell: « ; » separated, quoted when needed, and a text starting with = + - @ (or a tab / return) is
 * neutralised with a leading apostrophe so a spreadsheet never runs it as a formula (a player name is untrusted).
 */
export function csvCell(v: string | number | null | undefined): string {
  if (v == null) return ''
  if (typeof v === 'number') return Number.isFinite(v) ? String(Math.round(v * 100) / 100).replace('.', ',') : ''
  let s = v
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

const line = (cells: Array<string | number | null | undefined>) => cells.map(csvCell).join(';')

/** The series as CSV (UTF-8 with BOM, « ; », decimal comma, for a French Excel): every game, then the totals. */
export function externalSheetCsv(name: string, games: readonly ExternalGameData[], sheet: ExternalSheet): string {
  const rows: string[] = [line([name])]
  rows.push('')
  rows.push(line(['Partie', 'Côté', 'Suivie', 'Victoire', 'Joueur', 'Champion', 'Poste', 'Kills', 'Morts', 'Assists', 'CS', 'Or', 'Dégâts champions', 'Vision', 'Wards posées', 'Wards détruites', 'Balises de contrôle', 'Durée (min)']))
  const ordered = [...games].sort((a, b) => a.position - b.position)
  const { inputs } = sheetInputs(ordered, [])
  ordered.forEach((g, i) => {
    const parts: any[] = (inputs[i].matchJson as any)?.info?.participants ?? []
    for (const p of parts) {
      rows.push(line([
        `G${i + 1}`, p.teamId === 100 ? 'Bleu' : 'Rouge', g.ourTeamId === p.teamId ? 'oui' : 'non', p.win ? 'oui' : 'non',
        `${p.riotIdGameName ?? ''}${p.riotIdTagline ? `#${p.riotIdTagline}` : ''}`, p.championName, p.teamPosition || '',
        p.kills ?? 0, p.deaths ?? 0, p.assists ?? 0, (p.totalMinionsKilled ?? 0) + (p.neutralMinionsKilled ?? 0), p.goldEarned ?? 0,
        p.totalDamageDealtToChampions ?? 0, p.visionScore ?? 0, p.wardsPlaced ?? 0, p.wardsKilled ?? 0, p.detectorWardsPlaced ?? 0,
        g.gameLengthMs / 60_000,
      ]))
    }
  })
  rows.push('')
  rows.push(line(['Équipe suivie : moyennes par joueur']))
  rows.push(line(['Joueur', 'Poste', 'Parties', 'KDA', 'CS/min', 'Or/min', 'Dégâts/min', 'Vision', 'Part des dégâts (%)', 'KP (%)', 'Morts/partie']))
  for (const p of sheet.players) {
    const a = p.total.base.averages
    const s = p.total.base.shares
    rows.push(line([p.displayName, p.role, p.gamesCounted, a.kda, a.csPerMin, a.goldPerMin, a.damagePerMin, a.visionScore, s.damagePct, s.kpPct, a.deaths]))
  }
  if (sheet.team) {
    const t = sheet.team
    const o = t.objectives
    rows.push('')
    rows.push(line(['Équipe suivie : objectifs (nous / eux, total)']))
    rows.push(line(['Parties', t.gamesCounted]))
    rows.push(line(['Dragons', o.dragons.ours, o.dragons.theirs]))
    rows.push(line(['Barons', o.baron.ours, o.baron.theirs]))
    rows.push(line(['Tours détruites par un champion', o.towers.ours, o.towers.theirs]))
    rows.push(line(['Côté bleu (victoires / parties)', t.bySide.blue.wins, t.bySide.blue.games]))
    rows.push(line(['Côté rouge (victoires / parties)', t.bySide.red.wins, t.bySide.red.games]))
  }
  return '﻿' + rows.join('\r\n') + '\r\n'
}

// ── HTML for the PDF (printToPDF, no dependency) ────────────────────────────────────────────────────────────────

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string))
/** A count from the sheet, always printed as a number (Cyber EX2). */
const int = (v: unknown) => { const x = Number(v); return Number.isFinite(x) ? String(Math.round(x)) : '—' }
const fmt = (v: number | null | undefined, digits = 1) => (v == null || !Number.isFinite(v) ? '—' : v.toFixed(digits).replace('.', ','))

/** Most files one drop may bring (the series holds 7 games). */
export const MAX_DROPPED_FILES = 7

/**
 * 03/12/2026 · a path dropped from the file explorer (it comes from the renderer, webUtils.getPathForFile): what is wrong
 * with it, before the main process touches the disk. A local absolute path to a « .rofl » only: no network share (an
 * SMB path would send the Windows credentials), no device or long path prefix, no NUL, no relative part. Null when fine.
 */
export function droppedPathProblem(p: unknown, platform: string = process.platform): 'invalid' | 'not-a-replay' | null {
  if (typeof p !== 'string' || p.length < 6 || p.length > 1024 || p.includes('\0')) return 'invalid'
  if (platform === 'win32') {
    if (/^[\\/]{2}/.test(p)) return 'invalid' // \\server\share, //server, \\?\, \\.\
    if (!/^[A-Za-z]:[\\/]/.test(p)) return 'invalid'
    // Cyber DP1: a « : » after the drive letter is an NTFS alternate data stream (C:\x\file:a.rofl).
    if (p.indexOf(':', 2) >= 0) return 'invalid'
  } else if (!p.startsWith('/') || p.startsWith('//')) return 'invalid'
  if (p.split(/[\\/]/).some((part) => part === '..' || part === '.')) return 'invalid'
  if (!/\.rofl$/i.test(p)) return 'not-a-replay'
  return null
}

/** What the PDF holds (v2/47-scouting-6-pdf « Contenu » and « Couleurs »). */
export interface ExternalPdfOptions {
  /** The followed team's players table. */
  followed: boolean
  /** The opponent's players table. */
  opponent: boolean
  /** Page 2: every game's scoreboard. */
  perGame: boolean
  /** The champions each player played (names: the print window loads no image). */
  champions: boolean
  /** 'theme': white page, darkened gold for print; 'mono': black and white. */
  colors: 'theme' | 'mono'
}
export const DEFAULT_PDF_OPTIONS: ExternalPdfOptions = { followed: true, opponent: true, perGame: true, champions: true, colors: 'theme' }

/** The followed team's opponent: the players of the other side of every game whose side is known. */
export function opponentOf(games: readonly ExternalGameData[]): string[] {
  const keys = new Set<string>()
  for (const g of games) {
    if (g.ourTeamId == null) continue
    for (const p of g.players) {
      if (p.teamId === g.ourTeamId) continue
      const k = riotKey(p.riotIdGameName, p.riotIdTagline)
      if (k) keys.add(k)
    }
  }
  return [...keys]
}

/** The opponent's sheet: the same engine builders, each game seen from the other side (a game without a side is left out). */
export function buildOpponentSheet(games: readonly ExternalGameData[]): ExternalSheet {
  const flipped = games.filter((g) => g.ourTeamId != null).map((g) => ({ ...g, ourTeamId: (g.ourTeamId === 100 ? 200 : 100) as 100 | 200 }))
  return buildExternalSheet(flipped, opponentOf(games))
}

const ROLE_FR: Record<string, string> = { TOP: 'Top', JUNGLE: 'Jungle', MIDDLE: 'Mid', MID: 'Mid', BOTTOM: 'ADC', ADC: 'ADC', UTILITY: 'Support', SUPPORT: 'Support' }
const roleFr = (r: string | null | undefined) => ROLE_FR[(r ?? '').toUpperCase()] ?? ''
const mmss = (ms: number) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }
const thin = (n: number) => int(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
const pct = (v: number | null | undefined) => (v == null || !Number.isFinite(v) ? '—' : `${int(v)} %`)
const nameOf = (p: RoflPlayer) => p.riotIdGameName || '?'
const sum = (players: readonly RoflPlayer[], k: string) => players.reduce((a, p) => a + (Number(p.stats?.[k]) || 0), 0)

/** One game seen from the followed team: its side, its result, and the two teams' counters. */
function gameLine(g: ExternalGameData) {
  const side = g.ourTeamId
  const ours = g.players.filter((p) => p.teamId === side)
  const theirs = g.players.filter((p) => side != null && p.teamId !== side)
  const obj = (ps: readonly RoflPlayer[]) => ({
    kills: sum(ps, 'kills'), dragons: sum(ps, 'dragonKills'), barons: sum(ps, 'baronKills'), towers: sum(ps, 'turretKills'),
    inhibitors: sum(ps, 'inhibitorKills'), gold: sum(ps, 'goldEarned'),
  })
  return { side, won: ours.some((p) => p.win), ours: obj(ours), theirs: obj(theirs), minutes: g.gameLengthMs / 60_000 }
}

/** The champions a player played over the series, most played first. */
const championsOf = (p: PlayerSessionStats) => {
  const n = new Map<string, number>()
  for (const g of p.games) n.set(g.championKey, (n.get(g.championKey) ?? 0) + 1)
  return [...n.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c)
}

function playersTable(title: string, sheet: ExternalSheet, champions: boolean, highlight: boolean): string {
  if (sheet.players.length === 0) return ''
  const rows = sheet.players.map((p) => {
    const a = p.total.base.averages
    const s = p.total.base.shares
    const minutes = p.games.reduce((m, g) => m + g.durationSec, 0) / 60
    const vision = minutes > 0 ? (a.visionScore * p.gamesCounted) / minutes : null
    return `<tr${highlight ? ' class="us"' : ''}><td><b>${esc(p.displayName)}</b> <span class="sub">${esc(roleFr(p.role))}</span></td>`
      + (champions ? `<td class="champs">${esc(championsOf(p).slice(0, 3).join(' · '))}</td>` : '')
      + `<td><b>${fmt(a.kda)}</b></td><td>${fmt(a.csPerMin)}</td><td>${int(a.goldPerMin)}</td><td>${int(a.damagePerMin)}</td>`
      + `<td>${fmt(vision)}</td><td>${pct(s.damagePct)}</td><td>${pct(s.kpPct)}</td></tr>`
  }).join('')
  return `<section><h4>${esc(title)}</h4><table><thead><tr><th>Joueur</th>${champions ? '<th>Champions</th>' : ''}<th>KDA</th><th>CS/min</th><th>Or/min</th><th>Dmg/min</th><th>Vision/min</th><th>%Dmg</th><th>KP</th></tr></thead><tbody>${rows}</tbody></table></section>`
}

function perGamePage(ordered: readonly ExternalGameData[], followed: readonly string[], champions: boolean): string {
  const set = new Set(followed)
  const blocks = ordered.map((g, i) => {
    const l = gameLine(g)
    const head = `G${i + 1} · ${l.side == null ? 'côté inconnu' : `${l.won ? 'victoire' : 'défaite'} de la suivie · côté ${l.side === 100 ? 'bleu' : 'rouge'}`} · ${mmss(g.gameLengthMs)}`
    const sorted = [...g.players].sort((a, b) => (a.teamId === l.side ? 0 : 1) - (b.teamId === l.side ? 0 : 1) || a.teamId - b.teamId)
    const rows = sorted.map((p) => {
      const us = set.has(riotKey(p.riotIdGameName, p.riotIdTagline) ?? '') || p.teamId === l.side
      const s = p.stats ?? {}
      const cs = (Number(s.totalMinionsKilled) || 0) + (Number(s.neutralMinionsKilled) || 0)
      return `<tr${us ? ' class="us"' : ''}><td><b>${esc(nameOf(p))}</b> <span class="sub">${esc(roleFr(p.teamPosition))}</span></td>`
        + (champions ? `<td>${esc(p.championName)}</td>` : '')
        + `<td>${int(s.kills)}/${int(s.deaths)}/${int(s.assists)}</td><td>${int(cs)}</td><td>${fmt((Number(s.goldEarned) || 0) / 1000)} k</td>`
        + `<td>${fmt((Number(s.totalDamageDealtToChampions) || 0) / 1000)} k</td><td>${int(s.visionScore)}</td></tr>`
    }).join('')
    return `<section class="game"><h5>${esc(head)}</h5><table class="dense"><thead><tr><th>Joueur</th>${champions ? '<th>Champion</th>' : ''}<th>K/D/A</th><th>CS</th><th>Or</th><th>Dégâts</th><th>Vision</th></tr></thead><tbody>${rows}</tbody></table></section>`
  }).join('')
  return `<div class="page2"><h3>Détail par partie</h3>${blocks}</div>`
}

/**
 * The printable sheet (v2/47-scouting-6-pdf): A4, white page, darkened gold for print (or black and white), page 1 the
 * series, page 2 each game's scoreboard. Every text escaped, no script, no outside resource (CSP « default-src 'none' »,
 * no image: the champions are named), page numbers by the print engine (printToPDF footer).
 */
export function externalSheetHtml(
  name: string, games: readonly ExternalGameData[], sheet: ExternalSheet,
  opponent: ExternalSheet = { team: null, players: [] }, opts: ExternalPdfOptions = DEFAULT_PDF_OPTIONS, importedAt: number | null = null,
  followed: readonly string[] = [],
): string {
  const ordered = [...games].sort((a, b) => a.position - b.position)
  const lines = ordered.map(gameLine)
  const mono = opts.colors === 'mono'
  const c = mono
    ? { gold: '#111', line: '#777', rule: '#bbb', soft: '#e5e5e5', us: '#efefef', text: '#111', sub: '#555', blue: '#111', red: '#111', win: '#111', loss: '#111' }
    : { gold: '#8a5f14', line: '#c99a3e', rule: '#c9b48f', soft: '#eadfca', us: '#f7ecd4', text: '#2a2116', sub: '#6b5a44', blue: '#2f6fb0', red: '#b8414c', win: '#2f7a43', loss: '#b8414c' }
  const wins = lines.filter((l) => l.side != null && l.won).length
  const losses = lines.filter((l) => l.side != null && !l.won).length
  const patches = [...new Set(ordered.map((g) => g.gameVersion.split('.').slice(0, 2).join('.')))].join(', ')
  const sub = [`patch ${patches || '—'}`, `${ordered.length} partie${ordered.length > 1 ? 's' : ''}`, importedAt ? `importée le ${new Date(importedAt).toLocaleDateString('fr-FR')}` : null].filter(Boolean).join(' · ')

  const gameRows = ordered.map((g, i) => {
    const l = lines[i]
    const side = l.side == null ? '—' : l.side === 100 ? `<span class="blue">Bleu</span>` : `<span class="red">Rouge</span>`
    const res = l.side == null ? '—' : l.won ? '<b class="win">Victoire</b>' : '<b class="loss">Défaite</b>'
    const vs = (a: number, b: number) => (l.side == null ? '—' : `${int(a)}–${int(b)}`)
    return `<tr><td><b>G${i + 1}</b></td><td>${side}</td><td>${res}</td><td>${mmss(g.gameLengthMs)}</td><td>${vs(l.ours.kills, l.theirs.kills)}</td><td>${vs(l.ours.dragons, l.theirs.dragons)}</td><td>${vs(l.ours.barons, l.theirs.barons)}</td><td>${vs(l.ours.towers, l.theirs.towers)}</td></tr>`
  }).join('')

  const known = lines.filter((l) => l.side != null)
  const tot = (k: keyof ReturnType<typeof gameLine>['ours'], who: 'ours' | 'theirs') => known.reduce((a, l) => a + l[who][k], 0)
  const minutes = known.reduce((a, l) => a + l.minutes, 0)
  const goldMin = (who: 'ours' | 'theirs') => (minutes > 0 ? tot('gold', who) / minutes : NaN)
  const objRow = (label: string, ours: number, theirs: number, f: (n: number) => string = int) => `<tr><td>${label}</td><td><b>${f(ours)}</b></td><td>${f(theirs)}</td></tr>`
  const objectives = known.length === 0 ? '' : `<section><h4>Objectifs · série</h4><table><thead><tr><th></th><th>Suivie</th><th>Adversaire</th></tr></thead><tbody>`
    + objRow('Kills', tot('kills', 'ours'), tot('kills', 'theirs'))
    + objRow('Or / min', goldMin('ours'), goldMin('theirs'), thin)
    + objRow('Drakes', tot('dragons', 'ours'), tot('dragons', 'theirs'))
    + objRow('Barons', tot('barons', 'ours'), tot('barons', 'theirs'))
    + objRow('Tours', tot('towers', 'ours'), tot('towers', 'theirs'))
    + objRow('Inhibiteurs', tot('inhibitors', 'ours'), tot('inhibitors', 'theirs'))
    + `</tbody></table></section>`
  const record = (pred: (l: (typeof lines)[number]) => boolean) => {
    const ls = known.filter(pred)
    return `<b>${int(ls.filter((l) => l.won).length)} – ${int(ls.filter((l) => !l.won).length)}</b>`
  }
  const results = known.length === 0 ? '' : `<section><h4>Résultats · suivie</h4><table><tbody>`
    + `<tr><td>Côté bleu</td><td>${record((l) => l.side === 100)}</td></tr><tr><td>Côté rouge</td><td>${record((l) => l.side === 200)}</td></tr>`
    + `<tr><td>Moins de 30 min</td><td>${record((l) => l.minutes < 30)}</td></tr><tr><td>30 à 35 min</td><td>${record((l) => l.minutes >= 30 && l.minutes <= 35)}</td></tr>`
    + `<tr><td>Plus de 35 min</td><td>${record((l) => l.minutes > 35)}</td></tr></tbody></table></section>`

  const css = `@page{size:A4;margin:14mm 13mm 16mm}*{box-sizing:border-box;margin:0;padding:0}
body{font:11px/1.4 "Segoe UI",Arial,sans-serif;color:${c.text};background:#fff}
.head{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:3px solid ${c.line};padding-bottom:9px;margin-bottom:14px}
.kick{font:700 9px "Segoe UI",Arial,sans-serif;letter-spacing:.14em;color:${c.gold}}
.title{font:700 26px/1.05 "Bahnschrift Condensed","Bahnschrift","Arial Narrow",sans-serif;text-transform:uppercase;color:${mono ? '#000' : '#1f170d'}}
.sub{color:${c.sub}}.score{font:700 30px/1 "Bahnschrift Condensed","Bahnschrift","Arial Narrow",sans-serif;text-align:right}.score em{font-style:normal;color:${c.gold}}
section{margin-bottom:13px;break-inside:avoid}h3,h4,h5{font-family:"Bahnschrift Condensed","Bahnschrift","Arial Narrow",sans-serif;text-transform:uppercase;letter-spacing:.06em;color:${c.gold}}
h3{font-size:15px;border-bottom:2px solid ${c.line};padding-bottom:4px;margin-bottom:8px}h4{font-size:12.5px;border-bottom:1.5px solid ${c.line};padding-bottom:3px;margin-bottom:5px}h5{font-size:10.5px;margin:2px 0 3px}
table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}th{font-size:9.5px;color:${c.sub};text-align:right;padding:3px 6px;border-bottom:1px solid ${c.rule};font-weight:600}
td{padding:3px 6px;text-align:right;border-bottom:1px solid ${c.soft}}th:first-child,td:first-child{text-align:left}tr.us td{background:${c.us}}
td.champs{text-align:left;color:${c.sub}}.blue{color:${c.blue}}.red{color:${c.red}}.win{color:${c.win}}.loss{color:${c.loss}}
.two{display:grid;grid-template-columns:1.4fr 1fr;gap:18px}.page2{break-before:page}.game{margin-bottom:9px}
table.dense td,table.dense th{padding:1.5px 5px;font-size:9.5px}`

  const page1 = `<div class="head"><div><div class="kick">SCOUTING · FICHE DE SÉRIE</div><div class="title">${esc(name)}</div><div class="sub">${esc(sub)}</div></div>`
    + `<div><div class="score"><em>Suivie</em> ${int(wins)} – ${int(losses)} Adv.</div><div class="sub" style="text-align:right">équipe suivie vs adversaire</div></div></div>`
    + `<section><h4>Parties</h4><table><thead><tr><th>Partie</th><th>Côté suivie</th><th>Résultat</th><th>Durée</th><th>Kills</th><th>Drakes</th><th>Barons</th><th>Tours</th></tr></thead><tbody>${gameRows}</tbody></table></section>`
    + (objectives || results ? `<div class="two">${objectives}${results}</div>` : '')
    + (opts.followed ? playersTable('Joueurs · équipe suivie', sheet, opts.champions, true) : '')
    + (opts.opponent ? playersTable('Joueurs · adversaire', opponent, opts.champions, false) : '')

  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>${esc(name)}</title><style>${css}</style></head>`
    + `<body>${page1}${opts.perGame && ordered.length > 0 ? perGamePage(ordered, followed, opts.champions) : ''}</body></html>`
}

/** The footer the print engine writes on every page (no script: its own pageNumber / totalPages fields). */
export const PDF_FOOTER = '<div style="width:100%;font:8px Segoe UI,Arial,sans-serif;color:#8c7a62;padding:0 13mm;display:flex;justify-content:space-between"><span>Ascend · fiche de fin de partie lue dans les replays (.rofl) · sans timeline</span><span>page <span class="pageNumber"></span> / <span class="totalPages"></span></span></div>'
