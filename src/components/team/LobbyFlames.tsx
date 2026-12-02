/**
 * The award streak fire of the Lobby cards, « Mix » variant (DECISIONS 30/11; DIRECTION « Lot 9 ter, révision 4 »;
 * prototype docs/design/refonte-ui/v2/flamme-aura/index.html, mixFire()): a low, crisp manga silhouette of sharp
 * irregular tongues with a soft gradient inside the streak tier's own hue, licking the OUTER edge of the award frame.
 *
 * One WebGL2 canvas for the whole Lobby (a browser keeps ~16 WebGL contexts alive, a canvas per card would run out),
 * laid UNDER the cards: the fire stops just inside each frame's outline, so only what reaches past the frame shows,
 * behind the frame art, with the name and badges on top. Each burning card is one draw, scissored to its own ring.
 *  - Which cards: the award frames marked `data-flame-streak` (AwardFrame), their box and outline
 *    read from the page each frame, so the fire follows layout and scroll.
 *  - Growth: the longest active award streak → coverage of the outline (from the top middle down both sides, the whole
 *    loop from 12 weeks) and heat (tongue height, glow); colour: the streak tier (awardFlame.ts).
 *  - Cost: the canvas covers only the visible part of the Lobby (≤ the viewport) at ≤ 1.5 device pixels; nothing runs
 *    while the Lobby is off-screen or the tab hidden. Reduced motion: one still frame, redrawn only when cards move.
 *  - No WebGL2 (or a shader error): no canvas; each card shows a soft static glow instead (FlameGlow, via
 *    useFlameFallback).
 */
import { useEffect, useRef, useState, type RefObject } from 'react'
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

/** The static glow of a burning card without WebGL: the tier's glow around the frame, a little stronger on top. */
export function FlameGlow({ streak }: { streak: number }) {
  const tier = flameTier(streak)
  if (!tier) return null
  const glow = FLAME_PALETTES[tier].glow
  const k = 0.5 + flameHeat(streak) * 0.5
  return (
    <div
      aria-hidden
      data-flame-glow={tier}
      // At the frames' outer edge (the box is the card + 6 %), so the art doesn't cover it.
      className="pointer-events-none absolute inset-[-7%] rounded-xl"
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
  float side = 12. + 9. * uInt, top = (17. + 23. * uInt) * .55;
  float H = m * (up > 0. ? mix(side, top, up) : side * (1. + .45 * up));
  float prof = max(max(tongues(s, 19., 0., 4.5), tongues(s, 11., .37, 6.) * .62), tongues(s, 47., .71, 3.) * 1.35 * step(.6, up));
  float reachH = H * .12 + H * prof * 1.1;
  float f = 1. - d / max(reachH, .001);
  f += (fbm(q * vec2(.12, .07) + vec2(0., t * 3.6)) - .5) * .28 * smoothstep(0., .6, 1. - f);
  f = min(f, (d0 + 6.) / 4.);
  if (m < .002) f = -1.;
  float a = smoothstep(0., max(fwidth(f) * 1.4, .015), f);
  float h = clamp(f, 0., 1.);
  h = pow(h, .85) * (.78 + .22 * uInt);
  float flick = .92 + .08 * noise(vec2(t * 9., 1.));
  vec3 col = ramp(h) * flick;
  float rim = smoothstep(.0, .09, f);
  col = mix(uRamp[1] * .8, col, .55 + .45 * rim);
  float glow = m * exp(-reach / (6. + 6. * uInt)) * (.12 + .12 * uInt) * step(0., d0);
  float emb = 0.;
  {
    float cs = 30.; vec2 g = (p + vec2(0., t * 45.)) / cs; vec2 id = floor(g); vec2 e = (fract(g) - .5) * cs;
    float hs = h2(id + 3.); vec2 off = (vec2(h2(id + 1.7), h2(id + 4.1)) - .5) * cs * .6; off.x += 2. * sin(t * 4. + hs * 6.);
    vec2 ee = e - off; float sz = .8 + .9 * h2(id + 9.);
    float body = smoothstep(sz + .6, sz - .2, length(ee * vec2(1., .55)));
    float zone = m * smoothstep(0., 4., d0) * step(d0, H * 1.6 + 6.);
    emb = body * zone * step(1. - (.025 + .05 * uInt), hs) * (.6 + .4 * sin(t * 18. + hs * 40.));
  }
  vec3 C = col * a * .9 + ramp(.5) * glow * (1. - a) + ramp(.92) * emb;
  float A = clamp(a * .9 + glow * .7 + emb, 0., 1.);
  return vec4(C, A);
}

void main(){
  vec2 pc = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uPx;
  vec2 q = (pc - uC) * uS;
  // Cheap exits before the noise: deep inside the frame, or far past it.
  float d0 = sdRR(q);
  if (d0 < -8. || d0 > 100.) discard;
  o = mixFire(pc * uS, q, uT);
}`

// ── Reading the burning cards from the page ──────────────────────────────────────────────────────────────────────

/** The prototype's units: a 240 px wide card. */
const DESIGN_W = 240
/** How far each card's ring is drawn past its outline, in design px (FLAME_REACH plus margin), and inside it. */
const RING = { x: 45, top: 95, bottom: 40, inside: 10 }
const DEFAULT_OUTLINE = { x0: 1, y0: 1, x1: 99, y1: 99 }
const MAX_DPR = 1.5
const STILL_T = 2.1

interface Burning {
  /** The fire's outline in the canvas, CSS px. */
  x0: number; y0: number; x1: number; y1: number
  /** CSS px → design px. */
  s: number
  streak: number
}

function readCards(root: HTMLElement, canvasTop: number, canvasLeft: number): Burning[] {
  const out: Burning[] = []
  for (const el of root.querySelectorAll<HTMLElement>('[data-award-frame][data-flame-streak]')) {
    const streak = Number(el.dataset.flameStreak)
    if (!(streak >= 1)) continue
    const r = el.getBoundingClientRect()
    if (r.width < 4) continue
    const od = el.dataset.outline?.split(',').map(Number)
    const o = od && od.length === 4 && od.every(Number.isFinite) ? { x0: od[0], y0: od[1], x1: od[2], y1: od[3] } : DEFAULT_OUTLINE
    out.push({
      x0: r.left - canvasLeft + (r.width * o.x0) / 100,
      x1: r.left - canvasLeft + (r.width * o.x1) / 100,
      y0: r.top - canvasTop + (r.height * o.y0) / 100,
      y1: r.top - canvasTop + (r.height * o.y1) / 100,
      // The frame box is the card + 10 % a side.
      s: DESIGN_W / (r.width / 1.2),
      streak,
    })
  }
  return out
}

const hex3 = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)

declare global {
  interface Window {
    /** Harness / captures: a fixed fire time, drawn every frame. */
    __ascendFlameT?: number
    /** Harness: how far each burning card's fire can reach (outline + FLAME_REACH), viewport CSS px, last frame. */
    __ascendFlameRings?: Array<{ left: number; top: number; right: number; bottom: number }>
  }
}

/**
 * The shared fire canvas. Put it as the FIRST child of the positioned element holding the cards (`root`), the cards
 * after it and positioned, so they paint over it.
 */
export function LobbyFlames({ root }: { root: RefObject<HTMLElement | null> }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [failed, setFailed] = useState(() => !flameWebgl())

  useEffect(() => {
    const cv = canvasRef.current
    const host = root.current
    if (!cv || !host || failed) return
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
    gl.enable(gl.SCISSOR_TEST)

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

      // The canvas covers the visible part of the host only.
      const hr = host.getBoundingClientRect()
      const visTop = Math.max(hr.top, 0)
      const visBottom = Math.min(hr.bottom, window.innerHeight)
      if (visBottom <= visTop) return
      const cssW = Math.round(hr.width)
      const cssH = Math.round(visBottom - visTop)
      const top = Math.round(visTop - hr.top)
      const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR)
      const cards = readCards(host, visTop, hr.left)
      const sig = `${cssW}x${cssH}@${top}|${cards.map((c) => `${c.x0.toFixed(1)},${c.y0.toFixed(1)},${c.streak}`).join(';')}`
      if (still && sig === lastSig) return
      lastSig = sig

      if (cv.style.top !== `${top}px`) cv.style.top = `${top}px`
      if (cv.style.height !== `${cssH}px`) cv.style.height = `${cssH}px`
      const pw = Math.round(cssW * dpr)
      const ph = Math.round(cssH * dpr)
      if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph }

      gl.viewport(0, 0, pw, ph)
      gl.disable(gl.SCISSOR_TEST)
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.enable(gl.SCISSOR_TEST)
      gl.uniform2f(U.uRes, pw, ph)
      gl.uniform1f(U.uPx, dpr)
      gl.uniform1f(U.uR, 6)
      gl.uniform1f(U.uT, fixedT ?? (still ? STILL_T : t))
      const rings: NonNullable<Window['__ascendFlameRings']> = []
      for (const c of cards) {
        const tier = flameTier(c.streak)
        if (!tier) continue
        // The ring around this card, in canvas CSS px, then device px (GL's origin is bottom left).
        const l = c.x0 - RING.x / c.s
        const r = c.x1 + RING.x / c.s
        const tp = c.y0 - RING.top / c.s
        const b = c.y1 + RING.bottom / c.s
        rings.push({ left: hr.left + c.x0 - FLAME_REACH.x * DESIGN_W / c.s, right: hr.left + c.x1 + FLAME_REACH.x * DESIGN_W / c.s, top: visTop + c.y0 - FLAME_REACH.top * DESIGN_W / c.s, bottom: visTop + c.y1 + FLAME_REACH.bottom * DESIGN_W / c.s })
        const sx = Math.max(0, Math.floor(l * dpr))
        const sy = Math.max(0, Math.floor((cssH - b) * dpr))
        const sw = Math.min(pw, Math.ceil(r * dpr)) - sx
        const sh = Math.min(ph, Math.ceil((cssH - tp) * dpr)) - sy
        if (sw <= 0 || sh <= 0) continue
        gl.scissor(sx, sy, sw, sh)
        gl.uniform2f(U.uC, (c.x0 + c.x1) / 2, (c.y0 + c.y1) / 2)
        gl.uniform2f(U.uB, ((c.x1 - c.x0) / 2) * c.s, ((c.y1 - c.y0) / 2) * c.s)
        gl.uniform1f(U.uS, c.s)
        gl.uniform1f(U.uCov, flameCoverage(c.streak))
        gl.uniform1f(U.uInt, flameHeat(c.streak))
        gl.uniform3fv(U.uRamp, FLAME_RAMPS[tier].flatMap(hex3))
        gl.drawArrays(gl.TRIANGLES, 0, 3)
      }
      window.__ascendFlameRings = rings
    }
    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      io.disconnect()
      // Not loseContext(): a remount (React's dev double effect) gets the same canvas and context back.
      gl.deleteBuffer(buf)
      gl.deleteProgram(prog)
    }
  }, [root, failed])

  if (failed) return null
  return <canvas ref={canvasRef} aria-hidden data-lobby-flames className="pointer-events-none absolute left-0 w-full" style={{ top: 0, height: 0 }} />
}
