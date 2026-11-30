# Ascend research reference (project addition)

> Added on 29/11/2026 for Ascend (NexusMind) by the UI/UX research session, for the complete visual
> redesign (direction A « partie annotée »). Not part of upstream impeccable. Full French report with
> every finding, all 67 rules and a numbered source list: `docs/design/RECHERCHE_UIUX.md` (numbers
> in brackets below point to its § 7 Sources). Direction: `docs/design/refonte-ui/DIRECTION.md`.
>
> **Cross-check Claude × Gemini (29/11/2026): `docs/design/CONCLUSION_RECHERCHE_UIUX.md` (rules
> R1-R59). It wins over this file wherever they differ.** The sections « Kept from the Gemini
> cross-check », « Rejected after cross-check » and « Severity vocabulary » at the end of this file
> come from it.

Load this when designing, critiquing, polishing or auditing any Ascend surface (desktop app, web PWA,
showcase site asc3nd.app). It does not replace `craft-floor.md`; it adds what is specific to Ascend.

## Goal and audience test

Goal: make Ascend more attractive and professional **without losing its core audience**: League
players who want to tryhard and improve. Run every choice through this test:

- **Too corporate**: grey, cold Linear clone; energy gone. Fix: keep the energy in the data and the
  type (bold condensed scores, exact deltas, timers to the second).
- **Too soft**: sugar-coated losses, vague praise, book-like « chess journal » mood. Fix: always show
  the exact number; the chess metaphor lives in the grammar (glyphs, annotated line), never in the
  words (« game », not « coup »).
- **Too gamified**: celebrating every click, central streaks, badges for volume. Fix: celebrate only
  rare earned moments; feedback informs.

Evidence tags: **Strong** = peer-reviewed or replicated / official policy; **Medium** = practitioner
studies, convergent case studies; **Opinion** = respected designer writing.

## Rules (condensed)

### Attention and hierarchy
1. One strong signal per screen (one accent hue or one size jump); at most 3-4 emphasised items.
   Strong (pop-out, Treisman & Gelade 1980; Healey) / Opinion (the cap) [1][2][3].
2. Visual weight follows real cost in the game: the 1-2 mistakes that cost the game outweigh 30
   secondary stats (Riot « Clarity in League », 2021). Strong [62][100].
3. Keep the genre's shape (games list, champion page, standard nav). Reduce perceived complexity by
   grouping and alignment, never by removing data. Strong (Tuch 2012: low complexity + high
   prototypicality win first impressions) [8][9].
4. Rank, LP, KDA, CS/min stay in the same place on every screen and version; announce any move
   (Valorant HUD backlash). Medium [65][51].
5. Never dress advice like an ad (gradient box, pulsing badge, right rail). Banner blindness is
   strong [6]. Premium upsell stays far from coaching content.
6. Polish the first screen first (dashboard, post-game): appeal is judged in 17-50 ms (Lindgaard
   2006) and colours credibility of everything else (Fogg 2002). Strong [7][11][14].

### Colour and meaning
7. Saturated colour carries meaning only (win, loss, severity, active state). Strong [62][86].
8. Never colour alone: glyph, letter or word for every state (?? ? ?! · !, V/D). ~1 man in 12 has
   colour-vision deficiency. Strong [109][112].
9. Gold-difference curve: diverging fill around 0, blue (ahead, #6C9BD2) vs orange (behind,
   #EE9A55), not green/red; crisp zero line. Medium [109][114].
10. Max 3-4 colours per chart, rest grey, direct labels over legends, test every palette in
    greyscale. Medium [109].

### Type and numbers
11. All compared numbers: tabular figures, right-aligned, fixed decimals per column, header aligned
    like the column, non-breaking space before units. Medium/Opinion [19][111].
12. Esport energy = a bold condensed face on scores and titles + a sober text face, never neon
    (LoL Esports identity, The New Company 2021). Medium [86][87][88].
13. Sentence-case titles; no tracked-caps eyebrows; no mono on every small label. Medium [47][48].
    Audience risk *too soft*: keep the bold condensed on key numbers.
14. Dark UI: 14 px minimum for interface text; 13 px dense tables only for tabular numbers, weight
    500, APCA-checked. Strong (dark penalty grows as text shrinks, NN/g) / Opinion (threshold) [56][60].

### Speed, motion, sound
15. Budgets: < 0.1 s toggles (optimistic UI), < 1 s navigation with no indicator, skeleton for
    1-10 s, stepped determinate bar beyond, with « leave and come back ». Strong/Medium (Nielsen
    limits; NN/g skeletons) [41][43].
16. Speed and stability are visual quality: the League client is the counter-example players hate
    (Riot « Client Cleanup »). Strong [68][69].
17. No animation on keyboard or very frequent actions (tabs, filters, row open). Opinion [18][17].
18. Durations: ~100 ms feedback, 150-250 ms menus, 200-300 ms panels, ≤ 400 ms long travel; exit
    shorter than entry; transform/opacity only; interruptible. Medium/Opinion [20][18][19].
19. One orchestrated signature moment (e.g. the game curve drawing itself once at the post-game
    verdict). No fade-up per section, no hover animation per card, no pulsing dots. Medium [47][88].
20. Motion only signals real change (game imported, sync done); motion is the most distracting cue
    (Bartram, Ware & Calvert 2003). Strong [4].
21. `prefers-reduced-motion` + an in-app setting (Electron). Strong (WCAG 2.3.3) [21].
22. Sound off by default; at most one short sound for rare celebrations, never on navigation, never
    while LoL is in the foreground (the app runs beside the game's audio and Discord). Medium
    (Microsoft « when in doubt, no sound » [23]; Material [22] known only via summary, its page came
    back empty on 29/11).
23. Celebrate only rare earned moments (promotion, objective met, first review). Medium [16][25].
    Audience risk *too gamified* (over-amplified feedback lowers felt competence, Kao 2024).

### Anti-slop (cross-check with impeccable's own detector)
24. No purple/indigo gradients, gradient text, decorative washes, glows or top-edge highlights;
    neon « gamer » is a template too. **No accent hue in the 230-290° band** (blue-violet, where
    95 % of AI UI samples cluster). Medium [46][47].
25. 4-6 named colours per theme, built in LCH/OKLCH from base + accent + contrast (Linear 2024).
    Strong [49].
26. No card kit (identical soft-shadow cards, cards in cards, one-side accent border), no hero-metric
    tile rows, no 01/02/03 outside real sequences, no « A · B · C » strings (the `·` glyph means
    « anodine » only), no pill soup. Medium [47][48].
27. Icons rare and small, only where they aid recognition (role, champion, status). Strong [50].

### Pro tools and dark theme
28. Chrome recedes (dimmed sidebar, compact tabs); structure is felt, not drawn (Linear 2026).
    Group by space and alignment on the 4 px grid first; a rule (1 px line) only separates working
    zones (player, timeline, side panel) or dense table rows, never as decoration around every
    block. Strong [50]. Audience risk *too corporate*: energy stays in data and type.
29. Stability over novelty: ship the redesign behind a flag with old/new toggle, volunteer cohort
    first (PBE-style). Strong/Medium (Figma UI3: the hover-hidden UI was an unshipped exploration
    judged « too unstable »; muscle memory preserved; Valorant) [49][51][54].
30. Never pure white on pure black; text in tiers (Material ≈ 87/60/38 %). Elevation by lighter
    surface, not shadow; lighter, desaturated accents on dark. Strong [59][57].
31. Contrast checked in APCA as well as WCAG 2.2: body Lc 75 min (90 target), secondary 60,
    disabled 30, dividers 15; aim Lc 80+ for primary text. Lc 45 is APCA's threshold for **large
    headings**, never for small secondary text. Check every severity glyph on every theme and
    surface. Medium (APCA is a WCAG 3 draft; WCAG 2.2 remains the legal floor) [60].

### Charts, tables, dashboards
32. Compare by position or length on a common baseline; no pie, donut, gauge or 3D. Strong
    (Cleveland & McGill 1984; Heer & Bostock 2010) [98][99][100].
33. Every KPI has a comparison: you vs your rank+role, you vs your last 20 games (bullet graph or dot
    pair). Medium [102].
34. Structure: verdict → named breakdown → annotated moments → « see more » raw drawer (Leetify,
    tracker.gg, Mobalytics, chess.com converge). Strong (convergence) [78][80][81][84].
35. Fixed short moment vocabulary with **published thresholds**; severity by impact (gold,
    objectives, win chance), not raw stat gaps; consider a « missed opportunity » label distinct from
    a mistake (chess.com « Miss »). Strong (model) / Opinion (transfer) [84][85].
36. Show n everywhere; dim small-sample values; show the usual range (« CS@10 55-72 ») rather than a
    bare mean or CI bars (Hofman, Goldstein & Hullman, CHI 2020). Strong [107][108].
37. Radar « Empreinte de performance » (kept by decision of 29/11): percentile axes vs same rank and
    role, fixed axis order, 5-8 axes, ≤ 2 polygons, exact values beside as sorted percentile bars,
    nothing before 5-10 games. Never the place to read a value. Opinion/Medium (StatsBomb) [103][105].
38. Tables: sticky header, frozen identifier column, row hover, sort on every numeric column, visible
    active filter, density toggle (compact for staff). Medium [110].
39. Coach view: small multiples (same chart per player, shared axes) + sortable roster table with
    sparklines. Opinion/Medium [106].

### Retention (no dark patterns)
40. Hook the loop to the end of a game (« game finished, review ready »), not to the clock; push
    reminders opt-in, off by default. Strong/Opinion (Lally 2010: missing a day does not break habit)
    [26][27].
41. Short session goal shown « n / N »; real head-start counted and explained, never fake progress.
    Strong (goal gradient, Kivetz 2006; endowed progress, Nunes & Drèze 2006) [29][30].
42. Session summary opens on concrete progress vs the player's own baseline; the setback follows as
    next objective. Medium-Strong (Amabile) [31]. Audience risk *too soft*: keep the exact number.
43. Weekly streaks counting progress actions (reviews, objectives), not logins; one free freeze per
    week; never spotlight a broken streak. Strong (Silverman & Barasch 2023) [33]. Risk *too
    gamified*: keep it discreet.
44. Informative feedback (deltas, per-skill mastery) over volume badges. Strong, disputed
    (Deci, Koestner & Ryan 1999) [36]. Player chooses or edits the objective (SDT autonomy) [28][35].
45. Zero dark patterns: no nagging, no confirmshaming, no false urgency, no paid/ad-gated streak
    repair, no forced signup; leaving, exporting, deleting as easy as joining. Strong (Gray 2018;
    Mathur 2019; FTC 2022) [37][38][39][40].
46. Empty states show system status + one action (« Enregistreur prêt. Joue une ranked… »); never
    « aucune game » while importing. Medium (NN/g) [44].

### Riot constraints (official policy, Strong)
47. Don't imitate Hextech or the Riot client (no gold filigree, look-alike icons). Gold as flat fill
    and simple rule only. [93]
48. Every score is a game performance score, never a rank, MMR or LP prediction; say so on screen. [93]
49. Riot disclaimer visible; splash art as garnish only (small, cropped, behind data); no ads in the
    analysis flow. [93][62]

### Showcase site
50. First screen says what Ascend is and for whom; CTA « Télécharger pour Windows — gratuit, vX, NN Mo »
    top and bottom, web app second. Strong (NN/g: first screen gets 57 % of view time) [118][119].
51. Explain SmartScreen before the click (annotated capture, SHA-256, why not signed yet); add a
    « Est-ce un cheat ? » block citing Riot policy. Strong (Microsoft Learn 2026; Riot docs) [125][96].
52. Verifiable proof: dated changelog, Discord/Reddit/YouTube links, a real maintainer; no fake
    testimonials, no tiny counters. Medium-Strong [122][130]. Real UI captures, no stock, no
    « AI-powered ». LCP ≤ 2.5 s mobile, CLS ≈ 0. Strong/Medium [126][127].

## What this changes in direction A (DIRECTION.md)
- **Confirms**: audit A1-A13 and § 5 removals match the published slop lists; one signature gesture
  (annotated line) and glyph-doubles-colour are well founded; single family + `tnum`; value-based
  elevation; density.
- **Adds**: a motion budget and single orchestrated moment; response-time budgets and skeletons
  shaped like the result; APCA checks in `themes.txt` (priority: `text-low`, 13 px tables);
  published glyph thresholds + « missed opportunity »; n and ranges; retention on screen; sound off;
  feature-flag rollout; shareable game card; coach small multiples; site SmartScreen/cheat blocks.
- **Nuances**: radar framed as above; Noir theme (#F2F2F2 on #000, white accent) is near the
  halation worst case and matches the « black + single bright accent » default: keep as an option,
  text-hi toward #E0-#E4, white accent only on fills; win/loss green/red only with V/D letters;
  `smcp` only on column headers; borrow B's last-game score band as the single strong moment so A
  does not read too intellectual for tryhards.

## Kept from the Gemini cross-check (CONCLUSION_RECHERCHE_UIUX.md)
- **Accent never resembles a severity or win colour, in any theme** (R9). Check the OKLCH distance
  and a greyscale render. On Or, accent #D4A24C and `?` #EE9A55 are both golden oranges: the accent
  never colours a row that carries a glyph; row selection uses the `raised` surface and a neutral
  marker. On Forêt, the win green must stand clear of the green grounds. Medium.
- **Four themes share every token** (type, spacing, radii, severity); only the low-chroma ground
  tint and the accent change; ground / surface / raised aligned in OKLCH lightness across themes (R31).
- **Every number leads to its proof**: clicking a mistake category or a curve peak opens the clips
  at the right timestamp (R40). Opinion, high priority (the best answer to « AI slop »).
- **Mini-strip of annotations in every match-history row**, so a game's mistake signature is read
  before opening it. Opinion.
- **Timeline marker height doubles severity** (`??` tall … `·` short, hideable) on top of glyph and
  colour (R8). Strong (redundant encoding).
- **Keyboard first**: `[` `]` previous / next mistake, severity keys, `Ctrl+K` palette, `kbd`
  keycaps set in Sofia Sans in a small frame; align with the replay player's existing shortcuts
  (P, Shift+P). Medium.
- **Post-game loop under 90 s**: result + session-objective status + the 3 moments clickable at
  their timestamp; deep review one click away, never forced (R45). Medium.
- **Annotated demo game** before the first recorded game, labelled as a demo; only steps really
  done are ticked (account linked, recorder armed), never fake progress (R52). Opinion.
- **Onboarding by action**: 3 visible non-blocking steps, no modal tooltip chains (NN/g: tutorials
  did not improve task performance). Medium.
- **Emil Kowalski details (verified)**: `scale(0.97)` on `:active`; popovers open from their
  trigger (`transform-origin`), from `scale(0.95)` + opacity 0, never `scale(0)`; tooltips skip the
  delay on subsequent hovers; custom ease-out. Medium.
- **Coach notebook**: human and automatic annotations share one grammar, with a discreet author mark.
- **Timeline graduations** (ruler-like ticks) and phases Early / Mid / Late in sentence case.
- **Two densities**: player view short and prioritised; coach view dense, sortable, filterable.
- **Site hero**: answer the four fears (cheat / Riot, FPS and weight, SmartScreen, price) near the
  CTA **in sentences** with verifiable facts and links; a measured figure instead of « zéro impact
  FPS »; « Respecte la politique développeur de Riot (lien) » instead of « conforme Riot ».

## Rejected after cross-check (do not reintroduce)
- A monospace companion font (JetBrains / IBM Plex Mono) for timestamps, `kbd` or glyphs: use Sofia
  Sans `tnum`.
- Tight ALL-CAPS Sofia Sans Condensed for tags or metadata, and `EARLY 0–14m`-style caps labels.
- Micro-sounds (capture, objective, jumping to a `??`): no source; sound stays off.
- Top-edge 1 px highlight on buttons and modals: not in the cited Linear / Raycast sources.
- Changing the default theme away from Or (user decision); fix the accent collision instead.
- Hairlines drawn around every block as structure.
- « A · B · C » fact chains in the site hero; « zéro impact FPS » or « conforme Riot » without a
  measurement or a link.
- Spaces switcher Solo / Équipe à la Arc: not a rule, test only (muscle-memory risk).

## Severity vocabulary (single list for the whole app)
Source: `docs/design/refonte-ui/DIRECTION.md`, design system v2 § V1 (Graphic, 29/11). Same word,
glyph and colour in the player, Review, Mistake Lab, dashboard, player sheet and site. The word
« critique » is gone (it meant `?` in one place and `??` in another).

| Glyph | FR word | EN word | Stored value | Colour | Proposed threshold (cost in the game) |
|---|---|---|---|---|---|
| `??` | fatale | blunder | `severity = 3` | `fatale` (coral red) | ≥ 1 000 g equivalent, or a major objective lost (Baron, Soul, inhibitor) |
| `?` | grave | mistake | `severity = 2` | `grave` (orange) | 400-999 g, or a dragon, Herald or tower |
| `?!` | moyenne | inaccuracy | `severity = 1` | `text` (neutral) | 150-399 g |
| `·` | anodine | — | detection only | `text-low` | < 150 g; shown in detailed view only |
| `○` | occasion manquée | — | separate category, not a severity | `text`, hollow ring | what was not done (free objective not taken, possible kill left); not counted as a mistake |
| `!` | bon moment | — | positive | `win` | rare: a moment that gained ≥ 400 g, or an objective |

- Thresholds are a **proposal to settle with Engine**; once fixed they are published in the app
  (Mistake Lab header tooltip and help page) (R39).
- Manual tag: the player picks the severity; thresholds are shown as help under the choice.
- The glyph always doubles the colour; the word stays in the tooltip and for screen readers. On a
  timeline the marker height doubles severity too: `??` 12 px, `?` 9 px, `?!` 6 px, `·` 3 px (R8).
- In code, `SEVERITY_GLYPH` (`src/components/Recording/annotation.ts`) does not change; only the
  words (« Mineure / Standard / Critique » → « moyenne / grave / fatale ») and the colours change.

## Sources (key ones; full list in docs/design/RECHERCHE_UIUX.md § 7)
- [1] Treisman & Gelade 1980 / Healey, preattentive processing. [4] Bartram, Ware & Calvert 2003, moticons.
- [7] Lindgaard et al. 2006, 50 ms first impressions. [8] Tuch et al. 2012, complexity & prototypicality.
- [18] Emil Kowalski, You don't need animations — https://emilkowal.ski/ui/you-dont-need-animations
- [19] Vercel Web Interface Guidelines — https://vercel.com/design/guidelines
- [20] NN/g, Animation duration — https://www.nngroup.com/articles/animation-duration/
- [22] Material, Applying sound to UI — https://m2.material.io/design/sound/applying-sound-to-ui.html
- [29] Kivetz, Urminsky & Zheng 2006 — https://business.columbia.edu/sites/default/files-efs/pubfiles/1200/goalgradient.pdf
- [33] Silverman & Barasch 2023, broken streaks — https://www.colorado.edu/business/news/2023/04/20/research-streaks-marketing-tech-barasch
- [37] Gray et al. CHI 2018, dark patterns — https://par.nsf.gov/servlets/purl/10057203
- [41] Nielsen, response-time limits — https://www.nngroup.com/videos/3-response-time-limits-interaction-design/
- [43] NN/g skeleton screens — https://nngroup.com/articles/skeleton-screens/ · [44] NN/g empty states — https://nngroup.com/articles/empty-state-interface-design
- [47] Anthropic frontend-design SKILL.md — https://github.com/anthropics/skills/blob/main/skills/frontend-design/SKILL.md
- [48] Impeccable — https://impeccable.style
- [49] Linear 2024 redesign — https://linear.app/now/how-we-redesigned-the-linear-ui · [50] Linear 2026 refresh — https://linear.app/now/behind-the-latest-design-refresh
- [56] NN/g dark vs light mode — https://www.nngroup.com/articles/dark-mode/
- [59] Material dark theme — https://codelabs.developers.google.com/codelabs/design-material-darktheme/
- [60] APCA in a Nutshell — https://git.apcacontrast.com/documentation/APCA_in_a_Nutshell.html
- [62] Riot, Clarity in League (2021) — https://www.leagueoflegends.com/en-gb/news/dev/clarity-in-league/
- [68] Riot, Client Cleanup — https://leagueoflegends.com/en-gb/news/dev/client-cleanup-progress-setbacks-discoveries
- [84] chess.com move classification — https://support.chess.com/en/articles/8572705-how-are-moves-classified-what-is-a-blunder-or-brilliant-etc
- [86] LoL Esports identity (The New Company) — https://the-brandidentity.com/project/the-new-companys-energetic-identity-system-for-lol-esports-avoids-typical-fantasy-gaming-tropes
- [93] Riot Developer Policies (last updated 29/05/2025) — https://developer.riotgames.com/policies/general
- [98] Cleveland & McGill 1984 — https://doi.org/10.1080/01621459.1984.10478080
- [100] NN/g dashboards & preattentive — https://www.nngroup.com/articles/dashboards-preattentive/
- [105] StatsBomb, Revisiting radars — https://blogarchive.statsbomb.com/articles/soccer/revisiting-radars/
- [107] Hofman, Goldstein & Hullman CHI 2020 — https://www.hullmanlab.northwestern.edu/paper/2020/02/01/visualizing-inferential-uncertainty.html
- [109] Datawrapper, colorblindness — https://www.datawrapper.de/blog/colorblindness-part2
- [110] NN/g data tables — https://www.nngroup.com/articles/data-tables/
- [118] NN/g scrolling and attention — https://www.nngroup.com/articles/scrolling-and-attention/
- [125] Microsoft SmartScreen reputation — https://learn.microsoft.com/windows/apps/package-and-deploy/smartscreen-reputation
