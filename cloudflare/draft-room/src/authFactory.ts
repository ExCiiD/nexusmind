// Picks the Authorizer for a worker. Kept apart from auth.ts because it pulls in jose.
import { authorizerFor } from './auth'
import type { AuthEnv, Authorizer } from './auth'
import { makeJwtVerifier } from './jwtVerify'
import { createRealAuthorizer } from './realAuthorizer'

export interface AuthFactoryEnv extends AuthEnv {
  SUPABASE_ANON_KEY?: string
}

export function authorizer(env: AuthFactoryEnv): Authorizer {
  return authorizerFor(env, (e) =>
    e.SUPABASE_URL && env.SUPABASE_ANON_KEY
      ? createRealAuthorizer({ SUPABASE_URL: e.SUPABASE_URL, SUPABASE_ANON_KEY: env.SUPABASE_ANON_KEY }, makeJwtVerifier({ SUPABASE_URL: e.SUPABASE_URL, SUPABASE_JWT_SECRET: e.SUPABASE_JWT_SECRET }))
      : null,
  )
}
