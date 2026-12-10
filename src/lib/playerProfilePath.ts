/** The in-app path of a player's profile (src/pages/Profile/PlayerProfilePage.tsx). */
/** `?palmares=1` opens their palmarès on arrival; `name` is shown until the server answers. */
export const playerProfilePath = (userId: string, opts: { palmares?: boolean; name?: string } = {}): string => {
  const q = new URLSearchParams()
  if (opts.palmares) q.set('palmares', '1')
  if (opts.name) q.set('name', opts.name)
  const s = q.toString()
  return `/player/${encodeURIComponent(userId)}${s ? `?${s}` : ''}`
}
