// The only file that imports jose (so the pure modules and their tests never need it). Same rules as the riot-proxy:
// the legacy HS256 secret when SUPABASE_JWT_SECRET is set, else the project's JWKS. The algorithms are fixed (HS256
// with the secret, ES256 or RS256 with the JWKS, never `none` nor a switch from one family to the other). Issuer and
// audience are checked,
// and `jwtVerify` checks the expiry: an expired token is refused.
import { createRemoteJWKSet, jwtVerify } from 'jose'
import type { JwtVerifier } from './realAuthorizer'

export interface JwtEnv {
  SUPABASE_URL: string
  SUPABASE_JWT_SECRET?: string
}

let jwks: ReturnType<typeof createRemoteJWKSet> | null = null

export function makeJwtVerifier(env: JwtEnv): JwtVerifier {
  const issuer = `${env.SUPABASE_URL.replace(/\/+$/, '')}/auth/v1`
  return async (token) => {
    try {
      const { payload } = env.SUPABASE_JWT_SECRET
        ? await jwtVerify(token, new TextEncoder().encode(env.SUPABASE_JWT_SECRET), { issuer, audience: 'authenticated', algorithms: ['HS256'] })
        : await jwtVerify(token, (jwks ??= createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`))), { issuer, audience: 'authenticated', algorithms: ['ES256', 'RS256'] })
      return typeof payload.sub === 'string' && payload.sub ? payload.sub : null
    } catch {
      return null
    }
  }
}
