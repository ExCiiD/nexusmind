import { BrowserWindow, dialog } from 'electron'
import { writeFileSync } from 'node:fs'
import { readCappedFile } from './draftFileRead'
import { z } from 'zod'
import { validatedHandle } from './validate'
import { DRAFT_FILE_EXT, DRAFT_FILE_MAX_BYTES } from '../../../src/lib/draftFileCore'
import { pdfFooter } from '../../../src/lib/draftExportCore'

/**
 * Drafter lot 10: the files of the Journal. The renderer never gives a path: the open dialog and the save dialog are the
 * only sources, so a page cannot read or write a file of its choice. The opened file is cut at 256 KB BEFORE it is read
 * (spec 6.7 rule 2); the renderer then parses and validates it (src/lib/draftFileCore.ts). The PDF is HTML the renderer
 * built from fully escaped data, printed in a hidden window with no preload and no script (as the matchup exports).
 */
const win = () => BrowserWindow.getFocusedWindow() ?? undefined
const cleanBase = (n: string, ext: string) => `${n.replace(/[^\p{L}\p{N} _-]+/gu, '').trim().slice(0, 60) || 'draft'}.${ext}`

export function registerDraftFileHandlers() {
  validatedHandle('draftfile:open', z.tuple([]), async () => {
    const parent = win()
    const opts = { properties: ['openFile' as const], filters: [{ name: 'Ascend draft', extensions: [DRAFT_FILE_EXT] }] }
    const r = parent ? await dialog.showOpenDialog(parent, opts) : await dialog.showOpenDialog(opts)
    if (r.canceled || !r.filePaths[0]) return null
    const path = r.filePaths[0]
    const read = readCappedFile(path, DRAFT_FILE_MAX_BYTES)
    if ('error' in read) return { error: 'tooBig' as const }
    return { name: path.split(/[\\/]/).pop() ?? '', text: read.text }
  })

  validatedHandle('draftfile:save', z.tuple([z.enum(['csv', DRAFT_FILE_EXT]), z.string().max(120), z.string().max(2_000_000)]), async (_e, ext, base, content) => {
    const parent = win()
    const opts = { defaultPath: cleanBase(base, ext), filters: [{ name: ext.toUpperCase(), extensions: [ext] }] }
    const r = parent ? await dialog.showSaveDialog(parent, opts) : await dialog.showSaveDialog(opts)
    if (r.canceled || !r.filePath) return 'canceled' as const
    writeFileSync(r.filePath, content, 'utf8')
    return 'ok' as const
  })

  validatedHandle('draftfile:save-pdf', z.tuple([z.string().max(120), z.string().max(3_000_000), z.enum(['fr', 'en'])]), async (_e, base, html, lang) => {
    const parent = win()
    const opts = { defaultPath: cleanBase(base, 'pdf'), filters: [{ name: 'PDF', extensions: ['pdf'] }] }
    const r = parent ? await dialog.showSaveDialog(parent, opts) : await dialog.showSaveDialog(opts)
    if (r.canceled || !r.filePath) return 'canceled' as const
    const hidden = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: false } })
    try {
      hidden.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
      hidden.webContents.on('will-navigate', (e) => e.preventDefault())
      await hidden.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)
      const pdf = await hidden.webContents.printToPDF({ pageSize: 'A4', printBackground: true, preferCSSPageSize: true, displayHeaderFooter: true, headerTemplate: '<span></span>', footerTemplate: pdfFooter(lang) })
      writeFileSync(r.filePath, pdf)
      return 'ok' as const
    } finally {
      hidden.destroy()
    }
  })
}
