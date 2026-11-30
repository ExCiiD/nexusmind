/**
 * « Essaie la démo » (docs/contracts/site-demo.md § 6). Without this file, or on a screen narrower than the
 * app's layout, « Lancer la démo » is a plain link to /demo/. On a wide screen the click opens the demo in place:
 * the frame is created only then (nothing of the demo loads with the page), rendered at the app's 1440 × 900
 * desktop size and scaled to the section's width.
 */
const WIDE = window.matchMedia('(min-width: 60rem)')
const APP_W = 1440

for (const stage of document.querySelectorAll('[data-demo]')) {
  const launch = stage.querySelector('[data-demo-launch]')
  if (!launch) continue
  let frame = null
  let close = null
  const fit = () => { if (frame) frame.style.transform = `scale(${stage.clientWidth / APP_W})` }
  const ro = 'ResizeObserver' in window ? new ResizeObserver(fit) : null

  const open = () => {
    frame = document.createElement('iframe')
    frame.className = 'demo-frame'
    frame.src = stage.dataset.src
    frame.title = stage.dataset.title
    frame.setAttribute('referrerpolicy', 'no-referrer')
    frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-popups allow-top-navigation-by-user-activation')
    stage.append(frame)
    stage.classList.add('is-live')
    fit()
    ro?.observe(stage)
    close = document.createElement('button')
    close.type = 'button'
    close.className = 'demo-close'
    close.textContent = stage.dataset.close
    close.addEventListener('click', shut)
    stage.after(close)
    frame.focus()
  }
  const shut = () => {
    ro?.disconnect()
    frame?.remove()
    close?.remove()
    frame = close = null
    stage.classList.remove('is-live')
    launch.focus()
  }

  launch.addEventListener('click', (e) => {
    if (!WIDE.matches || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return
    e.preventDefault()
    if (!frame) open()
  })
}
