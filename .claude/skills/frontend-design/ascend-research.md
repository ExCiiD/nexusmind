# Ascend research: art direction notes (project addition)

> Added on 29/11/2026 for Ascend (NexusMind) by the UI/UX research session. Not part of Anthropic's
> upstream skill. Full French report and numbered sources: `docs/design/RECHERCHE_UIUX.md`
> (bracketed numbers point to its § 7). Full condensed rule set: `.claude/skills/impeccable/reference/ascend-research.md`.
> Chosen direction: `docs/design/refonte-ui/DIRECTION.md` (A « partie annotée »).
>
> **Cross-check Claude × Gemini (29/11/2026): `docs/design/CONCLUSION_RECHERCHE_UIUX.md`. It wins
> over this file wherever they differ.** Kept and rejected additions are listed in full in the
> impeccable reference file; the art-direction ones are below.

Use this with the main SKILL.md when giving Ascend (League of Legends improvement app: Electron
desktop, web PWA, showcase site asc3nd.app) a visual identity. The brief's words win: direction A is
decided (Sofia Sans, glyphs ?? ? ?! · !, themes Or / Noir / Marine / Forêt, radar kept).

## The brief in one line
Serious and professional, with esport / tryhard energy, without driving away League players who
want to improve. Every choice is checked against three failure modes: **too corporate** (cold
Linear clone), **too soft** (book-like, sugar-coated), **too gamified** (mobile-game confetti).

## Where the identity comes from (subject's world)
- **The annotated game** (chess.com Game Review is the closest real model): a verdict, a breakdown,
  then moments annotated with a fixed glyph vocabulary and published thresholds [84][116]. The
  metaphor lives in the grammar (glyphs, the annotated line `14:32  Mort isolée, bot  ??  −1 120 g`),
  never in the words: UI copy stays LoL (« game », not « coup »).
- **Esports broadcast identity**, not in-game fantasy: the LoL Esports system (The New Company,
  2021) drops fantasy tropes for a reduced palette led by one colour, a condensed display face and a
  modular grid, positioned as « sports and entertainment » [86]. LEC pairs two contrasting faces
  like boxing posters [87]; MSI 24 (Studio Dumbar) builds motion around one signature element [88].
  Transfer: bold condensed on scores and deltas, one signature motion moment, restraint elsewhere.
- **Riot's own clarity doctrine**: attention matches gameplay importance; saturated colour is
  reserved for what matters most (« Clarity in League », 2021) [62].
- **Tryhard = precision, not neon**: exact numbers, tabular figures, timers to the second, keyboard
  speed. Neon/RGB glow is as much a template as the purple SaaS gradient (opinion, from [46][47]).

## Tells to avoid on this brief (evidence: medium, convergent lists [46][47][48])
- Blue-purple hue band (a dev.to sample put 95 % of AI UI samples near 240°), gradient text, glows.
- Card kit: identical rounded cards with one soft shadow, cards in cards, one-side accent borders.
- Hero metric tiles in rows of 4-5; tracked ALL-CAPS eyebrows; 01/02/03 outside real sequences;
  « A · B · C » meta strings (in Ascend `·` means « anodine » severity, so never as a separator);
  mono on every small label; pill soup; fade-up on every section.
- « Black + one bright accent » is itself a listed default: the Noir theme (#000, #F2F2F2 text,
  white accent) must earn its place: keep it optional, text-hi toward #E0-#E4 (halation), white
  accent on fills only [47][57][59].
- Imitating Riot's Hextech client (gold filigree, ornate frames, look-alike icons) is banned by
  Riot's developer policies, not just a taste issue [93]. Gold stays flat fill + simple rule.

## Type
- One family (Sofia Sans superfamily) with a strict scale; hierarchy from size and weight, not caps.
  Sentence case titles. `tnum` on every compared number, right-aligned [19][47].
- Keep **Sofia Sans Condensed bold on key numbers and scores**: it carries the esport energy that
  sentence-case calm would otherwise lose (audience risk: too soft).
- Dark UI penalises small text more (NN/g) [56]: 14 px minimum for interface text; 13 px only for
  dense tabular numbers at weight 500, APCA-checked [60].

## Spend boldness in one place
- One signature gesture: the annotated line + the game curve with glyphs at moment times.
- One orchestrated motion moment: e.g. the curve drawing itself once at the post-game verdict;
  everything else instant or ≤ 300 ms [18][20].
- Optionally borrow direction B's single last-game score band as the one loud moment on the
  dashboard, so A does not read too intellectual (opinion).

## Direction A nuances from the cross-check (CONCLUSION_RECHERCHE_UIUX.md § 7)
- **The annotation is the grammar of the whole app**, not an icon in the player: the annotated line
  in Review, Mistake Lab and dashboard, plus a **mini-strip of glyphs in every history row**.
- **Or accent vs severity**: #D4A24C (≈ 38°) and `?` #EE9A55 (≈ 28°) are two golden oranges on the
  default theme. The accent never colours a row carrying a glyph; selection = `raised` surface + a
  neutral marker. Graphic measures the OKLCH distance; if too small, shift the severity ramp toward
  red-orange and the accent toward a yellower, less saturated gold.
- **Marine accent**: lavender #A99BFF (≈ 250°) sits in the blue-violet band of generated UIs.
  Replace it with an accent outside 230-290° and distinct from the data blue #6C9BD2 (e.g. a cool
  ivory or very light steel; Graphic picks with contrasts).
- **Forêt**: the win green #74C27A must stand clearly apart from the green grounds.
- **Four themes = one system**: same tokens, ground / surface / raised aligned in OKLCH lightness,
  only the low-chroma ground tint and the accent change. Or stays the default.
- **Coach notebook**: human and automatic notes in the same annotated grammar, discreet author mark.
- **Timeline**: fine ruler graduations; phases Early / Mid / Late in sentence case (no caps labels);
  marker height doubles severity.
- **No mono companion, no caps tags, no top-edge highlights, no hairlines around every block**
  (rejected after cross-check; a rule only separates working zones or dense table rows).

## Severity vocabulary
Source: `docs/design/refonte-ui/DIRECTION.md`, design system v2 § V1. One word, one glyph, one
colour everywhere; « critique » is gone.
- `??` **fatale** (EN blunder), coral red · `?` **grave** (EN mistake), orange · `?!` **moyenne**
  (EN inaccuracy), neutral `text` · `·` **anodine**, `text-low`, detailed view only ·
  `○` **occasion manquée**, hollow ring, a separate category, not a mistake · `!` **bon moment**,
  `win` colour, rare.
- Proposed thresholds (to settle with Engine, then published in the app): ≥ 1 000 g or a major
  objective / 400-999 g or a dragon, Herald, tower / 150-399 g / < 150 g; `!` ≥ 400 g or an objective.
- Timeline marker heights: `??` 12 px, `?` 9 px, `?!` 6 px, `·` 3 px.

## Showcase site specifics
- First screen: what Ascend is, for whom, the real UI (no stock, no illustration), CTA
  « Télécharger pour Windows — gratuit, vX, NN Mo » [118][119]. Headline decided 29/11:
  « Les trois moments qui t'ont coûté la game. »; show the real annotated line cropped to be legible
  at 335 px, ideally clickable.
- The four fears (cheat / Riot, FPS and weight, SmartScreen, price) answered near the CTA **in
  sentences** with verifiable facts and links, never an « A · B · C » chain; a measured figure, not
  « zéro impact FPS ».
- Trust blocks are part of the design, not footers: SmartScreen explained with an annotated capture
  [125]; « Est-ce un cheat ? » citing Riot policy [96]; dated changelog as social proof [130].
- No « AI-powered », no vague claims, no fake testimonials (`site/DESIGN.md` already bans
  gradients, glows and emojis).

## Sources (subset; full list in docs/design/RECHERCHE_UIUX.md § 7)
- [18] Emil Kowalski, You don't need animations — https://emilkowal.ski/ui/you-dont-need-animations
- [19] Vercel Web Interface Guidelines — https://vercel.com/design/guidelines
- [20] NN/g animation duration — https://www.nngroup.com/articles/animation-duration/
- [46] dev.to analysis of AI UI hues (author's sample; size not stated) — see report § 7
- [47] Anthropic frontend-design SKILL.md — https://github.com/anthropics/skills/blob/main/skills/frontend-design/SKILL.md
- [48] Impeccable — https://impeccable.style
- [56] NN/g dark mode — https://www.nngroup.com/articles/dark-mode/
- [57] Level Access, astigmatism — https://www.levelaccess.com/blog/accessibility-for-people-with-astigmatism/
- [59] Material dark theme — https://codelabs.developers.google.com/codelabs/design-material-darktheme/
- [60] APCA in a Nutshell — https://git.apcacontrast.com/documentation/APCA_in_a_Nutshell.html
- [62] Riot, Clarity in League — https://www.leagueoflegends.com/en-gb/news/dev/clarity-in-league/
- [84] chess.com move classification — https://support.chess.com/en/articles/8572705-how-are-moves-classified-what-is-a-blunder-or-brilliant-etc
- [86] LoL Esports identity — https://the-brandidentity.com/project/the-new-companys-energetic-identity-system-for-lol-esports-avoids-typical-fantasy-gaming-tropes
- [88] Studio Dumbar, MSI 24 — https://studiodumbar.com/work/msi-24
- [93] Riot Developer Policies (last updated 29/05/2025) — https://developer.riotgames.com/policies/general
- [96] Riot LoL developer docs (game integrity) — https://developer.riotgames.com/docs/lol
- [118] NN/g scrolling and attention — https://www.nngroup.com/articles/scrolling-and-attention/
- [125] Microsoft SmartScreen reputation — https://learn.microsoft.com/windows/apps/package-and-deploy/smartscreen-reputation
