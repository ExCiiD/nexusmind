// Cyber L10-3 and L10-4 (lot 10): the capped single-handle read of a .ascdraft file, and the CSP of the PDF document.
import { describe, expect, it } from 'vitest'
import { mkdtempSync, writeFileSync, rmSync, mkdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readCappedFile } from '../../electron/main/ipc/draftFileRead'
import { seriesHtml } from '../../src/lib/draftExportCore'
import { DRAFT_FILE_MAX_BYTES } from '../../src/lib/draftFileCore'

describe('readCappedFile (L10-3)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ascdraft-'))
  it('reads a file within the cap, refuses one over it and a directory', () => {
    writeFileSync(join(dir, 'ok.ascdraft'), '{"a":1}')
    expect(readCappedFile(join(dir, 'ok.ascdraft'), 100)).toEqual({ text: '{"a":1}' })
    writeFileSync(join(dir, 'big.ascdraft'), 'x'.repeat(101))
    expect(readCappedFile(join(dir, 'big.ascdraft'), 100)).toEqual({ error: 'tooBig' })
    writeFileSync(join(dir, 'exact.ascdraft'), 'x'.repeat(100))
    expect('text' in readCappedFile(join(dir, 'exact.ascdraft'), 100)).toBe(true)
    mkdirSync(join(dir, 'sub'))
    // a directory is not a regular file (opening it may also throw on Windows, which the dialog flow turns into an error)
    let r: unknown
    try { r = readCappedFile(join(dir, 'sub'), 100) } catch { r = { error: 'notFile' } }
    expect(r).toEqual({ error: 'notFile' })
    rmSync(dir, { recursive: true, force: true })
  })
  it('uses the shared cap', () => { expect(DRAFT_FILE_MAX_BYTES).toBe(256 * 1024) })
})

describe('PDF document (L10-4)', () => {
  it('starts with a CSP that allows nothing but inline styles', () => {
    const html = seriesHtml({ seriesId: 's', lang: 'fr', usName: 'Us', opponentName: 'Them', format: null, fearless: null, games: [], champions: {} } as never)
    expect(html).toContain(`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">`)
    expect(html.indexOf('Content-Security-Policy')).toBeLessThan(html.indexOf('<style>'))
  })
})

describe('migration 140000 (L10-1, L10-2; written, not applied)', () => {
  const sql = readFileSync('supabase/migrations/20261212140000_draft_log_import.sql', 'utf8')
  it('forces created_at to the server time before the daily count', () => {
    const guard = sql.slice(sql.indexOf('function private.draft_log_import_guard'))
    expect(guard.indexOf('new.created_at := now()')).toBeGreaterThan(-1)
    expect(guard.indexOf('new.created_at := now()')).toBeLessThan(guard.indexOf('IMPORT_LIMIT'))
    expect(guard.indexOf('new.created_at := now()')).toBeGreaterThan(guard.indexOf('if new.import_ref is null then return new'))
  })
  it('the filing function (150000) lets an imported row give way: result, date and mark of the room', () => {
    const fn = readFileSync('supabase/migrations/20261212150000_draft_record_roster.sql', 'utf8')
    expect(fn).toMatch(/win = case when public\.draft_log\.import_ref is not null then excluded\.win/)
    expect(fn).toMatch(/played_at = case when public\.draft_log\.import_ref is not null then excluded\.played_at/)
    expect(fn).toMatch(/import_ref = null,/)
    expect(sql).not.toMatch(/release_import/)
  })
})
