/**
 * The award streak fire of the Lobby cards, « Mix » variant (DECISIONS 30/11; DIRECTION « Lot 9 ter, révision 4 »;
 * prototype docs/design/refonte-ui/v2/flamme-aura/index.html, mixFire()): a low, crisp manga silhouette of sharp
 * irregular tongues with a soft gradient inside the streak tier's own hue, licking the OUTER edge of the award frame.
 *
 * One WebGL2 context for the whole Lobby (a browser keeps ~16 alive, a context per card would run out), off-screen: each
 * burning card's fire is drawn there, then copied into the card's own 2D canvas (FlameAura), which sits INSIDE the
 * card's tilted element, behind its face and frame (the user, 04/12: the aura follows every move of the card — hover
 * tilt, translation, scale — and hugs the card's edges, whatever the frame; wings and crowns paint over it).
 *  - Which cards: the FlameAura canvases; their layout size (untransformed) gives the card's box in them.
 *  - Growth: the longest active award streak → coverage of the outline (from the top middle down both sides, the whole
 *    loop from 12 weeks) and heat (tongue height, glow); colour: the streak tier (awardFlame.ts).
 *  - Cost: the canvas covers only the visible part of the Lobby (≤ the viewport) at ≤ 1.5 device pixels; nothing runs
 *    while the Lobby is off-screen or the tab hidden. Reduced motion: one still frame, redrawn only when cards move.
 *  - No WebGL2 (or a shader error): no canvas; each card shows a soft static glow instead (FlameGlow, via
 *    useFlameFallback).
 */
import { useEffect, useState, type RefObject } from 'react'
import { FLAME_PALETTES, FLAME_RAMPS, FLAME_REACH, flameCoverage, flameHeat, flameTier } from '@/lib/awardFlame'

// ── Fallback state, shared with the cards ─────────────────────────────────────────────────────────────────────────

let webglState: 'unknown' | 'ok' | 'failed' = 'unknown'
const FALLBACK_EVENT = 'ascend-flame-fallback'

/** WebGL2 available (checked once, on a throwaway context released at once). */
export function flameWebgl(): boolean {
  if (webglState !== 'unknown') return webglState === 'ok'
  try {
    const gl = document.createElement('canvas').getContext('webgl2')
    webglState = gl ? 'ok' : 'failed'
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
  } catch {
    webglState = 'failed'
  }
  return webglState === 'ok'
}

function markFailed() {
  webglState = 'failed'
  window.dispatchEvent(new Event(FALLBACK_EVENT))
}

// ── « Afficher l'aura d'équipe » (DECISIONS 05/12): the viewer's own switch, on this device, on by default ──────────

const AURA_KEY = 'ascend_team_aura_shown'
const AURA_EVENT = 'ascend-team-aura-shown'
function loadAuraShown(): boolean {
  try { return localStorage.getItem(AURA_KEY) !== '0' } catch { return true }
}
/** Whether this viewer shows the team aura, and its setter (every card follows at once). */
export function useTeamAuraShown(): [boolean, (on: boolean) => void] {
  const [shown, setShown] = useState(loadAuraShown)
  useEffect(() => {
    const on = () => setShown(loadAuraShown())
    window.addEventListener(AURA_EVENT, on)
    return () => window.removeEventListener(AURA_EVENT, on)
  }, [])
  const set = (v: boolean) => {
    try { localStorage.setItem(AURA_KEY, v ? '1' : '0') } catch { /* private mode: until the app closes */ }
    window.dispatchEvent(new Event(AURA_EVENT))
  }
  return [shown, set]
}

/** True when the cards must draw their static glow instead of the shared fire. */
export function useFlameFallback(): boolean {
  const [fallback, setFallback] = useState(() => typeof document !== 'undefined' && !flameWebgl())
  useEffect(() => {
    const on = () => setFallback(true)
    window.addEventListener(FALLBACK_EVENT, on)
    return () => window.removeEventListener(FALLBACK_EVENT, on)
  }, [])
  return fallback
}

/** The static glow of a burning card without WebGL: the tier's glow around the card's edges, a little stronger on top. */
export function FlameGlow({ streak }: { streak: number }) {
  const tier = flameTier(streak)
  if (!tier) return null
  const glow = FLAME_PALETTES[tier].glow
  const k = 0.5 + flameHeat(streak) * 0.5
  return (
    <div
      aria-hidden
      data-flame-glow={tier}
      // On the card's box (the user, 04/12: the aura hugs the card, whatever its frame), behind the card and its frame.
      className="pointer-events-none absolute inset-0 rounded-xl"
      style={{ boxShadow: `0 -${Math.round(14 * k)}px ${Math.round(30 * k)}px ${Math.round(6 * k)}px ${glow}, 0 0 ${Math.round(22 * k)}px ${Math.round(5 * k)}px ${glow}` }}
    />
  )
}

// ── The shader (mixFire of the prototype; units are the prototype's px for a 240 px card, `uS` converts) ──────────

const VS = `#version 300 es
in vec2 a; void main(){ gl_Position = vec4(a, 0., 1.); }`

const FS = `#version 300 es
precision highp float;
out vec4 o;
uniform vec2 uRes; uniform float uPx;
uniform vec2 uC, uB; uniform float uR, uS;
uniform float uT, uCov, uInt;
uniform vec3 uRamp[5];

float h1(float n){ return fract(sin(n * 127.1) * 43758.5453); }
float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3. - 2.*f);
  return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + 1.), f.x), f.y); }
float fbm(vec2 p){ float v = 0., a = .5; for (int i = 0; i < 5; i++){ v += a * noise(p); p = p * 2.02 + 17.; a *= .5; } return v; }
float sdRR(vec2 q){ vec2 d = abs(q) - uB + uR; return length(max(d, 0.)) + min(max(d.x, d.y), 0.) - uR; }
vec3 ramp(float h){ h = clamp(h, 0., 1.) * 4.; int i = int(min(floor(h), 3.)); return mix(uRamp[i], uRamp[i + 1], smoothstep(0., 1., h - float(i))); }

float perim(vec2 q, out float L){
  float bx = uB.x - uR, by = uB.y - uR, r = uR, A = r * 1.5707963;
  float S1 = bx, S2 = S1 + A, S3 = S2 + 2.*by, S4 = S3 + A, S5 = S4 + 2.*bx, S6 = S5 + A, S7 = S6 + 2.*by, S8 = S7 + A; L = S8 + bx;
  bool R = q.x > bx, Lf = q.x < -bx, D = q.y > by, U = q.y < -by;
  if (!(R || Lf || D || U)) { float ex = bx - abs(q.x), ey = by - abs(q.y);
    if (ex < ey) { if (q.x > 0.) R = true; else Lf = true; } else { if (q.y > 0.) D = true; else U = true; } }
  if (R && U) return S1 + r * (atan(q.y + by, q.x - bx) + 1.5707963);
  if (R && D) return S3 + r * atan(q.y - by, q.x - bx);
  if (Lf && D) return S5 + r * (atan(q.y - by, q.x + bx) - 1.5707963);
  if (Lf && U) { float a = atan(q.y + by, q.x + bx); if (a > 0.) a -= 6.2831853; return S7 + r * (a + 3.14159265); }
  if (U) return q.x >= 0. ? q.x : S8 + (q.x + bx);
  if (R) return S2 + (q.y + by);
  if (D) return S4 + (bx - q.x);
  return S6 + (by - q.y);
}
float tongues(float s, float sp, float seed, float spd){
  float k = s / sp + seed, id = floor(k), f = fract(k);
  float tri = 1. - abs(f - .5) * 2.;
  float hgt = .3 + .7 * h1(id + seed * 7.);
  hgt *= .65 + .35 * sin(uT * spd * (1. + h1(id) * .8) + h1(id + 3.) * 6.2831);
  return pow(tri, 1.6) * hgt;
}

vec4 mixFire(vec2 p, vec2 q, float t){
  float d0 = sdRR(q);
  float reach = max(d0, 0.);
  vec2 w = vec2(fbm(q * .05 + vec2(0., t * 1.8)), fbm(q * .05 + vec2(5.2, t * 1.8 + 3.))) - .5;
  vec2 qw = q + w * vec2(7., 3.) * (.2 + min(reach, 30.) / 14.);
  vec2 qs = qw + vec2(0., .45 * max(sdRR(qw), 0.));
  float d = sdRR(qs);
  float L; float s = perim(qs, L);
  float u = min(s, L - s) / (L * .5);
  float tw = min(.12, uCov * .7); float m = 1. - smoothstep(uCov - tw, uCov, u);
  vec2 c = clamp(qs, -(uB - uR), uB - uR); vec2 n = normalize(qs - c + 1e-4);
  float up = -n.y;
  float side = 15. + 10. * uInt, top = (17. + 23. * uInt) * .55;
  float H = m * (up > 0. ? mix(side, top, up) : side * (1. + .45 * up));
  float prof = max(max(tongues(s, 19., 0., 4.5), tongues(s, 11., .37, 6.) * .62), tongues(s, 47., .71, 3.) * 1.35 * step(.6, up));
  float reachH = H * .12 + H * prof * 1.1;
  float f = 1. - d / max(reachH, .001);
  f += (fbm(q * vec2(.12, .07) + vec2(0., t * 3.6)) - .5) * .28 * smoothstep(0., .6, 1. - f);
  // The base reaches 28 design px INSIDE the card's box: where a frame's rails curve inward (the triple's sides and
  // bottom), the fire still meets the painted frame; the card's face and its frame cover the rest (the user, 04/12).
  f = min(f, (d0 + 28.) / 4.);
  if (m < .002) f = -1.;
  float a = smoothstep(0., max(fwidth(f) * 1.4, .015), f);
  float h = clamp(f, 0., 1.);
  // The body never darker than the tier's mid tone (the user, 04/12: the sides read black on the dark ground).
  h = .42 + .3 * pow(h, .6) + .08 * uInt;
  // Inside the card's box (the hollows of inward-curving rails) the base keeps the tier's mid tone, not its white-hot one.
  h = mix(.5, h, smoothstep(-10., 0., d0));
  float flick = .92 + .08 * noise(vec2(t * 9., 1.));
  vec3 col = ramp(h) * flick;
  float rim = smoothstep(.0, .09, f);
  col = mix(uRamp[2] * .85, col, .55 + .45 * rim);
  float glow = m * exp(-reach / (15. + 8. * uInt)) * (.62 + .25 * uInt) * step(0., d0)
    * (1. - smoothstep(24., 40., reach)); // faded out before the canvas's edge (RING: 40 below, 45 on the sides)
  float emb = 0.;
  {
    float cs = 30.; vec2 g = (p + vec2(0., t * 45.)) / cs; vec2 id = floor(g); vec2 e = (fract(g) - .5) * cs;
    float hs = h2(id + 3.); vec2 off = (vec2(h2(id + 1.7), h2(id + 4.1)) - .5) * cs * .6; off.x += 2. * sin(t * 4. + hs * 6.);
    vec2 ee = e - off; float sz = .8 + .9 * h2(id + 9.);
    float body = smoothstep(sz + .6, sz - .2, length(ee * vec2(1., .55)));
    float zone = m * smoothstep(0., 4., d0) * step(d0, H * 1.6 + 6.);
    emb = body * zone * step(1. - (.025 + .05 * uInt), hs) * (.6 + .4 * sin(t * 18. + hs * 40.));
  }
  vec3 C = col * a * .9 + ramp(.6) * glow * (1. - a) + ramp(.92) * emb;
  float A = clamp(a * .9 + glow * .7 + emb, 0., 1.);
  return vec4(C, A);
}

void main(){
  vec2 pc = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uPx;
  vec2 q = (pc - uC) * uS;
  // Cheap exits before the noise: deep inside the frame, or far past it.
  float d0 = sdRR(q);
  if (d0 < -32. || d0 > 100.) discard;
  o = mixFire(pc * uS, q, uT);
}`

// ── The burning cards' own canvases ─────────────────────────────────────────────────────────────────────────────

/** The prototype's units: a 240 px wide card. */
const DESIGN_W = 240
/** How far each card's canvas reaches past the card, in design px (FLAME_REACH plus margin). */
const RING = { x: 45, top: 95, bottom: 40 }
const MAX_DPR = 1.5
const STILL_T = 2.1
const K = 100 / DESIGN_W // design px → cqw (the card is 100 cqw wide)

/**
 * The fire of one burning card (the user, 04/12: the aura moves exactly with the card — tilt, translation, scale — and
 * hugs its edges whatever the frame): a canvas around the CARD's box, put inside the card's tilted element (TiltCard's
 * `behind`), so every transform of the card carries it; the frame and its wings paint over it. LobbyFlames draws into it.
 */
export function FlameAura({ streak }: { streak: number }) {
  if (!flameTier(streak)) return null
  return (
    <canvas
      aria-hidden
      data-flame-aura={streak}
      className="pointer-events-none absolute"
      style={{ left: `${-RING.x * K}cqw`, top: `${-RING.top * K}cqw`, width: `${100 + 2 * RING.x * K}cqw`, height: `${175 + (RING.top + RING.bottom) * K}cqw` }}
    />
  )
}

interface Burning {
  el: HTMLCanvasElement
  /** The canvas's layout size (untransformed), CSS px; the card's box in it. */
  w: number; h: number
  x0: number; y0: number; x1: number; y1: number
  /** CSS px → design px. */
  s: number
  streak: number
}

function readCards(root: HTMLElement): Burning[] {
  const out: Burning[] = []
  for (const el of root.querySelectorAll<HTMLCanvasElement>('canvas[data-flame-aura]')) {
    const streak = Number(el.dataset.flameAura)
    const w = el.offsetWidth, h = el.offsetHeight
    if (!(streak >= 1) || w < 8) continue
    const r = el.getBoundingClientRect()
    if (r.bottom < 0 || r.top > window.innerHeight || r.right < 0 || r.left > window.innerWidth) continue
    const cardW = w / (1 + (2 * RING.x) / DESIGN_W)
    const s = DESIGN_W / cardW
    const x0 = RING.x / s, y0 = RING.top / s
    out.push({ el, w, h, x0, y0, x1: x0 + cardW, y1: y0 + cardW * 1.75, s, streak })
  }
  return out
}

const hex3 = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)

declare global {
  interface Window {
    /** Harness / captures: a simulated team aura tier (0..6), over teamAuraLevel (useTeamAuraTier). */
    __ascendAuraTier?: number
    /** Harness / captures: a fixed fire time, drawn every frame. */
    __ascendFlameT?: number
    /** Harness: how far each burning card's fire can reach (card + FLAME_REACH), viewport CSS px, last frame (untilted). */
    __ascendFlameRings?: Array<{ left: number; top: number; right: number; bottom: number }>
  }
}

/**
 * The Lobby's fire: ONE WebGL context (a browser keeps ~16 alive), off-screen, that draws each burning card's fire and
 * copies it into that card's own canvas (FlameAura), which sits in the card's tilted element. Put it anywhere in the
 * element holding the cards (`root`); it renders nothing itself.
 */
export function LobbyFlames({ root }: { root: RefObject<HTMLElement | null> }) {
  const [failed, setFailed] = useState(() => !flameWebgl())

  useEffect(() => {
    const host = root.current
    if (!host || failed) return
    const cv = document.createElement('canvas')
    const gl = cv.getContext('webgl2', { premultipliedAlpha: true, antialias: false, alpha: true })
    if (!gl) { markFailed(); setFailed(true); return }
    let prog: WebGLProgram
    try {
      const sh = (type: number, src: string) => {
        const s = gl.createShader(type)!
        gl.shaderSource(s, src)
        gl.compileShader(s)
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader')
        return s
      }
      prog = gl.createProgram()!
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS))
      gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS))
      gl.linkProgram(prog)
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) ?? 'link')
    } catch (e) {
      console.warn('[LobbyFlames] shader failed, static glow instead', e)
      markFailed(); setFailed(true); return
    }
    gl.useProgram(prog)
    const buf = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buf)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    const loc = gl.getAttribLocation(prog, 'a')
    gl.enableVertexAttribArray(loc)
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)
    const U = Object.fromEntries(['uRes', 'uPx', 'uC', 'uB', 'uR', 'uS', 'uT', 'uCov', 'uInt', 'uRamp'].map((n) => [n, gl.getUniformLocation(prog, n)]))
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    let onScreen = true
    const io = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting }, { rootMargin: '120px' })
    io.observe(host)
    let raf = 0
    let t = 0
    let last = performance.now()
    let lastSig = ''

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame)
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      if (!onScreen || document.hidden) return
      const fixedT = window.__ascendFlameT
      const still = reduced.matches && fixedT === undefined
      if (!still) t += dt
      const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR)
      const cards = readCards(host)
      const sig = `${dpr}|${cards.map((c) => `${c.w}x${c.h},${c.streak}`).join(';')}`
      if (still && sig === lastSig) return
      lastSig = sig
      // The GL canvas as large as the largest card canvas; each card drawn in its bottom-left corner, then copied.
      const pws = cards.map((c) => Math.round(c.w * dpr)), phs = cards.map((c) => Math.round(c.h * dpr))
      const gw = Math.max(1, ...pws), gh = Math.max(1, ...phs)
      if (cv.width !== gw || cv.height !== gh) { cv.width = gw; cv.height = gh }
      gl.uniform1f(U.uPx, dpr)
      gl.uniform1f(U.uR, 6)
      gl.uniform1f(U.uT, fixedT ?? (still ? STILL_T : t))
      const rings: NonNullable<Window['__ascendFlameRings']> = []
      cards.forEach((c, k) => {
        const tier = flameTier(c.streak)
        if (!tier) return
        const pw = pws[k], ph = phs[k]
        gl.viewport(0, 0, pw, ph)
        gl.clearColor(0, 0, 0, 0)
        gl.clear(gl.COLOR_BUFFER_BIT)
        gl.uniform2f(U.uRes, pw, ph)
        gl.uniform2f(U.uC, (c.x0 + c.x1) / 2, (c.y0 + c.y1) / 2)
        gl.uniform2f(U.uB, ((c.x1 - c.x0) / 2) * c.s, ((c.y1 - c.y0) / 2) * c.s)
        gl.uniform1f(U.uS, c.s)
        // The whole loop at every tier (flameCoverage, decision 04/12); the streak sets the heat and the colour.
        gl.uniform1f(U.uCov, flameCoverage(c.streak))
        gl.uniform1f(U.uInt, flameHeat(c.streak))
        gl.uniform3fv(U.uRamp, FLAME_RAMPS[tier].flatMap(hex3))
        gl.drawArrays(gl.TRIANGLES, 0, 3)
        if (c.el.width !== pw || c.el.height !== ph) { c.el.width = pw; c.el.height = ph }
        const ctx = c.el.getContext('2d')
        if (!ctx) return
        ctx.clearRect(0, 0, pw, ph)
        ctx.drawImage(cv, 0, gh - ph, pw, ph, 0, 0, pw, ph)
        const r = c.el.getBoundingClientRect()
        const cw = c.x1 - c.x0
        rings.push({ left: r.left + c.x0 - FLAME_REACH.x * cw, right: r.left + c.x1 + FLAME_REACH.x * cw, top: r.top + c.y0 - FLAME_REACH.top * cw, bottom: r.top + c.y1 + FLAME_REACH.bottom * cw })
      })
      window.__ascendFlameRings = rings
    }
    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      io.disconnect()
      gl.deleteBuffer(buf)
      gl.deleteProgram(prog)
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    }
  }, [root, failed])

  return null
}
