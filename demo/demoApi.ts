/**
 * Site demo: window.api in memory (docs/contracts/site-demo.md § 1-3).
 *
 * The harness mocks (.harness/*) already answer every screen; they are loaded as they are, their real names
 * rewritten at build time (names.mjs), then the demo story (story.ts) is laid over them. Writes stay in memory and
 * are gone on reload. Calls that need the desktop (record, open a folder, YouTube, updates, sign out) do nothing.
 */
import '../.harness/mockApi'
import '../.harness/scoutMock'
import '../.harness/recordPlayerMock'
import '../.harness/lot3Mock'
import { applyStory } from './story'

const mock = (window as any).__mock as Record<string, any>
applyStory(mock)

// The record player plays the harness's 35 KB dark clip: the recordings are not part of the demo.
const CLIP = import.meta.env.BASE_URL + 'sample-record.mp4'
const toClip = (v: unknown) => (typeof v === 'string' && (v.startsWith('nxm:') || /^\/(sample-record|moved-file)\.mp4$/.test(v)) ? CLIP : v)
const mediaSrc = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'src')!
Object.defineProperty(HTMLMediaElement.prototype, 'src', {
  ...mediaSrc,
  set(v: string) { mediaSrc.set!.call(this, toClip(v)) },
})
const setAttr = Element.prototype.setAttribute
Element.prototype.setAttribute = function (name: string, value: string) {
  return setAttr.call(this, name, name === 'src' && this instanceof HTMLMediaElement ? String(toClip(value)) : value)
}

/** Desktop-only actions: accepted, no effect. */
const NO_EFFECT = /^(start|stop|pause|resume)(Recording|Capture)|^open(Path|Folder|External|Recording|Logs)|^reveal|^showItem|^youtube(Upload|Connect|Disconnect)|^checkForUpdates|^installUpdate|^quitAndInstall|^cloudSignOut|^signOut|^restart|^relaunch|^export|^import/

/**
 * Riot IDs built at run time (a sample's `guest('Talon', '7781')`, a template « `${name}#${tag}` ») escape the
 * build-time rewrite: every answer goes through this pass, so each tag line is DEMO and no real account is named.
 */
const RIOT_ID = /([A-Za-zÀ-ÿ0-9][A-Za-zÀ-ÿ0-9 ]{0,22})#([A-Za-z0-9]{3,5})(?![A-Za-z0-9])/g
function fictional(v: any, depth = 0): any {
  if (typeof v === 'string') return v.includes('#') ? v.replace(RIOT_ID, '$1#DEMO') : v
  if (depth > 12 || v === null || typeof v !== 'object') return v
  if (Array.isArray(v)) return v.map((x) => fictional(x, depth + 1))
  if (Object.getPrototypeOf(v) !== Object.prototype) return v
  const out: Record<string, any> = {}
  for (const [k, x] of Object.entries(v)) out[k] = (k === 'tagLine' || k === 'tag_line') && typeof x === 'string' && x ? 'DEMO' : fictional(x, depth + 1)
  return out
}

const base = (window as any).api
;(window as any).api = new Proxy(base, {
  get(target, name: string) {
    if (typeof name === 'string' && NO_EFFECT.test(name)) return () => Promise.resolve(null)
    const f = target[name]
    if (typeof f !== 'function' || /^on[A-Z]/.test(name)) return f
    return (...args: any[]) => Promise.resolve(f(...args)).then((r) => fictional(r))
  },
})

export {}
