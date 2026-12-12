/**
 * The showcase site's Worker: www.asc3nd.app and the old workers.dev address redirect to asc3nd.app
 * (cloudflare/shared/hostRedirect.ts), POST /api/access stores a beta access request (accessHandler.ts, decision
 * 29/11, S-2), every other request is the static site as before (public/, _headers, 404 page).
 */
import { draftShortLinkResponse, draftShortLinkTarget } from '../cloudflare/shared/draftShortLink'
import { redirectResponse, redirectTarget, SITE_ALIASES, SITE_HOST } from '../cloudflare/shared/hostRedirect'
import { ACCESS_PATH, handleAccessRequest, type AccessEnv } from './accessHandler'
import { INVITE_CHECK_PATH, INVITE_REDEEM_PATH, handleInvite, type InviteEnv } from './inviteHandler'

interface Env extends AccessEnv, InviteEnv { ASSETS: { fetch(req: Request): Promise<Response> } }

/**
 * Google Search Console ownership file (21/11/2026, Google verification for the YouTube upload). Served as is,
 * without the assets' `.html` → clean-URL redirect: Google checks this exact address. Public by design.
 */
const GOOGLE_VERIFICATION_PATH = '/googlec7dae68e8dccf3cd.html'
const GOOGLE_VERIFICATION_BODY = 'google-site-verification: googlec7dae68e8dccf3cd.html'

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const path = new URL(req.url).pathname
    if (path === GOOGLE_VERIFICATION_PATH) {
      return new Response(GOOGLE_VERIFICATION_BODY, { headers: { 'content-type': 'text/html; charset=utf-8' } })
    }
    const target = redirectTarget(req.url, SITE_HOST, SITE_ALIASES)
    if (target) return redirectResponse(target)
    // SEO (12/12, docs/notes/SEO_SITE.md): /en answered a temporary 307 to /en/ (the assets' trailing-slash rule);
    // a permanent 301 tells search engines which address to keep.
    if (path === '/en') return Response.redirect(new URL('/en/', req.url).toString(), 301)
    // Drafter (11/12/2026): asc3nd.app/d/<series> opens the draft room of the web app.
    const draft = draftShortLinkTarget(path)
    if (draft) return draftShortLinkResponse(draft)
    if (path === ACCESS_PATH) return handleAccessRequest(req, env)
    // 02/12/2026: single-use invite links (inviteHandler.ts, docs/prod/LIEN_INVITATION.md).
    if (path === INVITE_CHECK_PATH || path === INVITE_REDEEM_PATH) return handleInvite(req, env)
    return env.ASSETS.fetch(req)
  },
}
