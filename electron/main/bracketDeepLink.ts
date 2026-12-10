/**
 * Import de brackets sans payer (DECISIONS 06/12/2026): the `ascend://bracket-import?d=…` link the browser extension
 * opens (browser-extension/). Ascend registers the scheme; the link arrives on the command line (Windows: a first
 * launch, or a second instance, see launchAtLogin.claimSingleInstance) or as `open-url` (macOS). It is checked
 * (src/lib/bracketDeepLinkCore: scheme, host, one base64url parameter), inflated with a size cap, validated with zod,
 * then kept until the screen takes it ('bracket-import:take', with the time it arrived: privacy policy 0.5 § 7, the
 * 10 minutes count from here, not from the take) — the screen shows it on the confirmation screen;
 * nothing is written from here. Anything else is dropped without a word.
 */
import { app, ipcMain, type BrowserWindow } from 'electron'
import { inflateRawSync } from 'zlib'
import { resolve } from 'path'
import {
  DEEP_LINK_SCHEME, MAX_PAYLOAD_BYTES, deepLinkData, fromBase64Url, linkDecision, parsePayload, type BracketPayload,
} from '../../src/lib/bracketDeepLinkCore'

let pending: { payload: BracketPayload; at: number } | null = null
/** When the last link was taken (Cyber DL2: links within 5 s are ignored). */
let lastAcceptedAt: number | null = null
/** A link kept 10 minutes at most (the staff was away). */
const KEEP_MS = 10 * 60_000

/** The payload of a link, or null. Exported for the tests. */
export function readBracketLink(link: string): BracketPayload | null {
  const d = deepLinkData(link)
  if (!d) return null
  try {
    const json = inflateRawSync(Buffer.from(fromBase64Url(d)), { maxOutputLength: MAX_PAYLOAD_BYTES }).toString('utf8')
    return parsePayload(json)
  } catch {
    return null
  }
}

const linkIn = (argv: readonly string[]) => argv.find((a) => typeof a === 'string' && a.startsWith(`${DEEP_LINK_SCHEME}://`)) ?? null

export function registerBracketDeepLink(getWindow: () => BrowserWindow | null): void {
  // The installer registers the scheme too (electron-builder.yml `protocols`); a dev build registers electron.exe + its script.
  try {
    if (process.defaultApp && process.argv.length >= 2) app.setAsDefaultProtocolClient(DEEP_LINK_SCHEME, process.execPath, [resolve(process.argv[1])])
    else app.setAsDefaultProtocolClient(DEEP_LINK_SCHEME)
  } catch { /* the import from a page then needs the installed app */ }

  const take = (link: string | null) => {
    if (!link) return
    const now = Date.now()
    const waiting = !!pending && now - pending.at < KEEP_MS
    const decision = linkDecision(now, lastAcceptedAt, waiting)
    if (decision === 'ignore') return
    const payload = readBracketLink(link)
    if (!payload) return
    pending = { payload, at: now }
    lastAcceptedAt = now
    const win = getWindow()
    // Cyber DL2: a link replacing one still waiting does not bring Ascend to the front again.
    if (decision === 'quiet') { if (win && !win.isDestroyed()) win.webContents.send('bracket-import:incoming'); return }
    if (win && !win.isDestroyed()) {
      win.webContents.send('bracket-import:incoming')
      if (win.isMinimized()) win.restore()
      win.show()
      win.focus()
    }
  }
  take(linkIn(process.argv))
  app.on('second-instance', (_e, argv) => take(linkIn(argv)))
  app.on('open-url', (e, url) => { e.preventDefault(); take(url) })
  ipcMain.handle('bracket-import:take', () => {
    const p = pending && Date.now() - pending.at < KEEP_MS ? { payload: pending.payload, receivedAt: pending.at } : null
    pending = null
    return p
  })
}
