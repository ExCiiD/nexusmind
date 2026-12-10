import { test, expect, type Frame, type Page } from '@playwright/test'
import { join } from 'path'
import { launchApp, makeDataDir, seedUser, cleanup, goto } from './fixtures'

/**
 * 10/12 (audit v2 BLOQUANT « Error 153 »): in the built app, the renderer runs from file:// and YouTube refused every
 * embedded player. The players now frame the in-app player page (http://ascend-player.localhost/embed/yt, served by
 * electron/main/youtubeRelay.ts) which embeds YouTube and relays the IFrame API. This drives the real built app:
 * the external review's player (the useYouTubePlayer path shared by the Review VOD and the coach view) plays and its
 * note timer seeks it; a plain embed (the session POVs', Codex, recordings, meetings path) plays too.
 * Needs YouTube on the network: run with NXM_E2E_NETWORK=1 (screenshots go to NXM_E2E_SHOTS when set).
 */
test.skip(!process.env.NXM_E2E_NETWORK, 'needs YouTube on the network (NXM_E2E_NETWORK=1)')
test.setTimeout(150_000)

const VIDEO = 'dQw4w9WgXcQ'
const RELAY = 'http://ascend-player.localhost/embed/yt'
const shot = (page: Page, name: string) => process.env.NXM_E2E_SHOTS ? page.screenshot({ path: join(process.env.NXM_E2E_SHOTS, `${name}.png`) }) : Promise.resolve()
const ytFrame = (page: Page, under?: Frame): Frame | undefined =>
  page.frames().find((f) => f.url().startsWith('https://www.youtube-nocookie.com/embed/') && (!under || f.parentFrame() === under))
const relayFrames = (page: Page) => page.frames().filter((f) => f.url().startsWith(RELAY))
const videoTime = (f: Frame | undefined) => f ? f.evaluate(() => (document.querySelector('video') as HTMLVideoElement | null)?.currentTime ?? -1).catch(() => -1) : Promise.resolve(-1)

test('the YouTube players play and seek under the packaged file:// origin', async () => {
  const dir = makeDataDir()
  let app = await launchApp(dir)
  await app.page.waitForTimeout(3000)
  await app.close()
  await seedUser(dir)
  app = await launchApp(dir)
  const { page } = app
  try {
    // The first window navigates once on start: let it settle on the app.
    await page.waitForTimeout(4000)
    await page.waitForLoadState('domcontentloaded')
    expect(await page.evaluate(() => window.location.origin)).toBe('file://')
    // The guided tour of a first launch takes the app back to the dashboard: not started here.
    await page.evaluate(() => localStorage.setItem('ascend.tour.noAutostart', '1'))
    await page.reload()
    await page.waitForTimeout(3000)

    // ── The external review (useYouTubePlayer through the relay) ──
    const review = await page.evaluate(() => window.api.createExternalReview({ title: 'Finale LEC — lecteur intégré', youtubeUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }))
    await page.evaluate((id) => window.api.saveExternalReview(id, {
      timelineNotes: JSON.stringify([{ time: '2:14', note: 'Push mid avant de move', videoTime: 134, kind: 'moment' }, { time: '0:40', note: 'Début du clip', videoTime: 40 }]),
    }), review.id)
    // The app redirects to « / » once its profile is loaded: navigate after that, and again if it still undid it.
    await page.waitForTimeout(4000)
    for (let i = 0; i < 3; i++) {
      await goto(page, `/external-review/${review.id}`)
      await page.waitForTimeout(2500)
      if ((await page.evaluate(() => location.hash)).includes(review.id)) break
    }
    await expect.poll(() => relayFrames(page).length, { timeout: 15_000 }).toBeGreaterThan(0)
    const relay = relayFrames(page)[0]
    expect(new URL(relay.url()).searchParams.get('v')).toBe(VIDEO)
    expect(new URL(relay.url()).searchParams.get('api')).toBe('1')
    await expect.poll(async () => (await ytFrame(page, relay)?.evaluate(() => document.body.innerText).catch(() => '')) ?? '', { timeout: 30_000 }).toContain('Never Gonna Give You Up')
    expect(await ytFrame(page, relay)!.evaluate(() => document.body.innerText)).not.toContain('Error 153')

    // The note timer seeks the video (postMessage → relay → YouTube) and plays it; the app's clock follows.
    await page.locator('button.vod-time', { hasText: '2:14' }).click()
    await expect.poll(() => videoTime(ytFrame(page, relay)), { timeout: 30_000 }).toBeGreaterThanOrEqual(133)
    await page.evaluate(() => (document.querySelector('iframe[src^="http://ascend-player.localhost"]') as HTMLIFrameElement).contentWindow!
      .postMessage(JSON.stringify({ event: 'command', func: 'playVideo', args: [], id: 'e2e', channel: 'widget' }), 'http://ascend-player.localhost'))
    const t0 = await videoTime(ytFrame(page, relay))
    await page.waitForTimeout(4000)
    const t1 = await videoTime(ytFrame(page, relay))
    expect(t1).toBeGreaterThan(t0)
    await shot(page, 'relay-external-review-seek-play')

    // Another note seeks back.
    await page.locator('button.vod-time', { hasText: '0:40' }).click()
    await expect.poll(() => videoTime(ytFrame(page, relay)), { timeout: 20_000 }).toBeLessThan(60)

    // The relay forwards only « listening » and seekTo / pauseVideo / playVideo: loading another video never reaches YouTube.
    await page.evaluate(() => (document.querySelector('iframe[src^="http://ascend-player.localhost"]') as HTMLIFrameElement).contentWindow!
      .postMessage(JSON.stringify({ event: 'command', func: 'loadVideoById', args: ['aaaaaaaaaaa'], id: 'e2e', channel: 'widget' }), 'http://ascend-player.localhost'))
    await page.waitForTimeout(2500)
    expect(await ytFrame(page, relay)!.evaluate(() => document.body.innerText)).toContain('Never Gonna Give You Up')

    // ── A plain embed (session POVs, Codex, recordings, meetings): appEmbedUrl's address, autoplay ──
    await page.evaluate((src) => {
      const f = document.createElement('iframe')
      f.src = src; f.id = 'e2e-plain'; f.width = '480'; f.height = '270'; f.allow = 'autoplay; encrypted-media'
      f.style.cssText = 'position:fixed;right:12px;bottom:12px;z-index:9999;border:2px solid #E5484D'
      document.body.appendChild(f)
    }, `${RELAY}?v=${VIDEO}&start=30&autoplay=1&mute=1`)
    await expect.poll(() => relayFrames(page).length, { timeout: 15_000 }).toBe(2)
    const plainRelay = relayFrames(page).find((f) => new URL(f.url()).searchParams.get('autoplay') === '1')!
    await expect.poll(() => videoTime(ytFrame(page, plainRelay)), { timeout: 30_000 }).toBeGreaterThan(30)
    expect(await ytFrame(page, plainRelay)!.evaluate(() => document.body.innerText)).not.toContain('Error 153')
    await shot(page, 'relay-plain-embed-autoplay')

    // ── Only the page's own address is served; other http on its host is refused ──
    const other = await page.evaluate(() => fetch('http://ascend-player.localhost/other').then((r) => r.status).catch(() => -1))
    expect(other === 404 || other === -1).toBe(true) // the renderer CSP blocks the fetch itself (-1), the handler answers 404
    expect(app.pageErrors).toEqual([])
  } finally {
    await app.close()
    cleanup(dir)
  }
})
