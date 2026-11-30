# Ascend showcase site — design and build notes

Since 29 November 2026 the site follows the **refonte v2**, direction A « partie annotée »: mockup
`docs/design/refonte-ui/v2/31-site-vitrine.png` (validated by the user), rules in
`docs/design/refonte-ui/DIRECTION.md` (§ V1 to V7 and « Lot 7 ») and `docs/design/CONCLUSION_RECHERCHE_UIUX.md`
(R55 to R59). One home page per language: the promise and the annotated line of a game, how it works in three
steps, what teams get, the access form, the questions. The product pages of the first site are gone; their
addresses answer a 301 to the home page (`public/_redirects`).

## Brief (pinned by the product owner, do not drift)

1. The mockup above is the reference. The top bar has: the brand, three anchors (Comment ça marche, Pour les équipes, FAQ), FR | EN, « Demander l'accès ».
2. Headline « Les trois moments qui t'ont coûté la game. » (the site keeps « game », the app says « partie »); tu everywhere (the legal texts stay as written).
3. Nothing that reads as generated: no gradient, no glow, no shadow, no emoji, no capitals (logo excepted), no fade-up, no vague marketing sentence, no fake testimonial (R58).
4. No claim without proof. A fact still to provide (a link, a measure, a confirmation) is written ‹…› in the copy: it prints as a dashed « to provide » mark and the build refuses it unless run with `--draft`.
5. Riot Games compliance: no Riot logo, no official art, no official rank name, the legal notice on every page. Champion names in text are allowed (publisher, 18 November 2026).
6. The promise is the whole post-game in one tool (DECISIONS 30/11): record, review and take notes, track progress. The annotated line is one feature, in its own section (« Une partie revue »), not in the hero. Until a real capture of the redesigned app exists, it is drawn in HTML and labelled « Exemple » (V-2).
7. One version number: the release the download link points at (`src/release.mjs`), printed once (access section) and in the JSON-LD (S-8).

## Tokens

The app's Or theme, token for token (`src/index.css` `:root`, DIRECTION.md § V2): `--ground #110C07`,
`--surface #1C150C`, `--raised #281F14`, `--rule #392E21`, `--rule-strong #655746`, `--field #877969`,
`--text-low #C0B4A6`, `--text #DBD1C5`, `--text-hi #F3ECE3`, `--accent #F3DE8C` (the active state and the primary
button only), `--on-accent #110C07`, and the glyph colours `--fatale #FF9587`, `--grave #FFB774`, `--win #75D78D`.
The build fails if one of them drifts from the app or if a text/background pair is under 4.5:1.

## Type

| Face | Job |
|---|---|
| Big Shoulders Display 800 | the logo and the `h1`, normal case (decision 29/11, « police mixte ») |
| Sofia Sans Condensed 700 | section titles (`h2`), step numbers |
| Sofia Sans 400 to 700 | everything else, `tnum` on every figure |

Self-hosted in `public/assets/fonts` (the same Sofia Sans files as the app's `src/assets/fonts`), SIL Open Font
License (`SOFIA-SANS-OFL.txt`). No mono, no tracked-out capitals.

## Logo

The mark is "A d'éclats" (chosen on 18 November 2026): a solid A whose top bursts into gold fragments, before
« Ascend » in Big Shoulders in the top bar and the footer (`src/lib/mark.mjs`, the simplified version). Trunk in
`--text-hi`, fragments in `--accent`; never recoloured, never moved apart, no glow. The favicon is the app icon
(`public/favicon.svg`). Masters in the app's `src/assets/brand/`.

## Structure rules

- Radius 6 for surfaces and controls, 4 for small marks; elevation by value (ground → surface → raised); hairlines between sections, no cards.
- The annotated line (V6): time 13 `tnum` `text-low`, glyph 16/700 in its colour, fact 14 `text`, gold cost at the right in `text-hi`; the curve with a zero line and the three glyphs at their times. At 375 px each moment wraps under its time and glyph, the cost under the fact (R55).
- Steps are numbered, without cards. Facts go in a ledger (`dl.ledger`). Questions are a `dl.faq`, answers always visible (R57).
- One primary button per zone. Motion: 100 ms colour and `scale(0.97)` on press, nothing else; reduced motion cuts both.
- The access form (Cyber-approved, `src/pages/shell.mjs`, `client/main.js`, `accessHandler.ts`, `docs/prod/FORMULAIRE_ACCES.md`) is restyled in `layout.css` only: fields, validation, endpoint and CSP are not touched here.

## Media

The previous captures and clips (`public/media`, made by `capture.cjs` / `capture-app.cjs` from `shots*.cjs`)
show the app before the redesign and are no longer used by any page. The next series is captured after the
app's refonte (revue S-1, « À refaire » 1): Or theme, FR for FR pages, cropped on a gesture (the annotated line
first). It then replaces the drawn example in the hero.

## Where things live

```
site/
  build.mjs            the whole build (npm run site:build [-- --draft])
  serve.mjs            local preview with production headers, page addresses and _redirects (npm run site:preview)
  og.cjs               link-preview images, via the repo's Electron (npm run site:og)
  capture*.cjs         captures and clips of the app (see Media)
  site.config.mjs      SITE_URL and the contact address
  worker.ts            host redirects, then the beta access form (accessHandler.ts), then the files
  src/
    copy/fr.mjs|en.mjs every sentence of the site; ‹…› = a fact still to provide
    pages/*.mjs        shell (head, top bar, access section and form, footer), home (+ questions), legal, og card
    legal/*.html       the four legal texts, published as written
    styles/*.css       base (fonts, tokens, type, buttons), layout (the page)
    client/main.js     browser entry: menu, release lookup, access form
    release.mjs        the release the download link points at
  public/              what Cloudflare serves: build output, fonts, favicon, icons
```

## What the build refuses

Run `npm run site:build`; it stops with a list when any of these is true:

- a sentence exists in one language only;
- a ‹…› fact is still to provide (unless `--draft`; never deploy a draft);
- a site token differs from the app's Or theme, or a text/background pair is under 4.5:1;
- the stylesheet contains a gradient, a shadow or a blur;
- a page prints an emoji, an official rank name, a place name from the game's universe, a bracketed placeholder (marketing pages), an unfilled slot, or the French elision glitch `d'trade`;
- a link or an asset reference leads nowhere, an id is duplicated, a page has no single `h1`, or the Riot Games notice is missing;
- an internal link names a `.html` file (Cloudflare would answer it with a redirect);
- a preview page is not marked `noindex`, or a public page is;
- a legal page still prints a bracketed placeholder while the site has a public address;
- the release metadata disagrees with `release/latest.yml` (when that file is present).

## After an app release

1. Copy version, file name, size and sha512 from `release/latest.yml` into `src/release.mjs`.
2. `npm run site:build`, check with `npm run site:preview`, then `cd site && npx wrangler deploy`.

Until then the page still follows the newest release on its own: the browser
asks GitHub once and repoints the link when a newer installer exists.

## Online

Public address: <https://asc3nd.app> (`www.asc3nd.app` redirects to it), set as `SITE_URL` on 19 November 2026; the web app moves to <https://app.asc3nd.app>. The domain is written `asc3nd.app`; the product name stays « Ascend ». The domain and the deploy are wired by the Back-end. Until then the site stays online as a preview at <https://ascend-site.nexusmind-riot-proxy.workers.dev> (Cloudflare worker `ascend-site`, online since 18 November 2026; it was called `nexusmind-site` for its first hours, and that address no longer answers).

The second part of the address, `nexusmind-riot-proxy`, is the workers.dev name of the whole Cloudflare account. The Riot proxy, the web app and the Discord bot live under it, and released versions of the app have those addresses built in, so it is not renamed. An address without it takes a custom domain.

- **Preview or public.** While `SITE_URL` is empty the site is a preview: every page carries a robots `noindex` meta tag and every response an `X-Robots-Tag: noindex` header, so it can be shared by link without being indexed with unfinished legal pages. `robots.txt` still allows the crawl on purpose: a crawler that may not fetch a page never reads its `noindex`.
- **Page addresses.** Cloudflare serves `conditions.html` at `/conditions` and answers `/conditions.html` with a redirect, so links, alternates and the sitemap use the short addresses. `serve.mjs` follows the same rules; `npx wrangler dev` inside `site/` runs Cloudflare's own emulator when in doubt.
- **Deploying.** `npm run site:build`, commit, then `cd site && npx wrangler deploy`. `site/public` is what goes online, so deploy from a clean checkout. `npx wrangler rollback` returns to the previous version.

## Still to do by the publisher

- ~~Open the site to search engines~~: `SITE_URL` is `https://asc3nd.app` since 19 November 2026 (canonical links, `og:url`, absolute preview images, hreflang, sitemap and robots.txt with the sitemap; no more `noindex` except on the 404). Left to the Back-end: attach the domain, redirect `www`, turn on "Always Use HTTPS", deploy.
- The publisher's details are in the four legal texts (`src/legal/*.html`) since 18 November 2026: publisher ExCiiD, Réunion (France), French law, a contact address. They are also in the app's own texts (`src/legal/*.md` at the repo root). A change of contact address is made in both places.
- The legal texts are a version 0.2 that no lawyer has reviewed.
