/** i18n key of a team-evaluation error (teamEvalCore / RLS). */
export function teamEvalErrorKey(err: unknown): string {
  const m = err instanceof Error ? err.message : String(err)
  if (m.includes('NOT_AVAILABLE')) return 'teamEval.errors.notAvailable'
  if (m.includes('AUTHOR_ONLY')) return 'teamEval.errors.authorOnly'
  if (m.includes('LIMIT')) return 'teamEval.errors.limit'
  if (m.includes('FORBIDDEN') || m.includes('42501') || /row-level security/i.test(m)) return 'teamEval.errors.forbidden'
  return 'teamEval.errors.generic'
}
