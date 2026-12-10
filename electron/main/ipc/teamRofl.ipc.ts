/**
 * 10/12/2026 · Team .rofl replays (teamRofl.ts): the session sheet's replay strip and the coach's recorded review.
 * The renderer only names a session or a session game (uuids); paths, files and puuids stay in the main process.
 */
import { BrowserWindow, screen } from 'electron'
import { z } from 'zod'
import { validatedHandle } from './validate'
import { launchTeamRofl, sessionRofls, setAutoDownload, sweepTeamRofls } from '../teamRofl'
import { getActiveRecorder, RECORDER_BACKEND } from '../recorderBackend'
import { wgcRecorder } from '../wgcRecorder'
import { hideRecIndicator, setRecIndicatorPaused, showRecIndicator } from '../reviewRecIndicator'

const uuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i)

export interface ReviewDisplay { id: string; label: string; width: number; height: number; primary: boolean }

export function registerTeamRoflHandlers(): void {
  validatedHandle('teamRofl:list', z.tuple([uuid]), (_e, sessionId) => sessionRofls(sessionId))
  validatedHandle('teamRofl:launch', z.tuple([uuid]), (event, sessionGameId) => launchTeamRofl(sessionGameId, BrowserWindow.fromWebContents(event.sender)))
  validatedHandle('teamRofl:set-auto', z.tuple([z.boolean()]), async (_e, on) => {
    const value = await setAutoDownload(on)
    if (value) void sweepTeamRofls()
    return value
  })

  // The displays the review can film (the whole display: windowed replay, alt-tab, annotation tools over it).
  validatedHandle('review:displays', z.tuple([]), (): ReviewDisplay[] => {
    const primary = screen.getPrimaryDisplay().id
    return screen.getAllDisplays().map((d, i) => ({
      id: String(d.id), label: d.label || `${i + 1}`,
      width: Math.round(d.size.width * d.scaleFactor), height: Math.round(d.size.height * d.scaleFactor), primary: d.id === primary,
    }))
  })
  // Pause / resume: WGC backend only (ddagrab cannot pause, the strip hides the button).
  validatedHandle('review:capture-state', z.tuple([]), () => ({
    recording: getActiveRecorder().getStatus().isRecording,
    paused: RECORDER_BACKEND === 'wgc' ? wgcRecorder.isPaused() : false,
    canPause: RECORDER_BACKEND === 'wgc',
  }))
  validatedHandle('review:pause', z.tuple([]), () => {
    const ok = RECORDER_BACKEND === 'wgc' ? wgcRecorder.pauseRecording() : false
    if (ok) setRecIndicatorPaused(true)
    return ok
  })
  validatedHandle('review:resume', z.tuple([]), () => {
    const ok = RECORDER_BACKEND === 'wgc' ? wgcRecorder.resumeRecording() : false
    if (ok) setRecIndicatorPaused(false)
    return ok
  })
  // Cyber (10/12): a REC pill always visible above the replay, out of the capture (reviewRecIndicator.ts).
  validatedHandle('review:indicator', z.tuple([z.boolean(), z.string().regex(/^\d{1,20}$/).nullable()]), (_e, on, displayId) => {
    if (on) showRecIndicator(displayId)
    else hideRecIndicator()
    return true
  })
}
