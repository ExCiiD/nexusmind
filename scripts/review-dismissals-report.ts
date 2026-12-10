/**
 * Rapport des suppressions « À revoir » (DECISIONS 05/12) : reads the calibration journal (public.team_review_dismissals,
 * migration 20261205235000) and writes, per engine rule, the number of removals, the share without a reason and the
 * reasons grouped, in docs/moteur/RAPPORT_SUPPRESSIONS_A_REVOIR.md. Engine calibrates a rule once it has
 * REPORT_THRESHOLD (30) removals on its current version (src/lib/reviewDismissalsCore.ts says why 30).
 *
 * Sources (one of):
 *   npx tsx scripts/review-dismissals-report.ts --from rows.json
 *       a JSON array of the table's rows (e.g. the result of
 *       `select moment_kind, rule, rule_tag, rule_version, match_id, at_sec, dismissed_role, reason, created_at
 *        from public.team_review_dismissals` run by Back through the Supabase tool);
 *   SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… npx tsx scripts/review-dismissals-report.ts
 *       reads the table through the REST API (service role: every group). The key is read from the environment only,
 *       never written anywhere.
 * Options: --out <file> (default docs/moteur/RAPPORT_SUPPRESSIONS_A_REVOIR.md), --dump <file> (also writes the raw rows
 * read, e.g. before a rollback; refused inside the repository, Cyber D3), --threshold <n>.
 * No user id is printed: the report shows roles only.
 */
import { readFileSync, writeFileSync } from 'fs'
import { resolve } from 'path'
import { REPORT_THRESHOLD, dismissalReportMarkdown, type DismissalRow } from '../src/lib/reviewDismissalsCore'

const COLUMNS = 'moment_kind,rule,rule_tag,rule_version,match_id,at_sec,dismissed_role,reason,created_at,restored_at'

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`)
  return i >= 0 ? process.argv[i + 1] : undefined
}

function asRows(data: unknown): DismissalRow[] {
  if (!Array.isArray(data)) throw new Error('the input is not a JSON array of rows')
  return data.filter((r): r is DismissalRow => !!r && typeof r === 'object' && typeof (r as DismissalRow).rule === 'string')
    .map((r) => ({
      moment_kind: String(r.moment_kind ?? ''), rule: r.rule, rule_tag: r.rule_tag ?? null, rule_version: r.rule_version ?? null,
      match_id: String(r.match_id ?? ''), at_sec: Number(r.at_sec) || 0, dismissed_role: String(r.dismissed_role ?? 'player'),
      reason: typeof r.reason === 'string' ? r.reason : null, created_at: String(r.created_at ?? ''),
      restored_at: typeof r.restored_at === 'string' ? r.restored_at : null,
    }))
}

async function fromSupabase(url: string, key: string): Promise<DismissalRow[]> {
  const out: DismissalRow[] = []
  const page = 1000
  for (let offset = 0; ; offset += page) {
    const res = await fetch(`${url.replace(/\/$/, '')}/rest/v1/team_review_dismissals?select=${COLUMNS}&order=created_at.asc&limit=${page}&offset=${offset}`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
    })
    if (!res.ok) throw new Error(`Supabase answered ${res.status}: ${(await res.text()).slice(0, 200)}`)
    const rows = asRows(await res.json())
    out.push(...rows)
    if (rows.length < page) return out
  }
}

async function main() {
  const from = arg('from')
  const out = resolve(arg('out') ?? 'docs/moteur/RAPPORT_SUPPRESSIONS_A_REVOIR.md')
  const threshold = Number(arg('threshold') ?? REPORT_THRESHOLD)
  let rows: DismissalRow[]
  let source: string
  if (from) {
    rows = asRows(JSON.parse(readFileSync(resolve(from), 'utf8')))
    source = `fichier ${from.replace(/\\/g, '/').split('/').pop()}`
  } else if (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    rows = await fromSupabase(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY)
    source = 'Supabase'
  } else {
    console.error('Give --from rows.json, or SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the environment.')
    process.exit(2)
  }
  const dump = arg('dump')
  if (dump) {
    // Cyber D3: the raw rows (free-text reasons of every group) never go into the repository.
    const repo = resolve(__dirname, '..')
    const target = resolve(dump)
    if (target.toLowerCase().startsWith(repo.toLowerCase())) {
      console.error('--dump must be outside the repository (the raw reasons are never committed).')
      process.exit(2)
    }
    writeFileSync(target, JSON.stringify(rows, null, 2) + '\n')
  }
  writeFileSync(out, dismissalReportMarkdown(rows, { threshold: Number.isFinite(threshold) && threshold > 0 ? threshold : REPORT_THRESHOLD, source }))
  console.log(`${rows.length} removals → ${out}`)
}

main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1) })
