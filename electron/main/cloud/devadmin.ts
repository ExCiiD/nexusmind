/**
 * 11/12/2026 · the DevAdmin view in the main process (src/lib/devadminCore.ts says what it is). Holds the open view,
 * stops every request that would write while it is open (the fetch of the Supabase client), sends RPC as GET (read
 * as the chosen role, server side), and tells the windows so the preload's button lock follows.
 */
import { BrowserWindow } from 'electron'
import type { SupabaseClient } from '@supabase/supabase-js'
import * as core from '../../../src/lib/devadminCore'

let session: core.DevAdminSession | null = null

export const devAdminActive = (): boolean => session !== null && new Date(session.expiresAt).getTime() > Date.now()
export const devAdminSession = (): core.DevAdminSession | null => (devAdminActive() ? session : null)

function broadcast(): void {
  for (const w of BrowserWindow.getAllWindows()) w.webContents.send('devadmin:changed', devAdminSession())
}

// Audit beta.2 I2: the view ends on its own after its 2 hours. Without this the network lock fell silently at expiry
// while the banner and the preload's button lock stayed on; now every window is told at once (the banner closes).
let expiryTimer: ReturnType<typeof setTimeout> | null = null

export function setDevAdminSession(next: core.DevAdminSession | null): void {
  session = next
  if (expiryTimer) { clearTimeout(expiryTimer); expiryTimer = null }
  const left = next ? new Date(next.expiresAt).getTime() - Date.now() : 0
  if (next && left > 0) {
    expiryTimer = setTimeout(() => { expiryTimer = null; session = null; broadcast() }, Math.min(left, 2 ** 31 - 1))
  }
  broadcast()
}

/** The client's fetch: while a view is open, a write is refused here, before anything is sent. */
export function devAdminGuardFetch(inner: typeof fetch): typeof fetch {
  return (async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    if (devAdminActive()) {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
      const method = init?.method ?? (typeof input === 'object' && 'method' in input ? input.method : 'GET')
      if (!core.devAdminRequestAllowed(method, url)) throw new Error('DEVADMIN_DRY_RUN')
    }
    return inner(input, init)
  }) as typeof fetch
}

/** While a view is open, every RPC goes as GET (a read-only transaction: the server answers as the chosen role, and a
 *  function that writes fails there); the view's own open / close stay POST. */
export function devAdminRpc(client: SupabaseClient): void {
  const rpc = client.rpc.bind(client) as (fn: string, args?: object, opts?: { head?: boolean; get?: boolean; count?: 'exact' | 'planned' | 'estimated' }) => unknown
  ;(client as unknown as { rpc: typeof rpc }).rpc = (fn, args, opts) =>
    devAdminActive() && !/^devadmin_(open|close)$/.test(fn) ? rpc(fn, args, { ...opts, get: true }) : rpc(fn, args, opts)
}
