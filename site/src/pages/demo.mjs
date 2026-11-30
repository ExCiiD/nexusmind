/**
 * « Essaie la démo » (docs/contracts/site-demo.md § 6): the real app, built in demo mode into public/demo/
 * (`npm run demo:build`), opened in place on demand.
 *
 * Nothing of the demo loads with the page: the stage is plain HTML, and the launch control is a link to /demo/
 * (it works without the script, and on small screens it stays a link). client/demo.js turns it into an in-page
 * frame on a wide screen, only after the click, so the site's LCP does not change.
 */
import { esc, tx } from '../lib/html.mjs'
import { demoCopy } from '../copy/demo.mjs'

export function demoSection(lang) {
  const c = demoCopy[lang]
  const T = (s) => tx(s, lang)
  const href = `/demo/?lang=${lang}`
  return `<section class="sec" id="${esc(c.id)}" aria-labelledby="h-demo">
  <div class="wrap">
    <h2 id="h-demo">${T(c.title)}</h2>
    <p class="sec-lead">${T(c.lead)}</p>
    <div class="demo-stage" data-demo data-src="${esc(href)}" data-title="${esc(T(c.frameTitle))}" data-close="${esc(T(c.close))}">
      <div class="demo-face">
        <p class="demo-label">${T(c.label)}</p>
        <dl class="demo-tries">
          ${c.tries.map(([k, v]) => `<div><dt>${T(k)}</dt><dd>${T(v)}</dd></div>`).join('\n          ')}
        </dl>
        <p class="demo-go"><a class="btn btn-primary" href="${esc(href)}" data-demo-launch>${T(c.launch)}</a> <a class="demo-full" href="${esc(href)}" target="_blank" rel="noopener">${T(c.full)}</a></p>
        <p class="demo-note">${T(c.note)}</p>
      </div>
    </div>
  </div>
</section>`
}
