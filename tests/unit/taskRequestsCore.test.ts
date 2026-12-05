import { describe, expect, it } from 'vitest'
import { appendPrefill, needsDiscordReminder, povTaskTitle, reviewPrefillLine, TASK_REMINDER_AFTER_MS, youtubeAt, youtubeIdOf } from '../../src/lib/taskRequestsCore'

// 05/12: POV / review requests as tasks, and the 72 h Discord reminder.
describe('task requests', () => {
  it("titles the POV request in the user's words", () => {
    expect(povTaskTitle('Jhin · ADC · 19 nov.')).toBe('Upload sur YouTube la POV de la game Jhin · ADC · 19 nov. pour que le coach puisse y avoir accès')
  })

  it('reads YouTube ids and builds the moment link', () => {
    expect(youtubeIdOf('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3')).toBe('dQw4w9WgXcQ')
    expect(youtubeIdOf('https://youtu.be/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ')
    expect(youtubeIdOf('https://example.com/watch?v=dQw4w9WgXcQ')).toBeNull()
    expect(youtubeAt('dQw4w9WgXcQ', 588.4)).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=588s')
    expect(youtubeAt('dQw4w9WgXcQ', null)).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ')
  })

  it('prefills the review form once per moment', () => {
    const line = reviewPrefillLine(13 * 60 + 19, ' Bad trade ')
    expect(line).toBe('13:19 — Bad trade')
    const once = appendPrefill('', line)
    expect(appendPrefill(once, line)).toBe(once)
    expect(appendPrefill('Regarde mon laning', line)).toBe('Regarde mon laning\n13:19 — Bad trade')
  })

  it('reminds an unopened open task once, after 72 h', () => {
    const t = { status: 'open' as const, createdAt: '2026-12-01T10:00:00Z', openedAt: null, discordRemindedAt: null, assigneeId: 'u' }
    const at = Date.parse(t.createdAt)
    expect(needsDiscordReminder(t, at + TASK_REMINDER_AFTER_MS - 1)).toBe(false)
    expect(needsDiscordReminder(t, at + TASK_REMINDER_AFTER_MS)).toBe(true)
    expect(needsDiscordReminder({ ...t, openedAt: '2026-12-02T00:00:00Z' }, at + TASK_REMINDER_AFTER_MS)).toBe(false)
    expect(needsDiscordReminder({ ...t, discordRemindedAt: '2026-12-04T10:00:00Z' }, at + TASK_REMINDER_AFTER_MS * 2)).toBe(false)
    expect(needsDiscordReminder({ ...t, status: 'done' }, at + TASK_REMINDER_AFTER_MS)).toBe(false)
  })
})
