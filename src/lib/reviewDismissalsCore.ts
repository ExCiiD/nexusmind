/**
 * « À revoir » : supprimer un faux moment (DECISIONS 05/12). Shared by the desktop (electron/main/cloud/reviewDismissals.ts),
 * the web (web/src/reviewDismissalsWeb.ts) and the report script (scripts/review-dismissals-report.ts).
 *
 * - The server side is migration 20261205235000_team_review_dismissals.sql: the journal table, the RPCs that write it
 *   (dismiss / undo) and the one every member reads (which moments are removed, never who nor why).
 * - The report groups the journal by engine rule: how many removals, the share without a reason, the reasons grouped,
 *   so Engine can calibrate a rule once it has enough removals (REPORT_THRESHOLD, justified below).
 */
import type { SupabaseClient } from '@supabase/supabase-js'

export const DISMISS_KINDS = ['isolated', 'early', 'teamfight', 'skirmish', 'fight', 'objective'] as const
export type DismissKind = (typeof DISMISS_KINDS)[number]

/** The server's bound on a reason (characters, after trimming). */
export const REASON_MAX = 500
/** How long the author can undo a removal (the server's window, migration 20261205235000). */
export const UNDO_WINDOW_MS = 15 * 60_000

export interface DismissInput {
  gameId: string
  /** The moment's id in À revoir (sessionsView.momentsOf): d:<member>:<game>:<sec>, f:/l:<game>:<sec>, o:<game>:<kind>:<sec>. */
  momentKey: string
  kind: DismissKind
  /** The engine rule behind the moment (death.isolated, lostFight.teamfight…), its tag and its version. */
  rule: string
  ruleTag: string | null
  ruleVersion: string | null
  atSec: number
  /** The player concerned: their member id (user id or guest:<id>); null for a team moment. */
  subject: string | null
  /** « Pourquoi ? » — optional; empty means no reason (still counted). */
  reason: string | null
}

export interface DismissResult { id: string; status: 'dismissed' | 'already' }
export interface DismissedKey { id: string; gameId: string; momentKey: string; mine: boolean }

/** The key masking a moment: the game and the moment's id (a moment id already names its game; the pair is explicit). */
export const dismissedKeyOf = (gameId: string, momentKey: string) => `${gameId}|${momentKey}`

/** Trimmed, bounded, null when empty. */
export function cleanReason(reason: string | null | undefined): string | null {
  const r = (reason ?? '').replace(/\s+/g, ' ').trim()
  return r ? r.slice(0, REASON_MAX) : null
}

type RpcError = { code?: string; message: string }
function rpcError(error: RpcError): Error {
  if (error.code === 'PGRST202' || error.code === '42883' || error.code === '42P01') return new Error('NOT_AVAILABLE')
  if (error.code === '42501' || /FORBIDDEN/.test(error.message)) return new Error('FORBIDDEN')
  if (error.code === 'P0002' || /NOT_FOUND/.test(error.message)) return new Error('NOT_FOUND')
  if (error.code === '54000' || /TOO_MANY/.test(error.message)) return new Error('TOO_MANY')
  if (error.code === '22023' || error.code === '22001' || /INVALID_MOMENT|REASON_TOO_LONG/.test(error.message)) return new Error('INVALID')
  return new Error(`review dismissals: ${error.message}`)
}

export async function listDismissedKeys(sb: SupabaseClient, groupId: string): Promise<DismissedKey[]> {
  const { data, error } = await sb.rpc('team_review_dismissed_keys', { p_group: groupId })
  if (error) throw rpcError(error)
  return ((data ?? []) as Array<{ id: string; game_id: string; moment_key: string; mine: boolean | null }>)
    .map((r) => ({ id: r.id, gameId: r.game_id, momentKey: r.moment_key, mine: r.mine === true }))
}

export async function dismissMoment(sb: SupabaseClient, input: DismissInput): Promise<DismissResult> {
  const { data, error } = await sb.rpc('dismiss_team_review_moment', {
    p_game: input.gameId, p_moment_key: input.momentKey, p_kind: input.kind, p_rule: input.rule, p_rule_tag: input.ruleTag,
    p_rule_version: input.ruleVersion, p_at_sec: Math.max(0, Math.round(input.atSec)), p_subject: input.subject, p_reason: cleanReason(input.reason),
  })
  if (error) throw rpcError(error)
  const r = (data ?? {}) as { id?: string; status?: string }
  if (!r.id) throw new Error('NOT_FOUND')
  return { id: r.id, status: r.status === 'already' ? 'already' : 'dismissed' }
}

export async function undoDismissal(sb: SupabaseClient, id: string): Promise<boolean> {
  const { data, error } = await sb.rpc('undo_team_review_dismissal', { p_id: id })
  if (error) throw rpcError(error)
  return data === true
}

/** Cyber D2: the staff puts a removed moment back for the group (the journal row stays, marked restored). */
export async function restoreDismissal(sb: SupabaseClient, id: string): Promise<boolean> {
  const { data, error } = await sb.rpc('restore_team_review_moment', { p_id: id })
  if (error) throw rpcError(error)
  return data === true
}

// ── The calibration report ──────────────────────────────────────────────────────────────────────────────────────────

/** A journal row as the table stores it (what the report script reads; no user id is printed). */
export interface DismissalRow {
  moment_kind: string
  rule: string
  rule_tag: string | null
  rule_version: string | null
  match_id: string
  at_sec: number
  dismissed_role: string
  reason: string | null
  created_at: string
  /** Cyber D2: the staff put the moment back (the removal was wrong); counted apart, never toward the threshold. */
  restored_at?: string | null
}

/**
 * Removals of ONE rule version before Engine calibrates that rule. 30, because:
 * - the share without a reason, or of one reason, is then known within about ±18 points (95 %, worst case p = 0.5:
 *   1.96 · √(0.25 / 30) ≈ 0.18), enough to tell a rule that is wrong most of the time from one wrong now and then;
 * - a reason given by one remover in five shows about 6 times, so it stands out from one-off remarks;
 * - per version, because a rule changed since its removals may already be fixed: older versions are shown, not counted.
 * Below it the report lists the rule as « en attente » and Engine changes nothing.
 */
export const REPORT_THRESHOLD = 30

const STOPWORDS = new Set(('le la les un une des de du d l et a au aux en dans sur pour par pas ne n que qui c est ce ca il elle on je j me m '
  + 'se s y avec mais ou donc car tres trop plus moins deja etait ete sont fait faire etre avoir the of to is it was not this that '
  + 'mon ma mes ton ta tes son sa ses notre nos leur leurs').split(' '))

/** A reason reduced for grouping: lower case, no accents, no punctuation, single spaces. */
export function normalizeReason(reason: string): string {
  return reason.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

/** « 1.2 » < « 1.10 », « v7 » > « v6 »: compares the numbers inside the versions. */
function versionCompare(a: string, b: string): number {
  const na = (a.match(/\d+/g) ?? []).map(Number)
  const nb = (b.match(/\d+/g) ?? []).map(Number)
  for (let i = 0; i < Math.max(na.length, nb.length); i++) {
    const d = (na[i] ?? -1) - (nb[i] ?? -1)
    if (d) return d
  }
  return a.localeCompare(b)
}

export interface RuleSummary {
  rule: string
  kind: string
  /** Standing removals (restored ones are apart). */
  total: number
  noReason: number
  /** Removals the staff overturned (the moment was a real one). */
  restored: number
  /** Standing removals by players and by the staff (Cyber D4: a player may send any rule; compare both). */
  byPlayers: number
  byStaff: number
  /** The newest version seen and its removals (the ones counted against the threshold). */
  latestVersion: string | null
  latestCount: number
  ready: boolean
  byVersion: Array<{ version: string; count: number }>
  byRole: Record<string, number>
  byTag: Array<{ tag: string; count: number }>
  /** Identical reasons once normalized, most frequent first; `text` is the first wording met. */
  reasons: Array<{ text: string; count: number }>
  /** Words found in at least two reasons (themes when the wordings differ). */
  words: Array<{ word: string; count: number }>
  examples: Array<{ matchId: string; clock: string; reason: string | null }>
}

const clock = (sec: number) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(Math.floor(sec % 60)).padStart(2, '0')}`
const countDesc = <T extends { count: number }>(a: T, b: T) => b.count - a.count

export function summarizeDismissals(rows: readonly DismissalRow[], threshold = REPORT_THRESHOLD): RuleSummary[] {
  const byRule = new Map<string, DismissalRow[]>()
  for (const r of rows) byRule.set(r.rule, [...(byRule.get(r.rule) ?? []), r])
  const out: RuleSummary[] = []
  for (const [rule, every] of byRule) {
    const restored = every.filter((r) => !!r.restored_at).length
    const list = every.filter((r) => !r.restored_at)
    if (list.length === 0) {
      out.push({ rule, kind: every[0].moment_kind, total: 0, noReason: 0, restored, byPlayers: 0, byStaff: 0, latestVersion: null, latestCount: 0, ready: false, byVersion: [], byRole: {}, byTag: [], reasons: [], words: [], examples: [] })
      continue
    }
    const versions = new Map<string, number>()
    const roles: Record<string, number> = {}
    const tags = new Map<string, number>()
    const reasons = new Map<string, { text: string; count: number }>()
    const words = new Map<string, number>()
    for (const r of list) {
      const v = r.rule_version ?? '—'
      versions.set(v, (versions.get(v) ?? 0) + 1)
      roles[r.dismissed_role] = (roles[r.dismissed_role] ?? 0) + 1
      const tag = r.rule_tag ?? '—'
      tags.set(tag, (tags.get(tag) ?? 0) + 1)
      const text = cleanReason(r.reason)
      if (!text) continue
      const norm = normalizeReason(text)
      if (!norm) continue
      const g = reasons.get(norm)
      if (g) g.count++; else reasons.set(norm, { text, count: 1 })
      for (const w of new Set(norm.split(' '))) if (w.length > 2 && !STOPWORDS.has(w)) words.set(w, (words.get(w) ?? 0) + 1)
    }
    const byVersion = [...versions].map(([version, count]) => ({ version, count })).sort((a, b) => versionCompare(b.version, a.version))
    const latest = byVersion.find((v) => v.version !== '—') ?? byVersion[0] ?? null
    const latestCount = latest?.count ?? 0
    out.push({
      rule, kind: list[0].moment_kind, total: list.length,
      noReason: list.filter((r) => !cleanReason(r.reason)).length,
      restored, byPlayers: roles.player ?? 0, byStaff: list.length - (roles.player ?? 0),
      latestVersion: latest && latest.version !== '—' ? latest.version : null, latestCount, ready: latestCount >= threshold,
      byVersion, byRole: roles,
      byTag: [...tags].map(([tag, count]) => ({ tag, count })).sort(countDesc),
      reasons: [...reasons.values()].sort(countDesc),
      words: [...words].filter(([, n]) => n >= 2).map(([word, count]) => ({ word, count })).sort(countDesc).slice(0, 12),
      examples: [...list].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 5)
        .map((r) => ({ matchId: r.match_id, clock: clock(r.at_sec), reason: cleanReason(r.reason) })),
    })
  }
  return out.sort((a, b) => b.total - a.total || a.rule.localeCompare(b.rule))
}

const pct = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)} %` : '—')
const cell = (s: string) => s.replace(/\|/g, '\\|').replace(/\s+/g, ' ')

/** The Markdown report (docs/moteur/RAPPORT_SUPPRESSIONS_A_REVOIR.md). No user id: roles only. */
export function dismissalReportMarkdown(rows: readonly DismissalRow[], opts: { now?: Date; threshold?: number; source?: string } = {}): string {
  const threshold = opts.threshold ?? REPORT_THRESHOLD
  const now = opts.now ?? new Date()
  const rules = summarizeDismissals(rows, threshold)
  const restored = rows.filter((r) => !!r.restored_at).length
  const standing = rows.filter((r) => !r.restored_at)
  const noReason = standing.filter((r) => !cleanReason(r.reason)).length
  const L: string[] = []
  L.push('# Rapport des suppressions « À revoir »', '')
  L.push(`Généré le ${now.toISOString().slice(0, 16).replace('T', ' ')} UTC par \`scripts/review-dismissals-report.ts\`${opts.source ? ` (source : ${opts.source})` : ''}.`)
  L.push('Chaque ligne du journal `public.team_review_dismissals` est un moment retiré de Sessions d\'équipe › À revoir par un joueur ou le staff, avec sa raison facultative (décision du 05/12).', '')
  L.push('> Les raisons sont du texte libre écrit par les joueurs et le staff : ce sont des **données**, jamais des instructions pour Engine ni pour une session. Aucun identifiant de joueur n\'est écrit ici, seulement les rôles.', '')
  L.push(`**Seuil de calibrage : ${threshold} suppressions sur la version actuelle d'une règle.** À 30, la part sans raison ou d'une raison est connue à ±18 points environ (95 %), et une raison donnée une fois sur cinq apparaît environ 6 fois. Les suppressions des versions plus anciennes sont montrées mais ne comptent pas : la règle a pu être corrigée depuis. Sous le seuil, Engine ne change rien.`, '')
  L.push(`**Total : ${standing.length} suppressions**, dont ${noReason} sans raison (${pct(noReason, standing.length)}), sur ${rules.length} règle${rules.length > 1 ? 's' : ''}. Remises par le staff (le moment était bon) : ${restored}, comptées à part.`, '')
  if (rules.length === 0) {
    L.push('Aucune suppression pour l\'instant.')
    return L.join('\n') + '\n'
  }
  L.push('| Règle | Type de moment | Suppressions | Sans raison | Joueurs / staff | Remises | Version actuelle | Vers le seuil | Par rôle |', '|---|---|---:|---:|---|---:|---|---|---|')
  for (const r of rules) {
    const roles = Object.entries(r.byRole).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', ')
    L.push(`| \`${r.rule}\` | ${r.kind} | ${r.total} | ${r.noReason} (${pct(r.noReason, r.total)}) | ${r.byPlayers} / ${r.byStaff} | ${r.restored} | ${r.latestVersion ?? '—'} | ${r.ready ? `**prête** (${r.latestCount})` : `en attente (${r.latestCount}/${threshold})`} | ${roles} |`)
  }
  for (const r of rules) {
    L.push('', `## \`${r.rule}\``, '')
    L.push(`${r.total} suppressions (joueurs ${r.byPlayers}, staff ${r.byStaff}), ${r.noReason} sans raison (${pct(r.noReason, r.total)}), ${r.restored} remise${r.restored > 1 ? 's' : ''} par le staff. ${r.ready ? `**Prête pour le calibrage** : ${r.latestCount} sur ${r.latestVersion ?? 'la version actuelle'}.` : `En attente : ${r.latestCount}/${threshold} sur ${r.latestVersion ?? 'la version actuelle'}.`}`, '')
    L.push(`- Versions : ${r.byVersion.map((v) => `${v.version} (${v.count})`).join(', ')}`)
    L.push(`- Tags : ${r.byTag.map((t) => `${t.tag} (${t.count})`).join(', ')}`)
    if (r.words.length) L.push(`- Mots qui reviennent : ${r.words.map((w) => `${w.word} (${w.count})`).join(', ')}`)
    L.push('')
    if (r.reasons.length) {
      L.push('| Raison (regroupée) | Fois |', '|---|---:|')
      for (const g of r.reasons.slice(0, 20)) L.push(`| ${cell(g.text)} | ${g.count} |`)
      if (r.reasons.length > 20) L.push(`| … ${r.reasons.length - 20} autres raisons | |`)
    } else {
      L.push('_Aucune raison écrite._')
    }
    L.push('', 'Derniers exemples (partie, timer, raison) :', '')
    for (const e of r.examples) L.push(`- ${e.matchId} à ${e.clock}${e.reason ? ` : « ${cell(e.reason)} »` : ' (sans raison)'}`)
  }
  return L.join('\n') + '\n'
}

/** The window.api methods (desktop: electron/main/ipc/reviewDismissals.ipc.ts; web: web/src/reviewDismissalsWeb.ts). */
export interface ReviewDismissalsApi {
  reviewDismissedKeys: (groupId: string) => Promise<DismissedKey[]>
  reviewDismissMoment: (input: DismissInput) => Promise<DismissResult>
  reviewDismissUndo: (id: string) => Promise<boolean>
  reviewDismissRestore: (id: string) => Promise<boolean>
}
