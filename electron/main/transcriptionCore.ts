/**
 * 02/12/2026 (transcripts of voice comms were mostly gibberish, with bursts of tiny repeated fragments): the pure part
 * of the local Whisper transcription. No IO, no model: transcription.ts runs the model on what this returns.
 *
 * - Speech segments (an energy VAD): the audio is cut at its silences into segments of at most MAX_SEGMENT_S, each
 *   transcribed on its own and stamped with its own start. This replaces the pipeline's 30 s windows with a 5 s
 *   stride, whose overlap merge produced the repeated fragments, and Whisper never sees long silences (where it
 *   hallucinates).
 * - A domain prompt: the vocabulary of a League voice comm (jargon, champions, the players' names), given to Whisper as
 *   the "previous text", so it writes « drake », « gank » or « Sejuani » instead of look-alike words.
 * - Filters: segments that are empty, only punctuation, a known subtitle hallucination, or a repeat of the previous one
 *   are dropped; a word or phrase looped inside a segment is cut back to one.
 */

export const SAMPLE_RATE = 16_000
/** Whisper's window is 30 s; segments stay under it with a margin. */
export const MAX_SEGMENT_S = 28
/** Speech shorter than this (a click, a breath) is not transcribed. */
export const MIN_SPEECH_S = 0.4
/** Silences shorter than this stay inside a segment (pauses between words). */
export const MERGE_GAP_S = 0.6
/** Audio kept before and after each speech region. */
export const PAD_S = 0.25
const FRAME_S = 0.03

export interface SpeechSegment { start: number; end: number }

/** RMS of each 30 ms frame. */
function frameEnergies(samples: Float32Array): Float32Array {
  const frame = Math.round(FRAME_S * SAMPLE_RATE)
  const n = Math.floor(samples.length / frame)
  const out = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    let sum = 0
    for (let j = i * frame; j < (i + 1) * frame; j++) sum += samples[j] * samples[j]
    out[i] = Math.sqrt(sum / frame)
  }
  return out
}

function percentile(values: Float32Array, p: number): number {
  if (values.length === 0) return 0
  const sorted = Float32Array.from(values).sort()
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(p * (sorted.length - 1))))]
}

/**
 * Where people speak, in seconds: frames clearly above the recording's own noise floor, merged across short pauses,
 * padded, and split at their quietest frame when longer than MAX_SEGMENT_S.
 */
export function speechSegments(samples: Float32Array): SpeechSegment[] {
  const energy = frameEnergies(samples)
  if (energy.length === 0) return []
  const floor = percentile(energy, 0.1)
  const loud = percentile(energy, 0.95)
  // Above the floor by a margin, and never below an absolute minimum (a silent file has no speech).
  const threshold = Math.max(0.004, floor + (loud - floor) * 0.12)
  const total = samples.length / SAMPLE_RATE

  // Raw voiced runs.
  const runs: SpeechSegment[] = []
  let startFrame = -1
  for (let i = 0; i <= energy.length; i++) {
    const on = i < energy.length && energy[i] >= threshold
    if (on && startFrame < 0) startFrame = i
    if (!on && startFrame >= 0) {
      runs.push({ start: startFrame * FRAME_S, end: i * FRAME_S })
      startFrame = -1
    }
  }
  // Merge across short pauses, then pad.
  const merged: SpeechSegment[] = []
  for (const r of runs) {
    const last = merged[merged.length - 1]
    if (last && r.start - last.end <= MERGE_GAP_S) last.end = r.end
    else merged.push({ ...r })
  }
  const padded = merged
    .filter((s) => s.end - s.start >= MIN_SPEECH_S)
    .map((s) => ({ start: Math.max(0, s.start - PAD_S), end: Math.min(total, s.end + PAD_S) }))

  // Long regions split at their quietest frame, recursively.
  const out: SpeechSegment[] = []
  const split = (s: SpeechSegment) => {
    if (s.end - s.start <= MAX_SEGMENT_S) { out.push(s); return }
    // Search the quietest frame in the middle part (not too close to either end).
    const from = Math.floor((s.start + 5) / FRAME_S)
    const to = Math.min(energy.length - 1, Math.floor((s.start + MAX_SEGMENT_S) / FRAME_S))
    let best = to
    for (let i = from; i <= to; i++) if (energy[i] < energy[best]) best = i
    const cut = best * FRAME_S
    split({ start: s.start, end: cut })
    split({ start: cut, end: s.end })
  }
  for (const s of padded) split(s)
  return out
}

/** League vocabulary a voice comm uses (English jargon stays English in the French UI too). */
export const LOL_JARGON = [
  'gank', 'drake', 'dragon', 'grubs', 'herald', 'baron', 'nashor', 'back', 'recall', 'TP', 'flash', 'ult', 'ignite',
  'smite', 'exhaust', 'heal', 'wave', 'freeze', 'push', 'slow push', 'roam', 'dive', 'bot', 'top', 'mid', 'jungle',
  'jgl', 'supp', 'ADC', 'botlane', 'toplane', 'midlane', 'river', 'ward', 'pink', 'vision', 'objectif', 'tower',
  'tour', 'inhib', 'nexus', 'teamfight', 'engage', 'peel', 'focus', 'cs', 'farm', 'lvl', 'level 6', 'cooldown',
  'timer', 'buff', 'blue', 'red', 'scuttle', 'invade', 'gold', 'kill', 'first blood', 'shutdown', 'split push',
  'flank', 'shotcalling', 'spacing', 'trades', 'jungle tracking',
]

/**
 * Whisper's "previous text": a short sentence with the language's framing, the players and the champions of this
 * game (or the most played ones), then the jargon. Kept under `maxChars` (Whisper keeps at most ~220 prompt tokens).
 */
export function buildDomainPrompt(opts: { language: string; players?: readonly string[]; champions?: readonly string[]; maxChars?: number }): string {
  const max = opts.maxChars ?? 600
  const clean = (xs: readonly string[] | undefined) =>
    [...new Set((xs ?? []).map((x) => String(x).replace(/[^\p{L}\p{N} '.-]/gu, '').trim()).filter((x) => x.length >= 2 && x.length <= 24))]
  const fr = opts.language.toLowerCase().startsWith('fr')
  const players = clean(opts.players)
  const champions = clean(opts.champions)
  // One plain sentence, no "Players:" style labels: Whisper echoed labels back as lines of their own.
  const parts = [
    fr ? 'Comm vocale League of Legends en français' : 'League of Legends voice comms',
    players.length ? (fr ? `entre ${players.join(', ')}` : `between ${players.join(', ')}`) : '',
    champions.length ? (fr ? `avec ${champions.join(', ')}` : `with ${champions.join(', ')}`) : '',
  ].filter(Boolean)
  let text = `${parts.join(' ')}. ${LOL_JARGON.join(', ')}.`
  if (text.length > max) text = text.slice(0, max).replace(/[, ]+[^, ]*$/, '') + '.'
  return text
}

/** Phrases Whisper invents on silence, music or noise (subtitle credits seen in its training data). */
const HALLUCINATIONS = [
  // « Sous-titrage Société Radio-Canada » came out 3 times on the 02/12/2026 test clip, on game sounds.
  /sous-titr(es|age)\b/i, /radio-canada/i, /amara\.org/i, /merci d'avoir regardé/i, /abonnez-vous/i,
  /thanks? for watching/i, /subtitles? by/i, /like and subscribe/i, /^\s*\[?(musique|music|applaudissements)\]?\s*$/i,
  /^\s*\*.*\*\s*$/,
]

/** One loop (a word or a short phrase repeated 3+ times in a row) cut back to a single occurrence. */
export function collapseRepeats(text: string): string {
  let t = text
  // Phrases of 1 to 6 words repeated 3 or more times, separated by spaces or punctuation.
  for (let n = 6; n >= 1; n--) {
    const re = new RegExp(`((?:\\S+\\s+){${n - 1}}\\S+?)(?:[\\s,.!?…-]+\\1){2,}`, 'giu')
    t = t.replace(re, '$1')
  }
  return t.replace(/\s{2,}/g, ' ').trim()
}

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

/**
 * The transcript lines kept, in order: each segment's text cleaned, and dropped when empty, only punctuation, a known
 * hallucination, the prompt echoed back, or the same as the previous kept line.
 */
export function cleanSegments(segments: ReadonlyArray<{ start: number; text: string }>, prompt = ''): Array<{ start: number; text: string }> {
  const out: Array<{ start: number; text: string }> = []
  const promptNorm = norm(prompt)
  for (const s of segments) {
    const text = collapseRepeats(String(s.text ?? '').replace(/\s+/g, ' ').trim())
    const n = norm(text)
    if (!n || n.length < 2) continue
    if (HALLUCINATIONS.some((re) => re.test(text))) continue
    // The prompt read back (Whisper sometimes repeats its context on a silent segment).
    if (promptNorm && n.length >= 12 && promptNorm.includes(n)) continue
    const prev = out[out.length - 1]
    if (prev && norm(prev.text) === n) continue
    out.push({ start: s.start, text })
  }
  return out
}
