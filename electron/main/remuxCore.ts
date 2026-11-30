/**
 * Post-game video finalisation (29/11/2026, "replay playable instantly"). Pure helpers, no IO.
 *
 * MediaRecorder writes a live `.webm` (H.264 + Opus) with no duration and no cues: it must be rewrapped in an `.mp4`
 * before the player can seek it. Measured on the user's PC (5 min sample of a real game, bundled ffmpeg 8.1):
 *   - video copy + audio re-encoded to AAC (the old way): 6.2 s, so ~37 s for a 30 min game, the whole wait after a game;
 *   - video copy + audio copied (Opus kept): 0.5 s, so ~3 s for a 30 min game; `+faststart` costs almost nothing.
 * Opus in MP4 plays, seeks and decodes in Electron 45 exactly like AAC (checked on the same sample), so the recording
 * keeps its Opus track. The AAC re-encode stays as the fallback when the copy fails, and clips (the files that leave
 * Ascend: Discord, share links) get an AAC track, see `clipAudioArgs`.
 */
export type RemuxMode = 'copy-audio' | 'aac'

export function remuxArgs(webmPath: string, mp4Path: string, mode: RemuxMode): string[] {
  return [
    '-hide_banner',
    '-loglevel', 'error',
    // Synthesises pts when MediaRecorder did not write them cleanly.
    '-fflags', '+genpts',
    '-i', webmPath,
    '-c:v', 'copy',
    ...(mode === 'copy-audio' ? ['-c:a', 'copy'] : ['-c:a', 'aac', '-b:a', '160k']),
    // moov atom at the start: the player reads the duration and the index at once.
    '-movflags', '+faststart',
    '-y',
    mp4Path,
  ]
}

/** The first audio codec ffmpeg reports for an input (`ffmpeg -i file` stderr), lower case, or null. */
export function parseAudioCodec(ffmpegStderr: string): string | null {
  const m = ffmpegStderr.match(/Stream #\d+:\d+[^:]*: Audio: ([A-Za-z0-9_]+)/)
  return m ? m[1].toLowerCase() : null
}

/**
 * Audio arguments of a clip cut with `-c copy`: an AAC source is copied (instant), any other codec (the Opus of
 * recordings finalised since 29/11) is encoded to AAC, so a shared clip plays everywhere. A clip is short, the encode
 * takes about 1 s per minute of clip.
 */
export function clipAudioArgs(sourceAudioCodec: string | null): string[] {
  return sourceAudioCodec === null || sourceAudioCodec === 'aac' ? ['-c:a', 'copy'] : ['-c:a', 'aac', '-b:a', '160k']
}

/**
 * 29/11/2026, recordings that survive a capture interruption (0:08 videos). An alt-tab, a minimised game or a recreated
 * window no longer stops anything: the black-frame relay (src/lib/frameRelayCore.ts) keeps ONE recording going. This is
 * the backstop when MediaRecorder itself stops (encoder failure): a new segment starts at once (in black until the game
 * window gives frames) and the segments are joined at the end. Each segment except the last lasts until the next one STARTED (wall clock), so
 * the gap is kept as a still frame and the video stays aligned with the game clock (markers, offsets).
 */
export interface RecordingSegment { path: string; startedAt: number }

export function concatListText(segments: RecordingSegment[]): string {
  const quote = (p: string) => `'${p.replace(/\\/g, '/').replace(/'/g, `'\\''`)}'`
  return segments.map((s, i) => {
    const next = segments[i + 1]
    const line = `file ${quote(s.path)}`
    return next ? `${line}\nduration ${Math.max(0.1, (next.startedAt - s.startedAt) / 1000).toFixed(3)}` : line
  }).join('\n') + '\n'
}

export function concatArgs(listPath: string, mp4Path: string, mode: RemuxMode): string[] {
  return [
    '-hide_banner',
    '-loglevel', 'error',
    '-fflags', '+genpts',
    '-f', 'concat',
    '-safe', '0',
    '-i', listPath,
    '-c:v', 'copy',
    ...(mode === 'copy-audio' ? ['-c:a', 'copy'] : ['-c:a', 'aac', '-b:a', '160k']),
    '-movflags', '+faststart',
    '-y',
    mp4Path,
  ]
}
