import { describe, expect, it } from 'vitest'
import { formatClock, parseClock, parseYouTubeStart, parseYouTubeUrl, readPlayerMessage, youTubeEmbedSrc } from '@/lib/youtubeEmbed'

describe('parseYouTubeUrl', () => {
  it('reads every link form', () => {
    expect(parseYouTubeUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toEqual({ id: 'dQw4w9WgXcQ', start: null })
    expect(parseYouTubeUrl('https://youtu.be/dQw4w9WgXcQ?t=90')).toEqual({ id: 'dQw4w9WgXcQ', start: 90 })
    expect(parseYouTubeUrl('https://youtube.com/shorts/abcDEF12345')).toEqual({ id: 'abcDEF12345', start: null })
    expect(parseYouTubeUrl('https://www.youtube.com/live/abcDEF12345?si=x&t=1m30s')).toEqual({ id: 'abcDEF12345', start: 90 })
    expect(parseYouTubeUrl('https://m.youtube.com/watch?v=abcDEF12345&t=1h2m3s')).toEqual({ id: 'abcDEF12345', start: 3723 })
    expect(parseYouTubeUrl('https://www.youtube.com/embed/abcDEF12345?start=42')).toEqual({ id: 'abcDEF12345', start: 42 })
    expect(parseYouTubeUrl('https://www.youtube.com/watch?v=abcDEF12345#t=75')).toEqual({ id: 'abcDEF12345', start: 75 })
  })
  it('refuses the rest', () => {
    expect(parseYouTubeUrl('https://twitch.tv/videos/123')).toBeNull()
    expect(parseYouTubeUrl('https://evil.com/watch?v=dQw4w9WgXcQ')).toBeNull()
    expect(parseYouTubeUrl('https://www.youtube.com/watch?v=<script>')).toBeNull()
    expect(parseYouTubeUrl('javascript:alert(1)')).toBeNull()
    expect(parseYouTubeUrl('not a url')).toBeNull()
  })
})

describe('parseYouTubeStart', () => {
  it('reads seconds and h/m/s', () => {
    expect(parseYouTubeStart('90')).toBe(90)
    expect(parseYouTubeStart('90s')).toBe(90)
    expect(parseYouTubeStart('2m')).toBe(120)
    expect(parseYouTubeStart('abc')).toBeNull()
  })
})

describe('youTubeEmbedSrc', () => {
  it('uses the no-cookie host with the JS API and our origin', () => {
    const src = youTubeEmbedSrc('abcDEF12345', 90, 'http://localhost:5173')
    expect(src.startsWith('https://www.youtube-nocookie.com/embed/abcDEF12345?')).toBe(true)
    expect(src).toContain('enablejsapi=1')
    expect(src).toContain('start=90')
    expect(src).toContain('origin=http%3A%2F%2Flocalhost%3A5173')
  })
  it('drops a non-http origin (file://, nxm:)', () => {
    expect(youTubeEmbedSrc('abcDEF12345', null, 'null')).not.toContain('origin=')
  })
})

describe('clocks', () => {
  it('formats and parses m:ss and h:mm:ss', () => {
    expect(formatClock(312)).toBe('5:12')
    expect(formatClock(3912)).toBe('1:05:12')
    expect(parseClock('5:12')).toBe(312)
    expect(parseClock(' 1:05:12 ')).toBe(3912)
    expect(parseClock('5:72')).toBeNull()
    expect(parseClock('512')).toBeNull()
    expect(parseClock('')).toBeNull()
  })
})

describe('readPlayerMessage', () => {
  it('reads infoDelivery, state changes and ready', () => {
    expect(readPlayerMessage(JSON.stringify({ event: 'infoDelivery', info: { currentTime: 12.5, playerState: 2 } }))).toEqual({ currentTime: 12.5, state: 2 })
    expect(readPlayerMessage({ event: 'onStateChange', info: 1 })).toEqual({ state: 1 })
    expect(readPlayerMessage('{"event":"onReady"}')).toEqual({ ready: true })
  })
  it('ignores anything else', () => {
    expect(readPlayerMessage('not json')).toBeNull()
    expect(readPlayerMessage({ event: 'infoDelivery', info: { currentTime: 'x' } })).toEqual({})
    expect(readPlayerMessage(42)).toBeNull()
  })
})
