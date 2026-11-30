/**
 * Which cloud backups to delete after a new one (AUDIT_SUPABASE_PRO, 29/11/2026). Pure, tested.
 *
 * Keeps at most `maxCount` copies and less than `maxTotalBytes` for the whole account, newest first (strictly under,
 * like the server quota private.backup_quota_ok, so the next upload is never refused). The newest copy
 * is always kept, even alone above the total (it is already capped per file by MAX_BACKUP_BYTES). Sized so the
 * base Pro plan's 100 GB of Storage holds 400 accounts at the worst case (250 MB each) and, at today's ~20 KB per
 * backup, hundreds of thousands: no overage, ever, with the spend cap as a last line.
 */
export interface PrunableBackup { id: string; storage_path: string; size_bytes: number | null }

export function backupsToPrune<T extends PrunableBackup>(newestFirst: T[], maxCount: number, maxTotalBytes: number): T[] {
  const stale: T[] = []
  let total = 0
  newestFirst.forEach((b, i) => {
    const size = Math.max(0, Number(b.size_bytes) || 0)
    if (i === 0) { total = size; return }
    if (i >= maxCount || total + size >= maxTotalBytes) { stale.push(b); return }
    total += size
  })
  return stale
}
