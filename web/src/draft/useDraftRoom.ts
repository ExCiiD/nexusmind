import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { sb } from '../supabase'
import { DraftClient } from './client'
import { readStoredLinks } from './Holder'
import type { ClientMessage, ConnStatus, ErrorCode, Snapshot } from './client'

/** Base URL of the draft worker: fixed in a production build; `WEB_DRAFT_URL` and the local worker only in a dev build. */
export function draftBaseUrl(): string {
  if (import.meta.env.DEV) {
    const env = (import.meta.env.WEB_DRAFT_URL ?? '').trim()
    if (env) return env
    const h = typeof location !== 'undefined' ? location.hostname : ''
    if (h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || h.endsWith('.localhost')) {
      // dev build only: another local port for the worker (8787 may be taken by another worker)
      const port = (() => { try { return localStorage.getItem('ascend-draft-dev-port') } catch { return null } })()
      return `http://127.0.0.1:${port && /^[0-9]{4,5}$/.test(port) ? port : '8787'}`
    }
  }
  return 'https://draft.asc3nd.app'
}

const tokenKey = (id: string) => `ascend-draft-token:${id}`

/**
 * The link token lives in the URL fragment (never sent to a server). It is kept in sessionStorage so a reload of the
 * tab, or a navigation that drops the fragment, still opens the room. Without one, the person is a member (JWT).
 */
export function readLinkToken(seriesId: string, hash: string): string | null {
  const fromHash = hash.replace(/^#/, '').trim()
  try {
    if (/^[A-Za-z0-9_-]{16,200}$/.test(fromHash)) {
      sessionStorage.setItem(tokenKey(seriesId), fromHash)
      // The token leaves the address bar (history, screenshots, shoulder surfing); a reload reads it from the tab's storage.
      history.replaceState(null, '', location.pathname + location.search)
      return fromHash
    }
    return sessionStorage.getItem(tokenKey(seriesId))
  } catch {
    return /^[A-Za-z0-9_-]{16,200}$/.test(fromHash) ? fromHash : null
  }
}

/** The Supabase access token of the signed-in person; in a dev build only, `?devjwt=test:<uid>` drives the local test Authorizer. */
async function memberJwt(): Promise<string | null> {
  if (import.meta.env.DEV) {
    const dev = new URLSearchParams(location.search).get('devjwt')
    if (dev && dev.startsWith('test:')) return dev
  }
  const { data } = await sb.auth.getSession()
  return data.session?.access_token ?? null
}

/** A JWT valid NOW for a right that moves (accepting a hand-over, taking over): the session is refreshed first (DR2). */
export async function freshMemberJwt(): Promise<string | null> {
  if (import.meta.env.DEV) {
    const dev = new URLSearchParams(location.search).get('devjwt')
    if (dev && dev.startsWith('test:')) return dev
  }
  const { data } = await sb.auth.refreshSession()
  if (data.session?.access_token) return data.session.access_token
  const cur = await sb.auth.getSession()
  return cur.data.session?.access_token ?? null
}

export interface RoomBeat { game: number; step: number; at: number }

export interface DraftRoom {
  snap: Snapshot | null
  status: ConnStatus
  /** serverTime - local time at the last snapshot: add it to Date.now() to get the server's clock */
  clockOffset: number
  /** the last validation, for the heartbeat; null after a (re)connection until a new one arrives */
  beat: RoomBeat | null
  /** the last refusal of the server (shown briefly) */
  error: { code: ErrorCode; at: number } | null
  send: (msg: ClientMessage) => boolean
  /** the link tokens known in this tab: those of the creation, then the regenerated ones */
  links: { adverse?: string; spectator?: string }
}

export function useDraftRoom(seriesId: string): DraftRoom {
  const [snap, setSnap] = useState<Snapshot | null>(null)
  const [status, setStatus] = useState<ConnStatus>('connecting')
  const [beat, setBeat] = useState<RoomBeat | null>(null)
  const [error, setError] = useState<DraftRoom['error']>(null)
  const [clockOffset, setClockOffset] = useState(0)
  const [links, setLinks] = useState<DraftRoom['links']>(() => readStoredLinks(seriesId))
  const client = useRef<DraftClient | null>(null)

  useEffect(() => {
    const token = readLinkToken(seriesId, location.hash)
    const c = new DraftClient({
      baseUrl: draftBaseUrl(),
      seriesId,
      cred: token ? { token } : { getJwt: memberJwt },
      handlers: {
        onState: (s) => {
          setSnap(s)
          setClockOffset(s.serverTime - Date.now())
        },
        onLocked: (e) => setBeat({ ...e, at: Date.now() }),
        onLink: (link, token) => setLinks((l) => ({ ...l, [link === 'adverse' ? 'adverse' : 'spectator']: token })),
        onError: (code) => setError({ code, at: Date.now() }),
        onStatus: (st) => {
          setStatus(st)
          // After a (re)connection the next `locked` is new: an old one must not replay.
          if (st !== 'open') setBeat(null)
        },
      },
    })
    client.current = c
    c.start()
    const wake = () => c.nudge()
    window.addEventListener('online', wake)
    const vis = () => { if (document.visibilityState === 'visible') c.nudge() }
    document.addEventListener('visibilitychange', vis)
    return () => {
      window.removeEventListener('online', wake)
      document.removeEventListener('visibilitychange', vis)
      c.stop()
      client.current = null
    }
  }, [seriesId])

  const send = useCallback((m: ClientMessage) => client.current?.send(m) ?? false, [])
  return useMemo(() => ({ snap, status, clockOffset, beat, error, send, links }), [snap, status, clockOffset, beat, error, send, links])
}
