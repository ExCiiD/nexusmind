/**
 * Beta access requests from the showcase site (decision 29/11, finding S-2): what the form may send, checked the
 * same way as the CHECK constraints of supabase/migrations/20261130090000_access_requests.sql, plus the
 * Discord text the bot posts for each new request. Pure, no I/O: tested in tests/unit/accessRequest.test.ts.
 */

export const REGIONS = ['euw', 'eune', 'na', 'kr', 'br', 'lan', 'las', 'oce', 'tr', 'ru', 'jp', 'me', 'sea', 'tw', 'vn'] as const
export const ROLES = ['top', 'jungle', 'mid', 'adc', 'support', 'fill'] as const
export const CONTACT_KINDS = ['discord', 'email'] as const
/** The honeypot: a field people never see. A bot that fills it gets a fake success and nothing is stored. */
export const HONEYPOT_FIELD = 'website'
/** Larger bodies are refused before parsing. The longest valid form is about 1.5 KB. */
export const MAX_BODY_BYTES = 8 * 1024

export type AccessField = 'riot_id' | 'region' | 'main_role' | 'contact_kind' | 'contact' | 'message' | 'consent'

export interface AccessRow {
  riot_id: string
  region: (typeof REGIONS)[number]
  main_role: (typeof ROLES)[number]
  contact_kind: (typeof CONTACT_KINDS)[number]
  contact: string
  message: string | null
  lang: 'fr' | 'en'
  consent_at: string
}

export type ParseResult =
  | { kind: 'ok'; row: AccessRow }
  | { kind: 'invalid'; fields: AccessField[] }
  | { kind: 'spam' }

const RIOT_ID = /^[^#]{3,16}#[^#\s]{2,5}$/u
const DISCORD = /^[A-Za-z0-9_.]{2,32}(#[0-9]{4})?$/
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
// Control characters (except tab and line breaks in the message) never belong in a field.
// eslint-disable-next-line no-control-regex -- matching control characters is the point
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u2028-\u202E\u2066-\u2069]/

const one = (v: unknown): string => (typeof v === 'string' ? v : Array.isArray(v) && typeof v[0] === 'string' ? v[0] : '')
const pick = <T extends string>(list: readonly T[], v: string): T | null => (list as readonly string[]).includes(v) ? (v as T) : null

/** Checks one submitted form (fields as strings, from JSON or urlencoded). `now` is the consent time. */
export function parseAccessRequest(input: Record<string, unknown>, now: Date): ParseResult {
  if (one(input[HONEYPOT_FIELD]).trim() !== '') return { kind: 'spam' }
  const bad: AccessField[] = []

  const riotId = one(input.riot_id).normalize('NFC').trim().replace(/\s*#\s*/, '#')
  if (!RIOT_ID.test(riotId) || CONTROL.test(riotId)) bad.push('riot_id')
  const region = pick(REGIONS, one(input.region).trim().toLowerCase())
  if (!region) bad.push('region')
  const role = pick(ROLES, one(input.main_role).trim().toLowerCase())
  if (!role) bad.push('main_role')
  const kind = pick(CONTACT_KINDS, one(input.contact_kind).trim().toLowerCase())
  if (!kind) bad.push('contact_kind')
  let contact = one(input.contact).trim()
  if (kind === 'discord') contact = contact.replace(/^@/, '')
  if (kind === 'email') contact = contact.toLowerCase()
  if (kind && (CONTROL.test(contact) || (kind === 'discord' ? !DISCORD.test(contact) : contact.length > 254 || !EMAIL.test(contact)))) bad.push('contact')
  if (!kind && contact === '') bad.push('contact')
  const rawMessage = one(input.message).replace(/\r\n?/g, '\n').trim()
  if (rawMessage.length > 1000 || CONTROL.test(rawMessage)) bad.push('message')
  const consent = one(input.consent)
  if (!['on', 'true', '1', 'yes'].includes(consent)) bad.push('consent')

  if (bad.length > 0) return { kind: 'invalid', fields: bad }
  return {
    kind: 'ok',
    row: {
      riot_id: riotId,
      region: region!,
      main_role: role!,
      contact_kind: kind!,
      contact,
      message: rawMessage === '' ? null : rawMessage,
      lang: one(input.lang) === 'en' ? 'en' : 'fr',
      consent_at: now.toISOString(),
    },
  }
}

/** HMAC-SHA256 of the caller's IP with a secret salt, hex. The IP itself is never stored. */
export async function hashIp(ip: string, salt: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(salt), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(ip))
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, '0')).join('')
}

/** Discord markdown and mentions stay literal in the bot's post (it also sends allowed_mentions: none). */
const literal = (s: string) => s.replace(/([\\`*_~|>#[\]()-])/g, '\\$1').replace(/@/g, '@\u200B')

/**
 * What the bot reads for its post. Never the contact nor the message (Cyber M2, 29/11): a Discord post is not
 * deleted with the row after 180 days, so it carries only what is needed to triage, the rest stays in the dashboard.
 */
export interface StoredAccessRequest {
  id: string; riot_id: string; region: string; main_role: string
}
/** The bot reads only these (plus id): Riot ID, region and role are posted, the rest stays in Supabase (Chief M2). */
export const ACCESS_REQUEST_POST_COLUMNS = 'riot_id, region, main_role'

/** The bot's post for one new request, well under Discord's 2,000-character limit. */
export function accessRequestText(r: StoredAccessRequest): string {
  return [
    `🎟️ **Beta access request** — ${literal(r.riot_id)} · ${r.region.toUpperCase()} · ${r.main_role}`,
    `Contact and message in Supabase, table access_requests, id \`${r.id.replace(/[^0-9a-f-]/gi, '')}\``,
  ].join('\n')
}
