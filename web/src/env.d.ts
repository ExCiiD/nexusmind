/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly WEB_SUPABASE_URL?: string
  readonly WEB_SUPABASE_ANON_KEY?: string
  readonly WEB_RIOT_PROXY_URL?: string
  /** Drafter: base URL of the ascend-draft worker (default draft.asc3nd.app, or wrangler dev on a local page). */
  readonly WEB_DRAFT_URL?: string
  readonly MAIN_VITE_SUPABASE_URL?: string
  readonly MAIN_VITE_SUPABASE_ANON_KEY?: string
}
