import { describe, it, expect, vi } from 'vitest'

vi.mock('electron', () => ({ net: { fetch: vi.fn() }, protocol: { handle: vi.fn() } }))

import { appEmbedUrl, playerOriginOf, runsFromFile, YT_EMBED_ORIGIN, YT_RELAY_ORIGIN, youTubeEmbedSrc } from '../../src/lib/youtubeEmbed'
import { relayResponse, YT_RELAY_HOST, YT_RELAY_PATH } from '../../electron/main/youtubeRelay'

const ID = 'dQw4w9WgXcQ'

describe('appEmbedUrl (10/12, audit v2 « Error 153 »)', () => {
  it('leaves the web and dev addresses alone', () => {
    const url = `https://www.youtube-nocookie.com/embed/${ID}?start=12`
    expect(appEmbedUrl(url, 'https://app.asc3nd.app')).toBe(url)
    expect(appEmbedUrl(url, 'http://localhost:5173')).toBe(url)
  })
  it('under file://, frames the in-app player page with the id and whitelisted parameters only', () => {
    const out = appEmbedUrl(`https://www.youtube.com/embed/${ID}?start=12&end=40&autoplay=1&mute=1&enablejsapi=1&origin=evil&foo=bar`, 'file://')
    const u = new URL(out)
    expect(u.origin).toBe(YT_RELAY_ORIGIN)
    expect(u.pathname).toBe('/embed/yt')
    expect(Object.fromEntries(u.searchParams)).toEqual({ v: ID, start: '12', end: '40', autoplay: '1', mute: '1', api: '1' })
  })
  it('« null » origin counts as file://', () => {
    expect(runsFromFile('null')).toBe(true)
    expect(runsFromFile('https://x')).toBe(false)
  })
  it('anything that is not a YouTube embed of an 11-character id stays as it is', () => {
    for (const u of ['https://evil.example/embed/dQw4w9WgXcQ', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'https://www.youtube.com/embed/short', 'http://www.youtube.com/embed/dQw4w9WgXcQ', 'not a url'])
      expect(appEmbedUrl(u, 'file://')).toBe(u)
  })
  it('drops bad numbers', () => {
    const u = new URL(appEmbedUrl(`https://www.youtube.com/embed/${ID}?start=-5&end=1e9`, 'file://'))
    expect(u.searchParams.get('start')).toBeNull()
    expect(u.searchParams.get('end')).toBeNull()
  })
  it('youTubeEmbedSrc goes through it, and the player origin follows the frame', () => {
    const relay = youTubeEmbedSrc(ID, 90, 'file://')
    expect(relay.startsWith(`${YT_RELAY_ORIGIN}/embed/yt?v=${ID}`)).toBe(true)
    expect(new URL(relay).searchParams.get('api')).toBe('1')
    expect(playerOriginOf(relay)).toBe(YT_RELAY_ORIGIN)
    expect(playerOriginOf(youTubeEmbedSrc(ID, 90, 'https://app.asc3nd.app'))).toBe(YT_EMBED_ORIGIN)
    expect(playerOriginOf(null)).toBe(YT_EMBED_ORIGIN)
  })
})

describe('relayResponse (electron/main/youtubeRelay.ts)', () => {
  it('serves the page at its one address, GET only', () => {
    const r = relayResponse(`http://${YT_RELAY_HOST}${YT_RELAY_PATH}?v=${ID}&api=1`, 'GET')
    expect(r?.status).toBe(200)
    expect(r?.headers['content-security-policy']).toMatch(/^default-src 'none'; script-src 'sha256-[A-Za-z0-9+/=]+'; .*frame-src https:\/\/www\.youtube-nocookie\.com;/)
    expect(r?.headers['referrer-policy']).toBe('strict-origin-when-cross-origin')
    expect(r?.body).toContain('/^[A-Za-z0-9_-]{11}$/')
  })
  it('404 for anything else on its host', () => {
    expect(relayResponse(`http://${YT_RELAY_HOST}/other`, 'GET')?.status).toBe(404)
    expect(relayResponse(`http://${YT_RELAY_HOST}${YT_RELAY_PATH}`, 'POST')?.status).toBe(404)
    expect(relayResponse(`http://${YT_RELAY_HOST}:8080${YT_RELAY_PATH}`, 'GET')?.status).toBe(404)
  })
  it('never answers for another host (those pass through untouched)', () => {
    for (const u of ['http://localhost:5173/', 'http://example.com/embed/yt', `https://${YT_RELAY_HOST}${YT_RELAY_PATH}`, 'http://ascend-player.localhost.evil.com/embed/yt'])
      expect(relayResponse(u, 'GET')).toBeNull()
  })
  it('the CSP hash matches the inline script', async () => {
    const r = relayResponse(`http://${YT_RELAY_HOST}${YT_RELAY_PATH}`, 'GET')!
    const script = /<script>([\s\S]*)<\/script>/.exec(r.body)![1]
    const { createHash } = await import('node:crypto')
    expect(r.headers['content-security-policy']).toContain(`'sha256-${createHash('sha256').update(script).digest('base64')}'`)
  })
})
