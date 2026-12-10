/**
 * 10/12/2026 · The coach's recorded review over a League replay (teamRofl, Cyber review « Enregistrement de l'écran
 * entier »): Ascend's own REC bar is hidden under the replay for the whole recording, so a small « ● REC 03:12 » pill
 * stays on top of every window, in the top-right corner of the filmed display. It is click-through, never focused,
 * not in the taskbar, and excluded from the capture itself (setContentProtection: WDA_EXCLUDEFROMCAPTURE on Windows 10
 * 2004+). Its page is a fixed data: URL with no preload and no Node: it only shows a timer.
 */
import { BrowserWindow, screen } from 'electron'

const W = 132
const H = 34
const MARGIN = 14

let win: BrowserWindow | null = null

/** The pill's page: the time recorded (pauses left out), « PAUSE » while paused. */
function pageOf(startedAt: number): string {
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;background:transparent;overflow:hidden;font:600 13px/1 system-ui,'Segoe UI',sans-serif;user-select:none}
.p{box-sizing:border-box;width:${W}px;height:${H}px;border-radius:${H / 2}px;display:flex;align-items:center;gap:8px;padding:0 14px;
background:rgba(16,16,20,.86);color:#fff;border:1px solid rgba(255,255,255,.18)}
.d{width:10px;height:10px;border-radius:50%;background:#e5484d;animation:b 1.2s infinite}
.paused .d{background:#9a9aa3;animation:none}@keyframes b{50%{opacity:.35}}
.t{font-variant-numeric:tabular-nums;letter-spacing:.02em}
</style></head><body><div class="p" id="p"><span class="d"></span><span id="l">REC</span><span class="t" id="t">00:00</span></div><script>
var start=${Math.trunc(startedAt)},paused=0,pausedAt=0;
function f(ms){var s=Math.max(0,Math.floor(ms/1000)),h=Math.floor(s/3600),m=Math.floor(s%3600/60),x=s%60;function z(n){return(n<10?'0':'')+n}return(h?h+':'+z(m):z(m))+':'+z(x)}
function tick(){var now=pausedAt||Date.now();document.getElementById('t').textContent=f(now-start-paused)}
window.setPaused=function(on){var p=document.getElementById('p');if(on&&!pausedAt){pausedAt=Date.now();p.className='p paused';document.getElementById('l').textContent='PAUSE'}
else if(!on&&pausedAt){paused+=Date.now()-pausedAt;pausedAt=0;p.className='p';document.getElementById('l').textContent='REC'}tick()};
setInterval(tick,500);tick();
</script></body></html>`
  return 'data:text/html;charset=utf-8,' + encodeURIComponent(html)
}

/** Shows the pill on the display being filmed (the primary when unknown). Replaces one already shown. */
export function showRecIndicator(displayId: string | null, startedAt: number = Date.now()): void {
  hideRecIndicator()
  const display = screen.getAllDisplays().find((d) => String(d.id) === String(displayId)) ?? screen.getPrimaryDisplay()
  const { x, y, width } = display.bounds
  win = new BrowserWindow({
    x: Math.round(x + width - W - MARGIN), y: Math.round(y + MARGIN), width: W, height: H,
    frame: false, transparent: true, resizable: false, movable: false, minimizable: false, maximizable: false,
    fullscreenable: false, skipTaskbar: true, focusable: false, show: false, hasShadow: false, alwaysOnTop: true,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: true },
  })
  // Above a borderless fullscreen game; not filmed; clicks go through to the replay underneath.
  win.setAlwaysOnTop(true, 'screen-saver')
  win.setContentProtection(true)
  win.setIgnoreMouseEvents(true)
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  win.on('closed', () => { win = null })
  void win.loadURL(pageOf(startedAt)).then(() => win?.showInactive()).catch(() => hideRecIndicator())
}

export function setRecIndicatorPaused(paused: boolean): void {
  if (!win || win.isDestroyed()) return
  void win.webContents.executeJavaScript(`window.setPaused && window.setPaused(${paused ? 'true' : 'false'})`).catch(() => {})
}

export function hideRecIndicator(): void {
  const w = win
  win = null
  if (w && !w.isDestroyed()) w.destroy()
}

export const isRecIndicatorShown = (): boolean => !!win && !win.isDestroyed()
