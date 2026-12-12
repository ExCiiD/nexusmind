import { BrowserWindow, dialog, session, type IpcMainInvokeEvent } from 'electron'
import { writeFileSync } from 'node:fs'
import { z } from 'zod'
import { validatedHandle } from './validate'
import { reportFooter } from '../../../src/lib/statsExport/pdf'

/**
 * Export des stats (DECISIONS 12/12, notes/export-stats/README.md): the one place the stats exports touch the disk.
 * Same method as the draft files (draftFiles.ipc.ts): the renderer never gives a path, the save dialog is the only
 * source, so a page cannot write a file of its choice; the extension comes from a closed list and the dialog keeps it.
 * A PNG arrives as base64 and must start with the PNG signature. The PDF is HTML the renderer built from fully escaped
 * data (src/lib/statsExport/pdf.ts, with its own CSP), printed in a hidden window with no preload, no script, no
 * navigation and, since the Cyber review of 12/12 (SE-1), its own in-memory session that cancels every request but
 * data: ones. Nothing is read, nothing is sent anywhere.
 */
const parentOf = (e: IpcMainInvokeEvent) => BrowserWindow.fromWebContents(e.sender) ?? undefined
const cleanBase = (n: string, ext: string) => `${n.replace(/[^\p{L}\p{N} _-]+/gu, '').trim().slice(0, 90) || 'ascend-stats'}.${ext}`
const withExt = (path: string, ext: string) => (path.toLowerCase().endsWith(`.${ext}`) ? path : `${path}.${ext}`)
const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const MAX_TEXT = 8_000_000
const MAX_PNG_B64 = 12_000_000
/** Cyber SE-3: the hidden window never hangs the export. */
const PDF_TIMEOUT_MS = 20_000

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('statsexport: timeout')), ms)
    p.then((v) => { clearTimeout(timer); resolve(v) }, (err) => { clearTimeout(timer); reject(err) })
  })
}

async function askPath(e: IpcMainInvokeEvent, base: string, ext: string, label: string): Promise<string | null> {
  const parent = parentOf(e)
  const opts = { defaultPath: cleanBase(base, ext), filters: [{ name: label, extensions: [ext] }] }
  const r = parent ? await dialog.showSaveDialog(parent, opts) : await dialog.showSaveDialog(opts)
  return r.canceled || !r.filePath ? null : withExt(r.filePath, ext)
}

/** Cyber SE-1: one in-memory partition for the PDF window, every request but data: cancelled. */
let pdfSessionReady = false
function pdfSession() {
  const s = session.fromPartition('statsexport-pdf')
  if (!pdfSessionReady) {
    s.webRequest.onBeforeRequest((details, cb) => cb({ cancel: !details.url.startsWith('data:') }))
    s.setPermissionRequestHandler((_wc, _perm, cb) => cb(false))
    pdfSessionReady = true
  }
  return s
}

export function registerStatsExportHandlers() {
  validatedHandle('statsexport:save', z.tuple([z.enum(['csv', 'json', 'svg', 'png']), z.string().max(120), z.string().max(MAX_PNG_B64)]), async (e, ext, base, content) => {
    let bytes: Buffer | string
    if (ext === 'png') {
      const buf = Buffer.from(content, 'base64')
      if (buf.length < PNG_SIG.length || PNG_SIG.some((b, i) => buf[i] !== b)) return 'invalid' as const
      bytes = buf
    } else {
      if (content.length > MAX_TEXT) return 'invalid' as const
      bytes = content
    }
    const path = await askPath(e, base, ext, ext.toUpperCase())
    if (!path) return 'canceled' as const
    writeFileSync(path, bytes, typeof bytes === 'string' ? 'utf8' : undefined)
    return 'ok' as const
  })

  validatedHandle('statsexport:save-pdf', z.tuple([z.string().max(120), z.string().max(4_000_000), z.enum(['fr', 'en'])]), async (e, base, html, lang) => {
    const path = await askPath(e, base, 'pdf', 'PDF')
    if (!path) return 'canceled' as const
    const hidden = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: false, session: pdfSession() } })
    try {
      hidden.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
      hidden.webContents.on('will-navigate', (ev) => ev.preventDefault())
      await withTimeout(hidden.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`), PDF_TIMEOUT_MS)
      const pdf = await withTimeout(hidden.webContents.printToPDF({ pageSize: 'A4', printBackground: true, preferCSSPageSize: true, displayHeaderFooter: true, headerTemplate: '<span></span>', footerTemplate: reportFooter(lang) }), PDF_TIMEOUT_MS)
      writeFileSync(path, pdf)
      return 'ok' as const
    } finally {
      hidden.destroy()
    }
  })
}
