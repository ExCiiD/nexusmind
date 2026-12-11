// DraftBudget: one Durable Object counting the series created per UTC day (cost guard, spec 2.3).
import { DurableObject } from 'cloudflare:workers'
import { DEFAULT_MAX_SERIES_PER_DAY, takeSlot, utcDay } from './budgetCore'

export class DraftBudget extends DurableObject<{ MAX_SERIES_PER_DAY?: string }> {
  constructor(ctx: DurableObjectState, env: { MAX_SERIES_PER_DAY?: string }) {
    super(ctx, env)
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS days (day TEXT PRIMARY KEY, n INTEGER NOT NULL)')
  }

  /** Reserve one series for today. */
  async take(): Promise<boolean> {
    const limit = Number(this.env.MAX_SERIES_PER_DAY) || DEFAULT_MAX_SERIES_PER_DAY
    const day = utcDay(Date.now())
    const sql = this.ctx.storage.sql
    const row = sql.exec('SELECT n FROM days WHERE day = ?', day).toArray()[0] as { n: number } | undefined
    const r = takeSlot(row?.n ?? 0, limit)
    if (r.allowed) {
      sql.exec('INSERT INTO days (day, n) VALUES (?, ?) ON CONFLICT(day) DO UPDATE SET n = excluded.n', day, r.count)
      sql.exec('DELETE FROM days WHERE day < ?', day)
    }
    return r.allowed
  }
}
