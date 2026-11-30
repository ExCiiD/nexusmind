/**
 * POST /api/access of the showcase site (decision 29/11, S-2): checks a beta access request and stores it in
 * public.access_requests (supabase/migrations/20261130090000_access_requests.sql). Kept out of worker.ts because a
 * Worker's entry module may only export handlers.
 */
import { hashIp, MAX_BODY_BYTES, parseAccessRequest, type AccessField } from '../cloudflare/shared/accessRequest'

export interface AccessEnv {
  /** wrangler.toml [vars]. */
  SUPABASE_URL?: string
  /** wrangler.toml [vars]: the project's publishable key (public by design, the anon role). */
  SUPABASE_PUBLISHABLE_KEY?: string
  /**
   * Secret (`npx wrangler secret put ACCESS_FORM_TOKEN`): 32 characters or more. Its sha256 sits in
   * private.access_form_secret, and public.submit_access_request() refuses any other value (Cyber M1, 29/11: no
   * service_role key in this Worker).
   */
  ACCESS_FORM_TOKEN?: string
  /** Secret: a random string (32 bytes or more) that keys the IP hash of the rate limit. */
  ACCESS_IP_SALT?: string
}

export const ACCESS_PATH = '/api/access'

type Outcome = 'ok' | 'invalid' | 'rate_limited' | 'unavailable' | 'forbidden'
const STATUS: Record<Outcome, number> = { ok: 200, invalid: 400, rate_limited: 429, unavailable: 503, forbidden: 403 }

const SECURITY_HEADERS = {
  'x-content-type-options': 'nosniff',
  'cache-control': 'no-store',
  'referrer-policy': 'strict-origin-when-cross-origin',
}

/** Without JavaScript the browser posts the form itself and gets this short page back. */
const NO_JS_TEXT = {
  fr: {
    ok: ['Demande envoyée', "C'est noté. On t'écrit dès qu'une place s'ouvre dans la bêta."],
    invalid: ['Demande incomplète', "Un champ n'est pas valide. Reviens en arrière, vérifie le formulaire et renvoie-le."],
    rate_limited: ['Trop de demandes', 'Tu as déjà envoyé plusieurs demandes. Réessaie dans une heure.'],
    unavailable: ['Envoi impossible', "Le formulaire ne répond pas pour l'instant. Réessaie dans quelques minutes."],
    forbidden: ['Envoi refusé', "Cette demande ne vient pas du site d'Ascend."],
    back: 'Retour au site',
    home: '/',
  },
  en: {
    ok: ['Request sent', "Got it. We'll write to you as soon as a spot opens in the beta."],
    invalid: ['Request incomplete', 'A field is not valid. Go back, check the form and send it again.'],
    rate_limited: ['Too many requests', 'You already sent several requests. Try again in an hour.'],
    unavailable: ['Could not send', 'The form is not answering right now. Try again in a few minutes.'],
    forbidden: ['Request refused', "This request doesn't come from Ascend's site."],
    back: 'Back to the site',
    home: '/en/',
  },
} as const

function reply(outcome: Outcome, wantsJson: boolean, lang: 'fr' | 'en', fields: AccessField[] = []): Response {
  if (wantsJson) {
    return new Response(JSON.stringify(fields.length ? { result: outcome, fields } : { result: outcome }), {
      status: STATUS[outcome],
      headers: { ...SECURITY_HEADERS, 'content-type': 'application/json; charset=utf-8' },
    })
  }
  const t = NO_JS_TEXT[lang]
  const [title, body] = t[outcome]
  const html = `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${title} · Ascend</title></head>`
    + `<body style="background:#0D0A06;color:#F3EDE3;font:16px/1.5 system-ui,sans-serif;max-width:36rem;margin:4rem auto;padding:0 1rem">`
    + `<h1>${title}</h1><p>${body}</p><p><a style="color:#E8B04B" href="${t.home}">${t.back}</a></p></body></html>`
  return new Response(html, {
    status: STATUS[outcome],
    headers: {
      ...SECURITY_HEADERS,
      'content-type': 'text/html; charset=utf-8',
      'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    },
  })
}

/** Same-origin only: the form lives on this site. A missing Origin is accepted only when Fetch Metadata agrees. */
function sameOrigin(req: Request): boolean {
  const origin = req.headers.get('origin')
  if (origin) return origin === new URL(req.url).origin
  const site = req.headers.get('sec-fetch-site')
  return site === null || site === 'same-origin'
}

async function readForm(req: Request): Promise<Record<string, unknown> | null> {
  const declared = Number(req.headers.get('content-length') ?? '0')
  if (declared > MAX_BODY_BYTES) return null
  const text = await req.text()
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) return null
  const type = (req.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase()
  try {
    if (type === 'application/json') {
      const v: unknown = JSON.parse(text)
      return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null
    }
    if (type === 'application/x-www-form-urlencoded') return Object.fromEntries(new URLSearchParams(text))
  } catch { return null }
  return null
}

export async function handleAccessRequest(req: Request, env: AccessEnv, now = new Date()): Promise<Response> {
  const wantsJson = (req.headers.get('accept') ?? '').includes('application/json')
  if (req.method !== 'POST') return new Response('Method Not Allowed', { status: 405, headers: { ...SECURITY_HEADERS, allow: 'POST' } })
  if (!sameOrigin(req)) return reply('forbidden', wantsJson, 'fr')
  const form = await readForm(req)
  const lang = form?.lang === 'en' ? 'en' : 'fr'
  if (!form) return reply('invalid', wantsJson, lang)

  const parsed = parseAccessRequest(form, now)
  // The honeypot answers like a success: a bot learns nothing, nothing is stored.
  if (parsed.kind === 'spam') return reply('ok', wantsJson, lang)
  if (parsed.kind === 'invalid') return reply('invalid', wantsJson, lang, parsed.fields)

  if (!env.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY || !env.ACCESS_FORM_TOKEN || !env.ACCESS_IP_SALT) {
    console.error('[site] access request: missing SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, ACCESS_FORM_TOKEN or ACCESS_IP_SALT')
    return reply('unavailable', wantsJson, lang)
  }
  const ip = req.headers.get('cf-connecting-ip')
  const r = parsed.row
  let res: Response
  try {
    res = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/submit_access_request`, {
      method: 'POST',
      headers: {
        apikey: env.SUPABASE_PUBLISHABLE_KEY,
        authorization: `Bearer ${env.SUPABASE_PUBLISHABLE_KEY}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        // Trimmed: a secret piped in from Windows PowerShell 5.1 ends with a line break.
        p_token: env.ACCESS_FORM_TOKEN.trim(),
        p_riot_id: r.riot_id,
        p_region: r.region,
        p_main_role: r.main_role,
        p_contact_kind: r.contact_kind,
        p_contact: r.contact,
        p_message: r.message ?? '',
        p_lang: r.lang,
        p_ip_hash: ip ? await hashIp(rateLimitKey(ip), env.ACCESS_IP_SALT.trim()) : null,
      }),
    })
  } catch (err) {
    console.error('[site] access request: Supabase unreachable', (err as Error)?.message)
    return reply('unavailable', wantsJson, lang)
  }
  if (res.ok) return reply('ok', wantsJson, lang)
  const error = await res.json().catch(() => ({})) as { code?: unknown; message?: unknown }
  const message = typeof error.message === 'string' ? error.message : ''
  // The same Riot ID twice in 24 hours: already received, answered as a success.
  if (message === 'access_duplicate') return reply('ok', wantsJson, lang)
  if (message === 'access_rate_limit') return reply('rate_limited', wantsJson, lang)
  // Only the status and the SQL code: a check violation's details carry the submitted row (Cyber L1).
  const code = typeof error.code === 'string' ? error.code.slice(0, 10) : '?'
  console.error('[site] access request: insert failed', res.status, code, message === 'access_forbidden' ? 'access_forbidden' : '')
  return reply(code === '23514' ? 'invalid' : 'unavailable', wantsJson, lang)
}

/**
 * What the rate limit counts. An IPv4 address as is, an IPv6 address by its /64: one connection usually owns a whole
 * /64, so counting single addresses would let a loop rotate through them (Cyber M3).
 */
export function rateLimitKey(ip: string): string {
  if (!ip.includes(':')) return ip
  // IPv4-mapped IPv6 (::ffff:1.2.3.4): the IPv4 address it carries, not a shared 0:0:0:0::/64 bucket (Cyber N1).
  if (ip.includes('.')) return ip.slice(ip.lastIndexOf(':') + 1)
  const [head, tail = ''] = ip.toLowerCase().split('::')
  const left = head ? head.split(':') : []
  const right = tail ? tail.split(':') : []
  const full = ip.includes('::') ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right] : left
  return `${full.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '') || '0').join(':')}::/64`
}
