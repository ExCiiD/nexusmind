/**
 * The closed beta's gate on the relay (12/12/2026, docs/notes/PLAN_ANTI_COPIE.md § 4.1).
 *
 * Supabase Auth adds a top-level `beta` claim to every access token (public.custom_access_token_hook,
 * supabase/migrations/20261219100000_beta_access_claim.sql): true for an account in private.beta_access or an app
 * admin. With REQUIRE_BETA_CLAIM = "on" (wrangler.toml [vars]) the relay refuses a token without `beta: true`
 * (403 `beta_required`); with anything else it only needs a signed-in account, as before.
 *
 * Only the strict boolean `true` passes: never a string, never a value from user_metadata (which the user can write).
 *
 * Switch it on only once the hook has been on for more than an hour (every token issued before it has expired),
 * otherwise testers whose token predates the hook would be refused until their next refresh.
 */

export interface BetaGateEnv {
  /** "on" to require the claim. Anything else (or nothing): any signed-in account, as before 12/12. */
  REQUIRE_BETA_CLAIM?: string
}

export const BETA_REQUIRED_ERROR = 'beta_required'

export function betaRequired(env: BetaGateEnv): boolean {
  return env.REQUIRE_BETA_CLAIM?.trim().toLowerCase() === 'on'
}

/** True when this verified token may use the relay. */
export function betaAllowed(user: { beta?: unknown }, env: BetaGateEnv): boolean {
  return !betaRequired(env) || user.beta === true
}
