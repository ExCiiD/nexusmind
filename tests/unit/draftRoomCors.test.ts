import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { allowedOrigin, APP_ORIGIN, preflight, withCors } from '../../cloudflare/draft-room/src/cors'

// Audit beta.3 (11/12): the web app creates the room from the browser (POST /v1/series with an Authorization header).
describe('draft worker CORS on /v1/series', () => {
  it('allows the app origin only, and local dev pages in the local test mode only', () => {
    expect(allowedOrigin(APP_ORIGIN, undefined)).toBe(APP_ORIGIN)
    expect(allowedOrigin('https://evil.example', undefined)).toBeNull()
    expect(allowedOrigin('https://app.asc3nd.app.evil.example', undefined)).toBeNull()
    expect(allowedOrigin(null, undefined)).toBeNull()
    expect(allowedOrigin('http://localhost:5180', undefined)).toBeNull()
    expect(allowedOrigin('http://localhost:5180', 'test')).toBe('http://localhost:5180')
    expect(allowedOrigin('http://localhost.evil.com:80', 'test')).toBeNull()
  })

  it('answers the preflight with POST, authorization and content-type, no credentials', () => {
    const ok = preflight(APP_ORIGIN, undefined)
    expect(ok.status).toBe(204)
    expect(ok.headers.get('access-control-allow-origin')).toBe(APP_ORIGIN)
    expect(ok.headers.get('access-control-allow-headers')).toBe('authorization, content-type')
    expect(ok.headers.get('access-control-allow-credentials')).toBeNull()
    expect(preflight('https://evil.example', undefined).status).toBe(403)
  })

  it('adds the headers to the real answer for the app only', () => {
    const res = withCors(Response.json({ id: 'x' }, { status: 201 }), APP_ORIGIN, undefined)
    expect(res.status).toBe(201)
    expect(res.headers.get('access-control-allow-origin')).toBe(APP_ORIGIN)
    expect(withCors(Response.json({}), 'https://evil.example', undefined).headers.get('access-control-allow-origin')).toBeNull()
  })

  it('the web CSP lets the app reach the worker over HTTPS and WSS', () => {
    const headers = readFileSync('web/public/_headers', 'utf8')
    const connect = /connect-src([^;]*)/.exec(headers)?.[1] ?? ''
    expect(connect).toContain(' https://draft.asc3nd.app')
    expect(connect).toContain(' wss://draft.asc3nd.app')
  })
})
