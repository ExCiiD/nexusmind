/**
 * Drafter lot 3: the short link `asc3nd.app/d/<series>` redirects to the room `app.asc3nd.app/draft/<series>`.
 * The link token travels in the URL fragment (`#…`): a browser keeps the fragment of the original address through a
 * redirect, and it is never sent to a server, so this Worker (and the access logs) never see it.
 */
export const DRAFT_APP_ORIGIN = 'https://app.asc3nd.app'
const SHORT_PATH = /^\/d\/([A-Za-z0-9_-]{8,32})\/?$/

/** The room address for a short-link path, or null when the path is not a short link. */
export function draftShortLinkTarget(pathname: string): string | null {
  const m = SHORT_PATH.exec(pathname)
  return m ? `${DRAFT_APP_ORIGIN}/draft/${m[1]}` : null
}

export function draftShortLinkResponse(target: string): Response {
  // 302 and no-store: the target can change, and the address must not be indexed or kept as a referrer.
  return new Response(null, {
    status: 302,
    headers: { location: target, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-robots-tag': 'noindex' },
  })
}
