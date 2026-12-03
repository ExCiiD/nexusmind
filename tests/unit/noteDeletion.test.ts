import { describe, expect, it } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'
import { isLocalRecordingPath, withoutReviewNote } from '../../electron/main/noteDeletionCore'

/** 02/12/2026 « il faut pouvoir supprimer les notes et transcriptions » (+ « Retranscrire »). */
const stored = {
  timelineNotes: JSON.stringify([{ time: '01:00', note: 'gank raté' }, { time: '02:00', note: 'auto', auto: true }, { time: '03:00', note: 'bon back' }]),
  kpiNotes: JSON.stringify({ cs: 'trop bas', vision: 'ok' }),
  freeText: 'Game propre.',
}

describe('one note of my review removed, the others kept', () => {
  it('a timeline note by its stored index', () => {
    const r = withoutReviewNote(stored, { kind: 'timeline', index: 2 })
    expect(JSON.parse(r!.timelineNotes!)).toEqual([{ time: '01:00', note: 'gank raté' }, { time: '02:00', note: 'auto', auto: true }])
    expect(withoutReviewNote(stored, { kind: 'timeline', index: 9 })).toBeNull()
    expect(withoutReviewNote(stored, { kind: 'timeline', index: -1 })).toBeNull()
  })

  it('a KPI note, and the field emptied with the last one', () => {
    expect(JSON.parse(withoutReviewNote(stored, { kind: 'kpi', id: 'cs' })!.kpiNotes!)).toEqual({ vision: 'ok' })
    expect(withoutReviewNote({ ...stored, kpiNotes: JSON.stringify({ cs: 'x' }) }, { kind: 'kpi', id: 'cs' })).toEqual({ kpiNotes: null })
    expect(withoutReviewNote(stored, { kind: 'kpi', id: 'nope' })).toBeNull()
  })

  it('the free text', () => {
    expect(withoutReviewNote(stored, { kind: 'free' })).toEqual({ freeText: null })
    expect(withoutReviewNote({ ...stored, freeText: '  ' }, { kind: 'free' })).toBeNull()
  })

  it('a damaged stored value changes nothing', () => {
    expect(withoutReviewNote({ timelineNotes: '{oops', kpiNotes: 'nope', freeText: null }, { kind: 'timeline', index: 0 })).toBeNull()
    expect(withoutReviewNote({ timelineNotes: '[]', kpiNotes: 'nope', freeText: null }, { kind: 'kpi', id: 'cs' })).toBeNull()
  })
})

describe('« Retranscrire » only from the PC that has the recording', () => {
  it('a full local path only (the cloud keeps a file name)', () => {
    expect(isLocalRecordingPath('D:\\Nexusmind\\records\\lol_2026-12-01T19-48-50.mp4')).toBe(true)
    expect(isLocalRecordingPath('lol_2026-12-01T19-48-50.mp4')).toBe(false)
    expect(isLocalRecordingPath(null)).toBe(false)
    expect(isLocalRecordingPath('\\\\server\\share\\a.mp4')).toBe(false)
    expect(isLocalRecordingPath('//server/share/a.mp4')).toBe(false)
    expect(isLocalRecordingPath('D:\\records\\..\\..\\Windows\\x.mp4')).toBe(false)
  })

  const src = (p: string) => readFileSync(join(__dirname, '../..', p), 'utf8')
  it('the handler resolves the file, refuses one that is not here, then clears and replaces the transcript', () => {
    const s = src('electron/main/ipc/transcription.ipc.ts')
    const h = s.slice(s.indexOf("'transcription:retranscribe-review'"))
    expect(h.indexOf('resolveMediaFile(')).toBeLessThan(h.indexOf("throw new Error('RECORDING_NOT_ON_THIS_PC')"))
    expect(h).toContain('isMediaPathAllowed(path)')
    expect(h.indexOf("{ transcript: null, status: 'processing' }")).toBeLessThan(h.indexOf('transcribeFile('))
    expect(h).toContain("{ transcript: text, status: 'done' }")
  })

  it('the actions are the staff\'s only, always behind a confirmation', () => {
    const s = src('src/components/TeamSession/TranscriptActions.tsx')
    expect(s).toContain('if (!canManage) return null')
    expect(s.match(/<ConfirmDialog/g)?.length).toBe(3)
    for (const f of ['src/pages/TeamSessions/TeamSessionHistoryView.tsx', 'src/pages/TeamSessions/MeetingHistoryView.tsx', 'src/pages/TeamSession/TeamSessionPage.tsx', 'src/components/TeamSession/ReviewRecorder.tsx']) {
      expect(src(f), f).toContain('<TranscriptActions')
    }
  })

  it('every delete text says it cannot be undone', () => {
    for (const lang of ['fr', 'en']) {
      const j = JSON.parse(src(`src/i18n/locales/${lang}.json`))
      const undo = lang === 'fr' ? /irréversible/ : /cannot be undone/
      for (const text of [j.notesDelete.desc, j.notesDelete.descTeam, j.teamSession.review.deleteTranscriptDesc, j.teamSession.review.retranscribeDesc]) expect(text).toMatch(undo)
    }
  })
})
