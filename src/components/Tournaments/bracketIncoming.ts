/**
 * 06/12 (Import de brackets sans payer): the pages the browser extension sent (ascend:// links, validated by the main
 * process), kept until Management › Tournois shows them. Toornament shows one group, one round or one bracket per
 * page: each page read adds to the list, and the confirmation screen joins them (mergeParsed). The same page sent
 * twice counts once; « Ignorer » or a confirmed import clears the list.
 * Privacy policy 0.5 § 7: a page received is kept 10 minutes at most, then dropped (the list is in memory only).
 */
import { useSyncExternalStore } from 'react'
import type { BracketPayload } from '@/lib/bracketDeepLinkCore'

/** More pages than a tournament's groups and brackets would hold: the oldest go. */
const MAX_PAGES = 24
export const INCOMING_TTL_MS = 10 * 60 * 1000

let entries: Array<{ p: BracketPayload; at: number }> = []
let current: readonly BracketPayload[] = []
let timer: ReturnType<typeof setTimeout> | null = null
const listeners = new Set<() => void>()

/** Drops the expired pages, publishes the list, and wakes up for the next expiry. */
function publish(now = Date.now()): void {
  entries = entries.filter((e) => now - e.at < INCOMING_TTL_MS)
  current = entries.map((e) => e.p)
  if (timer) { clearTimeout(timer); timer = null }
  if (entries.length) timer = setTimeout(() => publish(), Math.max(0, entries[0].at + INCOMING_TTL_MS - now) + 50)
  for (const l of listeners) l()
}

/** Adds a page received at `at` (null clears them all); `now` the current time (the tests set both). */
export function setIncomingBracket(p: BracketPayload | null, at = Date.now(), now = at): void {
  if (!p) entries = []
  else {
    const same = JSON.stringify(p)
    entries = [...entries.filter((x) => JSON.stringify(x.p) !== same), { p, at: Math.min(at, now) }].slice(-MAX_PAGES)
  }
  publish(now)
}
export const clearIncomingBracket = () => setIncomingBracket(null)
/** The pages received, oldest first (empty when none). */
export function useIncomingBrackets(): readonly BracketPayload[] {
  return useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l) } }, () => current, () => current)
}
/**
 * What 'bracket-import:take' answers: { payload, receivedAt } (the main process validated the payload; the time is
 * clamped to now, never later). A bare payload (older main process, the harness) counts from now.
 */
export function takenBracket(x: unknown, now = Date.now()): { payload: BracketPayload; receivedAt: number } | null {
  if (!x || typeof x !== 'object') return null
  const o = x as { payload?: unknown; receivedAt?: unknown }
  if (o.payload && typeof o.payload === 'object') {
    const at = typeof o.receivedAt === 'number' && Number.isFinite(o.receivedAt) ? Math.min(o.receivedAt, now) : now
    return { payload: o.payload as BracketPayload, receivedAt: at }
  }
  return { payload: x as BracketPayload, receivedAt: now }
}
/** For the tests. */
export const incomingBracketsNow = (now = Date.now()): readonly BracketPayload[] => entries.filter((e) => now - e.at < INCOMING_TTL_MS).map((e) => e.p)
