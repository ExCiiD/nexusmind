/**
 * The local MistakeTierCache table (mistakeTiers.ts): derived, never synced, created and extended in place.
 *
 * 30/11/2026, final review F-1: on the first launch after an update, two callers ran the ALTER at once (both read
 * PRAGMA table_info before either added the column) and the second died on « duplicate column name: weight ». Now:
 *  - one run per database client: every caller awaits the same promise (serialised);
 *  - it runs once at start-up, right after the migrations (database.ts initDatabase), before any reader;
 *  - each column is added only when missing, and a « duplicate column name » from another process or an earlier run
 *    counts as done (idempotent). A failed run is not cached: the next caller tries again.
 */
interface SqlClient {
  $executeRawUnsafe(sql: string, ...values: unknown[]): Promise<unknown>
  $queryRawUnsafe<T = unknown>(sql: string, ...values: unknown[]): Promise<T>
}

/** Columns added after the table was created: name → SQL type. */
export const TIER_CACHE_EXTRA_COLUMNS: ReadonlyArray<readonly [string, string]> = [
  // Phase 3 (29/11): the leader weight, JSON { weight, reason }.
  ['weight', 'TEXT'],
  // Refonte v2 (29/11): the gold cost of the occurrence.
  ['gold', 'INTEGER'],
]

const runs = new WeakMap<object, Promise<void>>()

export const isDuplicateColumn = (err: unknown): boolean => /duplicate column name/i.test(String((err as Error)?.message ?? err))

async function create(client: SqlClient): Promise<void> {
  await client.$executeRawUnsafe(
    'CREATE TABLE IF NOT EXISTS "MistakeTierCache" ("mistakeId" TEXT PRIMARY KEY, "gameId" TEXT NOT NULL, "sig" TEXT NOT NULL, "tier" TEXT NOT NULL, "reason" TEXT, "chainId" TEXT, "chainRole" TEXT)',
  )
  await client.$executeRawUnsafe('CREATE INDEX IF NOT EXISTS "MistakeTierCache_game" ON "MistakeTierCache" ("gameId")')
  const cols = await client.$queryRawUnsafe<Array<{ name: string }>>('PRAGMA table_info("MistakeTierCache")')
  const have = new Set(cols.map((c) => c.name))
  for (const [name, type] of TIER_CACHE_EXTRA_COLUMNS) {
    if (have.has(name)) continue
    try {
      await client.$executeRawUnsafe(`ALTER TABLE "MistakeTierCache" ADD COLUMN "${name}" ${type}`)
    } catch (err) {
      if (!isDuplicateColumn(err)) throw err
    }
  }
}

/** Creates / extends the table once per client; concurrent callers share the same run. */
export function ensureTierCacheSchema(client: SqlClient): Promise<void> {
  const key = client as unknown as object
  const running = runs.get(key)
  if (running) return running
  const run = create(client).catch((err) => {
    runs.delete(key)
    throw err
  })
  runs.set(key, run)
  return run
}
