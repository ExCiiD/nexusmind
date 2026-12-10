// Pure rules of the team-rofl-purge Edge Function (Cyber RF4, 10/12/2026), tested by tests/unit/teamRoflPurge.test.ts.
// No Deno or network API here.

/** Data Dragon's versions list (« ["16.24.1", "16.23.1", …] ») → the current patch « 16.24 », or null. */
export function currentPatchOf(versions: unknown): string | null {
  if (!Array.isArray(versions)) return null
  const first = versions.find((v) => typeof v === 'string' && /^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(v)) as string | undefined
  if (!first) return null
  const [a, b] = first.split('.')
  return `${Number(a)}.${Number(b)}`
}

export interface PurgeCandidate { name: string | null; session_game_id: string | null; reason: string }

/** The file names to remove (by batches of 100, the Storage API's comfort size) and the rows to delete after. */
export function purgePlan(rows: PurgeCandidate[]): { fileBatches: string[][]; rowIds: string[] } {
  const names = [...new Set(rows.map((r) => r.name).filter((n): n is string => typeof n === 'string' && /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.rofl$/.test(n)))]
  const fileBatches: string[][] = []
  for (let i = 0; i < names.length; i += 100) fileBatches.push(names.slice(i, i + 100))
  const rowIds = [...new Set(rows.map((r) => r.session_game_id).filter((id): id is string => typeof id === 'string' && /^[0-9a-f-]{36}$/.test(id)))]
  return { fileBatches, rowIds }
}

/** Constant-time comparison of the shared secret (the header the pg_cron call sends). */
export function secretMatches(given: string | null, expected: string | undefined): boolean {
  if (!given || !expected || expected.length < 16) return false
  const a = new TextEncoder().encode(given), b = new TextEncoder().encode(expected)
  let diff = a.length ^ b.length
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0)
  return diff === 0
}
