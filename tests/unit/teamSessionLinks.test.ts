/**
 * 10/12 (user bug, v2.0): after an automatic session became an unplanned team session, « Stats indiv » and a player of
 * the session sheet opened the Dashboard. A session without a Planning slot built /team-sessions/<id>/player/<member>,
 * which no route matched (the catch-all sends to /). Every link to a session or a player sheet must land on a real page.
 */
import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { matchPath } from 'react-router-dom'
import { mySheetHref, playerSheetHref, sessionHref, teamSessionPageHref } from '@/pages/TeamSessions/sessionLinks'
import { sessionSheetPath } from '@/components/Trials/TrialSessionsTab'

const app = readFileSync(join(__dirname, '../../src/App.tsx'), 'utf8')
/** Every route of the app: its path and the element it renders. */
const routes = [...app.matchAll(/<Route path="([^"]+)" element=\{(.*?)\} \/>/g)].map((m) => ({ path: m[1], element: m[2] }))
/** The page a link opens, like the router: the first non catch-all route whose pattern matches. */
function pageOf(href: string): string | null {
  const pathname = href.split('?')[0]
  const hit = routes.find((r) => r.path !== '*' && matchPath({ path: r.path, end: true }, pathname))
  return hit ? (hit.element.match(/<(\w+Page)\b/)?.[1] ?? hit.element) : null
}

const SID = '5d0c4c55-6a43-4c8e-9a39-0e1a8d5b7c11'
const EV = '9e2b1f7a-3c4d-4e5f-8a9b-1c2d3e4f5a6b'
const ME = 'a1b2c3d4-0000-4000-8000-000000000001'
const unplanned = { sessionId: SID, calendarEventId: '' }
const planned = { sessionId: SID, calendarEventId: EV }
const slotDeleted = { sessionId: SID, calendarEventId: EV, eventDeleted: true }

describe('session links land on a page (no Dashboard fallback)', () => {
  it('a session without a slot (unplanned team session) opens by its id, its player sheets too', () => {
    expect(sessionHref(unplanned)).toBe(`/team-sessions/${SID}`)
    expect(pageOf(sessionHref(unplanned))).toBe('TeamSessionByIdPage')
    expect(playerSheetHref(unplanned, ME)).toBe(`/team-sessions/${SID}/player/${ME}`)
    expect(pageOf(playerSheetHref(unplanned, ME, 2))).toBe('PlayerSheetPage')
    expect(playerSheetHref(unplanned, ME, 2)).toMatch(/\?game=2$/)
  })
  it('a guest member id keeps its colon encoded and still matches', () => {
    expect(pageOf(playerSheetHref(unplanned, 'guest:7f1e'))).toBe('PlayerSheetPage')
  })
  it('a planned session keeps its slot address', () => {
    expect(playerSheetHref(planned, ME)).toBe(`/team-session/${EV}/player/${ME}`)
    expect(pageOf(playerSheetHref(planned, ME))).toBe('PlayerSheetPage')
    expect(pageOf(sessionHref(planned))).toBe('TeamSessionPage')
  })
  it('a session whose slot was deleted opens by its id', () => {
    expect(pageOf(playerSheetHref(slotDeleted, ME))).toBe('PlayerSheetPage')
    expect(playerSheetHref(slotDeleted, ME)).toContain(`/team-sessions/${SID}/`)
  })
  it('« Ta fiche » exists for a session without a slot (it was hidden: null)', () => {
    expect(mySheetHref(unplanned, ME)).toBe(`/team-sessions/${SID}/player/${ME}`)
    expect(mySheetHref(unplanned, null)).toBeNull()
  })
  it('the live banner and the end-of-game prompt never build /team-session/null', () => {
    expect(teamSessionPageHref({ id: SID, calendarEventId: null })).toBe(`/team-sessions/${SID}`)
    expect(teamSessionPageHref({ id: SID, calendarEventId: EV })).toBe(`/team-session/${EV}`)
    expect(pageOf(teamSessionPageHref({ id: SID, calendarEventId: null }))).toBe('TeamSessionByIdPage')
  })
  it('Trials: a session without a slot opens its sheet by the session id (audit beta.2 I3)', () => {
    const href = sessionSheetPath({ ...unplanned, memberId: 'guest:7f1e' }, 2)
    expect(href).toBe(`/team-sessions/${SID}/player/guest:7f1e?game=2`)
    expect(pageOf(href)).toBe('PlayerSheetPage')
    expect(pageOf(sessionSheetPath({ ...planned, memberId: ME }))).toBe('PlayerSheetPage')
  })
  it('no screen builds a session address from calendarEventId by hand (audit beta.2 B2)', () => {
    // Allowed: the « Faire la review » buttons render only with a slot, and pending final reviews come only with one
    // (listPendingFinalReviews drops sessions without calendar_event_id).
    const allowed = new Set(['src/pages/TeamSessions/TeamSessionHistoryView.tsx', 'src/components/TeamSession/TeamSessionBanner.tsx'])
    const root = join(__dirname, '../..')
    const offenders: string[] = []
    const walk = (dir: string) => {
      for (const e of readdirSync(join(root, dir), { withFileTypes: true })) {
        const rel = `${dir}/${e.name}`
        if (e.isDirectory()) walk(rel)
        else if (/\.tsx?$/.test(e.name) && rel !== 'src/pages/TeamSessions/sessionLinks.ts' && !allowed.has(rel)) {
          const src = readFileSync(join(root, rel), 'utf8')
          for (const m of src.matchAll(/\/team-sessions?\/\$\{([^}]*)\}/g)) if (/calendarEventId/i.test(m[1])) offenders.push(`${rel}: ${m[0]}`)
        }
      }
    }
    walk('src'); walk('web/src')
    expect(offenders).toEqual([])
  })
  it('the player sheet page reads the session id from the address when there is no slot', () => {
    const page = readFileSync(join(__dirname, '../../src/pages/TeamSessions/PlayerSheetPage.tsx'), 'utf8')
    expect(page).toContain('routeParams.sessionId')
    expect(page).toMatch(/routeSessionId \?\? \(await window\.api\.teamSessionGetByEvent/)
  })
})
