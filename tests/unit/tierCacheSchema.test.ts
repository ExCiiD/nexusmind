import { afterAll, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { DatabaseSync } from 'node:sqlite'
import { TIER_CACHE_EXTRA_COLUMNS, ensureTierCacheSchema, isDuplicateColumn } from '../../electron/main/tierCacheSchema'

/**
 * 30/11/2026, final review F-1: « duplicate column name: weight » on the first launch after an update, two callers
 * extending MistakeTierCache at once. A real SQLite file; PRAGMA reads are delayed so both callers read before either alters.
 */
const dir = mkdtempSync(join(tmpdir(), 'tiercache-'))
afterAll(() => { try { rmSync(dir, { recursive: true, force: true }) } catch { /* windows lock */ } })

/** The two raw methods the app uses, on node:sqlite; `delayPragma` lets two callers interleave like the real race. */
function client(file: string, opts: { delayPragma?: boolean; failFirstCreate?: boolean } = {}) {
  const db = new DatabaseSync(file)
  let failed = false
  const tick = () => new Promise((r) => setTimeout(r, 5))
  return {
    db,
    $executeRawUnsafe: async (sql: string) => {
      if (opts.failFirstCreate && !failed && sql.startsWith('CREATE TABLE')) { failed = true; throw new Error('disk I/O error') }
      db.exec(sql)
      return 0
    },
    $queryRawUnsafe: async <T,>(sql: string): Promise<T> => {
      const rows = db.prepare(sql).all()
      if (opts.delayPragma) await tick()
      return rows as T
    },
  }
}
const columns = (db: DatabaseSync) => (db.prepare('PRAGMA table_info("MistakeTierCache")').all() as Array<{ name: string }>).map((c) => c.name)
/** An install from before 29/11: the table without its later columns. */
function oldTable(file: string) {
  const db = new DatabaseSync(file)
  db.exec('CREATE TABLE "MistakeTierCache" ("mistakeId" TEXT PRIMARY KEY, "gameId" TEXT NOT NULL, "sig" TEXT NOT NULL, "tier" TEXT NOT NULL, "reason" TEXT, "chainId" TEXT, "chainRole" TEXT)')
  db.close()
}

describe('MistakeTierCache schema (tierCacheSchema.ts)', () => {
  it('the old unserialised code reproduces the reported error', async () => {
    const file = join(dir, 'old.db'); oldTable(file)
    const c = client(file, { delayPragma: true })
    const legacy = async () => {
      const cols = await c.$queryRawUnsafe<Array<{ name: string }>>('PRAGMA table_info("MistakeTierCache")')
      if (!cols.some((x) => x.name === 'weight')) await c.$executeRawUnsafe('ALTER TABLE "MistakeTierCache" ADD COLUMN "weight" TEXT')
    }
    const results = await Promise.allSettled([legacy(), legacy()])
    expect(results.some((r) => r.status === 'rejected' && /duplicate column name: weight/.test(String(r.reason)))).toBe(true)
  })

  it('concurrent callers on one client share a single run: no error, columns added once', async () => {
    const file = join(dir, 'race.db'); oldTable(file)
    const c = client(file, { delayPragma: true })
    await expect(Promise.all([ensureTierCacheSchema(c), ensureTierCacheSchema(c), ensureTierCacheSchema(c)])).resolves.toBeDefined()
    expect(columns(c.db)).toEqual(expect.arrayContaining(['weight', 'gold']))
    expect(ensureTierCacheSchema(c)).toBe(ensureTierCacheSchema(c))
  })

  it('two clients on the same file (another process) racing: the duplicate counts as done', async () => {
    const file = join(dir, 'twoproc.db'); oldTable(file)
    const a = client(file, { delayPragma: true })
    const b = client(file, { delayPragma: true })
    await expect(Promise.all([ensureTierCacheSchema(a), ensureTierCacheSchema(b)])).resolves.toBeDefined()
    expect(columns(a.db).filter((n) => n === 'weight')).toHaveLength(1)
  })

  it('creates the table from nothing, and runs again harmlessly', async () => {
    const file = join(dir, 'fresh.db')
    const c = client(file)
    await ensureTierCacheSchema(c)
    expect(columns(c.db)).toEqual(expect.arrayContaining(['mistakeId', 'gameId', 'sig', 'tier', ...TIER_CACHE_EXTRA_COLUMNS.map(([n]) => n)]))
    const again = client(file)
    await expect(ensureTierCacheSchema(again)).resolves.toBeUndefined()
  })

  it('a failed run is not cached: the next call tries again', async () => {
    const c = client(join(dir, 'retry.db'), { failFirstCreate: true })
    await expect(ensureTierCacheSchema(c)).rejects.toThrow('disk I/O error')
    await expect(ensureTierCacheSchema(c)).resolves.toBeUndefined()
    expect(columns(c.db)).toContain('weight')
  })

  it('recognises SQLite\'s duplicate-column error only', () => {
    expect(isDuplicateColumn(new Error('duplicate column name: weight'))).toBe(true)
    expect(isDuplicateColumn(new Error('no such table: MistakeTierCache'))).toBe(false)
  })
})
