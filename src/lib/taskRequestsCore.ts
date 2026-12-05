/**
 * POV and review requests carried by tasks, and their reminders (05/12/2026, DECISIONS 05/12 « Demandes de POV et de
 * review », migration 20261205170000_task_requests.sql). Pure: titles, the YouTube address of a game moment, the
 * review form's prefill lines, when the Discord bot reminds an unopened task.
 */
import { plainDiscordText } from './discordBotCore'

/** An unopened task is reminded on Discord once, this long after it was created. */
export const TASK_REMINDER_AFTER_MS = 72 * 3_600_000

/** The task the staff puts in the player's list (the user's words). */
export function povTaskTitle(gameLabel: string): string {
  return `Upload sur YouTube la POV de la game ${gameLabel} pour que le coach puisse y avoir accès`.slice(0, 200)
}

/** « Jhin · ADC · 19 nov. »: how a game is named in a request. */
export function gameLabelOf(champion: string, role: string | null, at: string | number | Date, lang = 'fr'): string {
  const date = new Date(at).toLocaleDateString(lang, { day: 'numeric', month: 'short' })
  return [champion, role, date].filter(Boolean).join(' · ')
}

/** The 11-character id of a YouTube address (watch, youtu.be, shorts, embed), null when it is not one. */
export function youtubeIdOf(url: string | null | undefined): string | null {
  if (!url) return null
  const m = /(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^#]*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/.exec(url)
  return m ? m[1] : null
}

/** The video at a moment of the game (video time = game time - offset, like src/lib/eventSync.ts). */
export function youtubeAt(videoId: string, videoSec: number | null | undefined): string {
  const t = videoSec != null && Number.isFinite(videoSec) ? Math.max(0, Math.floor(videoSec)) : 0
  return `https://www.youtube.com/watch?v=${videoId}${t > 0 ? `&t=${t}s` : ''}`
}

const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`

/** One prefill line of the review request form: « 13:19 — Bad trade ». */
export function reviewPrefillLine(gameSec: number, label: string): string {
  return `${clock(Math.max(0, gameSec))} — ${label.trim()}`
}

/** Adds a line to the form's text once (a second click on the same moment does nothing). */
export function appendPrefill(text: string, line: string): string {
  if (text.split('\n').some((l) => l.trim() === line)) return text
  return text.trim() ? `${text.replace(/\s+$/, '')}\n${line}` : line
}

export interface ReminderCandidate {
  status: 'open' | 'done'
  createdAt: string
  openedAt: string | null
  discordRemindedAt: string | null
  assigneeId: string | null
}

/** The bot reminds a task once: still open, never opened, assigned, 72 h after it was created. */
export function needsDiscordReminder(t: ReminderCandidate, now: number): boolean {
  return t.status === 'open' && !t.openedAt && !t.discordRemindedAt && !!t.assigneeId
    && now - Date.parse(t.createdAt) >= TASK_REMINDER_AFTER_MS
}

/**
 * The reminder's text (Discord markdown, never pings). Cyber TR2 (05/12): the title and the group name are typed by
 * members, so they are made inert (plainDiscordText). `title` null leaves it out: the group's channel is read by
 * everyone on the Discord server, and a task's title (an interview, a review request) is for its assignee only.
 */
export function taskReminderText(title: string | null, groupName: string | null, kind: string | null): string {
  const what = kind === 'pov_request' ? 'Demande de POV' : kind === 'review_request' ? 'Demande de review' : 'Tâche'
  const group = groupName ? ` · ${plainDiscordText(groupName, 60)}` : ''
  const shown = title == null ? '' : ` : « ${plainDiscordText(title, 200)} »`
  return `⏰ **Rappel Ascend${group}** : ${what} en attente depuis 3 jours, pas encore ouverte${shown}. Ouvre Ascend pour la voir.`
}
