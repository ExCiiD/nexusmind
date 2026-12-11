// Pure rules of the series budget (kept free of cloudflare:workers so vitest can import them).
export const DEFAULT_MAX_SERIES_PER_DAY = 300

/** May one more series be created? */
export function takeSlot(count: number, limit: number): { allowed: boolean; count: number } {
  return count >= limit ? { allowed: false, count } : { allowed: true, count: count + 1 }
}

export const utcDay = (now: number): string => new Date(now).toISOString().slice(0, 10)
