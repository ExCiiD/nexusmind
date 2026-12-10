/**
 * Import de brackets sans payer (DECISIONS 06/12/2026): what the browser extension (browser-extension/) hands to the
 * desktop app through an `ascend://bracket-import?d=…` link. The payload is JSON, deflate-raw compressed, base64url;
 * the main process inflates it (with a size cap) and validates it here before anything reaches the screens. Nothing is
 * written from it: the staff opens it on the confirmation screen first.
 *
 *   { v: 1, site: 'leamateur' | 'toornament' | 'generic', url, title?,
 *     sections?: ParsedBracket['sections']   // the dedicated readers (Leamateur, Toornament)
 *     tokens?: TextToken[] }                 // the generic reader: each visible text with its box
 */
import { z } from 'zod'
import type { ParsedBracket, TextToken } from './bracketTextCore'

export const DEEP_LINK_SCHEME = 'ascend'
export const DEEP_LINK_HOST = 'bracket-import'
/** Windows passes the link on the command line (32 767 characters at most): the extension stays under this. */
export const MAX_LINK_CHARS = 30_000
/** The inflated JSON, at most. */
export const MAX_PAYLOAD_BYTES = 1_000_000

// Control characters out of every text of the payload.
// eslint-disable-next-line no-control-regex
const text = (max: number) => z.string().max(max).transform((s) => s.replace(/[\u0000-\u001f\u007f]/g, ' ').trim())
const num = z.number().finite().min(-100_000).max(1_000_000)
const entry = z.object({ name: text(80).pipe(z.string().min(1)), score: z.number().int().min(0).max(99).nullable() }).strict()
const match = z.object({ a: entry.nullable(), b: entry.nullable() }).strict()
const round = z.object({ title: text(40).nullable(), matches: z.array(match).max(256) }).strict()
const section = z.object({ kind: z.enum(['single', 'upper', 'lower', 'grand_final']), title: text(40).nullable(), rounds: z.array(round).max(16) }).strict()
const standing = z.object({
  name: text(80).pipe(z.string().min(1)), rank: z.number().int().min(0).max(999).nullable(), wins: z.number().int().min(0).max(999).nullable(),
  losses: z.number().int().min(0).max(999).nullable(), points: z.number().int().min(-999).max(9999).nullable(),
}).strict()
const pool = z.object({ name: text(40), standings: z.array(standing).max(64), rounds: z.array(round).max(40) }).strict()
const token = z.object({ text: text(120), x: num, y: num, w: num.min(0), h: num.min(0) }).strict()

export const bracketPayloadSchema = z.object({
  v: z.literal(1),
  site: z.enum(['leamateur', 'toornament', 'generic']),
  /** The page read (shown to the staff; never opened by the app). */
  url: z.string().max(500).regex(/^https:\/\/[^\s]+$/),
  title: text(120).optional(),
  sections: z.array(section).max(8).optional(),
  /** The pool / group stages a dedicated reader found (with or without sections). */
  pools: z.array(pool).max(32).optional(),
  tokens: z.array(token).max(3000).optional(),
}).strict().refine((p) => !!(p.sections || p.pools) !== !!p.tokens, '(sections or pools) xor tokens')

export type BracketPayload = z.infer<typeof bracketPayloadSchema>

/**
 * Cyber DL2: a page cannot bring Ascend to the front again and again. A link within LINK_COOLDOWN_MS of the last one
 * taken is ignored; one arriving while another still waits for the screen replaces it quietly (no show, no focus).
 */
export const LINK_COOLDOWN_MS = 5_000
export function linkDecision(now: number, lastAcceptedAt: number | null, pendingWaiting: boolean): 'ignore' | 'quiet' | 'show' {
  if (lastAcceptedAt !== null && now - lastAcceptedAt < LINK_COOLDOWN_MS) return 'ignore'
  return pendingWaiting ? 'quiet' : 'show'
}

/**
 * Cyber DL3: what looks like an e-mail or a phone number is never kept from a page (the generic reader skips it, and
 * the engine drops it again). browser-extension/reader.js carries the same two patterns (a test keeps them equal).
 */
export const EMAIL_PATTERN = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i
export const PHONE_PATTERN = /(?:\+|00)?\(?\d(?:[\s.()-]{0,2}\d){8,}/
export const looksPersonal = (text: string) => EMAIL_PATTERN.test(text) || PHONE_PATTERN.test(text)

/** The `d` parameter of a well-formed link (scheme, host, a single base64url parameter), else null. */
export function deepLinkData(link: string): string | null {
  if (typeof link !== 'string' || link.length > MAX_LINK_CHARS + 64) return null
  let u: URL
  try { u = new URL(link) } catch { return null }
  if (u.protocol !== `${DEEP_LINK_SCHEME}:` || u.hostname !== DEEP_LINK_HOST || (u.pathname && u.pathname !== '/')) return null
  const keys = [...u.searchParams.keys()]
  if (keys.length !== 1 || keys[0] !== 'd') return null
  const d = u.searchParams.get('d') ?? ''
  return d.length > 0 && d.length <= MAX_LINK_CHARS && /^[A-Za-z0-9_-]+$/.test(d) ? d : null
}

/** Validates the inflated JSON text; null when it is not a payload of ours. */
export function parsePayload(json: string): BracketPayload | null {
  if (json.length > MAX_PAYLOAD_BYTES) return null
  let raw: unknown
  try { raw = JSON.parse(json) } catch { return null }
  const r = bracketPayloadSchema.safeParse(raw)
  return r.success ? r.data : null
}

/** The bracket a payload carries: the dedicated reader's sections as they are, or the tokens for parseTokens. */
export function payloadBracket(p: BracketPayload, parseTokens: (t: TextToken[]) => ParsedBracket): ParsedBracket {
  if (p.tokens) return parseTokens(p.tokens)
  return { sections: p.sections ?? [], ...(p.pools?.length ? { pools: p.pools } : {}) }
}

/** The extension's side (and the tests'): JSON → deflate-raw → base64url → link. */
export async function buildDeepLink(payload: BracketPayload, deflateRaw: (bytes: Uint8Array) => Promise<Uint8Array>): Promise<string | null> {
  const packed = await deflateRaw(new TextEncoder().encode(JSON.stringify(payload)))
  let bin = ''
  for (const b of packed) bin += String.fromCharCode(b)
  const d = btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  return d.length <= MAX_LINK_CHARS ? `${DEEP_LINK_SCHEME}://${DEEP_LINK_HOST}?d=${d}` : null
}

/** base64url → bytes (the main process inflates them). */
export function fromBase64Url(d: string): Uint8Array {
  const b64 = d.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((d.length + 3) % 4)
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}
