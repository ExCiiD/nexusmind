# Ascend research: UX numbers, data viz and states (project addition)

> Added on 29/11/2026 for Ascend (NexusMind) by the UI/UX research session. Not part of upstream
> ui-ux-pro-max. Full French report with numbered sources: `docs/design/RECHERCHE_UIUX.md`
> (bracketed numbers point to its § 7). Full condensed rule set:
> `.claude/skills/impeccable/reference/ascend-research.md`. Direction: `docs/design/refonte-ui/DIRECTION.md`.
>
> **Cross-check Claude × Gemini (29/11/2026): `docs/design/CONCLUSION_RECHERCHE_UIUX.md`. It wins
> over this file wherever they differ.** Kept and rejected additions are listed in full in the
> impeccable reference file; the values are below.

When the search scripts return generic recommendations for an Ascend surface, these project values
take precedence. Evidence: **S** strong, **M** medium, **O** opinion. Audience check for every rule:
fits League tryhards, or risks being too corporate / too soft / too gamified.

## Timing and loading
| Case | Value | Evidence |
|---|---|---|
| Toggle, check, select | < 100 ms, optimistic UI | S (Nielsen limits) [41] |
| Navigation | < 1 s, no indicator | S [41][43] |
| Load 1-10 s | skeleton with the result's layout, shown after ~150-300 ms, visible ≥ 300-500 ms | M/O [43][19] |
| Long job (replay analysis, import) | determinate stepped bar (« timeline, détection 3/7 »), « leave and come back » | M [43] |
| Post-game | progressive: summary → curve → moments | M [41] |
| Feedback motion | ~100 ms | M [20] |
| Menu / popover | 150-250 ms, opens from its trigger (`transform-origin`), from `scale(0.95)` + opacity 0 | M/O [20][18], Emil (verified) |
| Panel / drawer | 200-300 ms; exit shorter than entry | M [20] |
| Long travel | ≤ 400 ms | M [20] |
| Button press | `scale(0.97)` on `:active` | M, Emil (verified) |
| Tooltip | short delay on first hover, none on the next hovers | M, Emil (verified) |
| Rare earned celebration | 250-400 ms, sober, no confetti | M [16] |
| Post-game loop | result + objective + 3 clickable moments in < 90 s | M (CONCLUSION R45) |
| Keyboard and very frequent actions | no animation | O [18] |
| Reduced motion | honour `prefers-reduced-motion` + in-app setting | S (WCAG 2.3.3) [21] |
| Sound | off by default; never on navigation, never while LoL is in the foreground | M [23] ([22] via summary only) |

## Dark theme
- Never pure white on pure black; text tiers ≈ 87 / 60 / 38 % (Material) [59]. Elevation by lighter
  surface, one shadow for menus/toasts only. Lighter, desaturated accents on dark [59].
- Check APCA in addition to WCAG 2.2: body Lc ≥ 75 (80-90 target), secondary ≥ 60, disabled 30,
  dividers 15 (M; APCA is a WCAG 3 draft) [60]. Lc 45 is for large headings only, never small
  secondary text. Priority in `docs/design/refonte-ui/themes.txt`: each theme's `text-low`, 13 px
  table text, and every severity glyph on every surface.
- Dark mode reads worse than light at small sizes for normal vision (NN/g, S) [56]: 14 px minimum
  for UI text; 13 px only for tabular numbers at weight 500; **12 px absolute floor** for
  non-essential metadata, APCA-checked (app review A-22).
- Four themes share every token; ground / surface / raised aligned in OKLCH lightness; accent at
  OKLCH distance from every severity and win colour, and outside the 230-290° hue band (Marine's
  #A99BFF is inside it: to replace).
- Touch targets: 24 px minimum on the site; **40 px** on web-app team pages on phones (S-4).
- Noir theme: text-hi toward #E0-#E4 rather than #F2F2F2 on #000 (halation; O on exact values) [57].
- `color-scheme: dark`, `theme-color`, explicit colours on `<select>` (Windows bug) [19].

## Charts
- Encode compared quantities by position or length on a common baseline (S, Cleveland & McGill 1984,
  Heer & Bostock 2010) [98][99]. No pie, donut, gauge, 3D (NN/g) [100].
- Every KPI gets a comparison: you vs rank+role, you vs your last 20 games; bullet graph or dot pair
  (M, Few) [102].
- Max 3-4 colours per chart, rest grey; direct labels; greyscale test (M, Datawrapper) [109].
- Gold-diff curve: diverging fill around 0, blue #6C9BD2 (ahead) vs orange #EE9A55 (behind), crisp
  zero line, severity glyphs at moment times (M) [109][114].
- Never colour alone: glyph ?? ? ?! · ! or letter V/D (S; ~1 in 12 men have CVD) [109][112].
- Severity is an ordered scale: hue ramp + redundant glyph (M, IBM Carbon) [114].
- Small samples: show n, dim low-n cells, show the usual range rather than CI bars (S, Hofman,
  Goldstein & Hullman CHI 2020) [107]. Nothing on trends or radar before 5-10 games (O).
- Radar « Empreinte de performance » (kept): percentile axes vs same rank and role, fixed axis order,
  5-8 axes, ≤ 2 polygons, exact values beside as sorted percentile bars (O/M, StatsBomb) [105][103].
- Coach view: small multiples with shared axes; sortable roster table with sparklines (O/M) [106].

## Tables
- Tabular figures, right-aligned, fixed decimals per column, header aligned with its column,
  non-breaking space before units (M/O) [19][111].
- Sticky header, frozen identifier column (champion, date), row hover, sort on every numeric column,
  visible active filters, density toggle (M, NN/g) [110]. Rows 36 px, 32 px dense (DIRECTION.md § 5).

## Dashboard structure
- Overview first: a few KPIs with sparklines + the top 3 mistakes; the rest one click away (M) [106][100].
- Verdict → named breakdown → annotated moments → « see more » raw drawer (S convergence: Leetify,
  tracker.gg, Mobalytics GPI, chess.com) [78][80][81][84].
- Fixed moment vocabulary with published thresholds; severity by impact, not raw stat gap [84][85].
  Single list for the whole app (`DIRECTION.md` design system v2 § V1; « critique » is gone):

  | Glyph | Word (FR / EN) | Stored | Colour | Proposed threshold | Timeline marker |
  |---|---|---|---|---|---|
  | `??` | fatale / blunder | 3 | `fatale` coral red | ≥ 1 000 g or a major objective (Baron, Soul, inhib) | 12 px |
  | `?` | grave / mistake | 2 | `grave` orange | 400-999 g or a dragon, Herald, tower | 9 px |
  | `?!` | moyenne / inaccuracy | 1 | `text` | 150-399 g | 6 px |
  | `·` | anodine | detection only | `text-low` | < 150 g, detailed view only | 3 px |
  | `○` | occasion manquée | separate category, not a mistake | `text`, hollow ring | what was not done | — |
  | `!` | bon moment | positive | `win` | rare, ≥ 400 g or an objective | above the line |

  Thresholds are a proposal to settle with Engine, then published in the app (Mistake Lab header
  tooltip, help page).
- Every KPI shows exact value + window (« 20 dernières games ») + reference (rank and role, own
  baseline) + n (CONCLUSION R37). Every number opens its clips at the right timestamp (R40, O).
- Match-history rows carry a mini-strip of annotation glyphs; timeline marker height doubles
  severity (O / S redundant encoding).
- Rank, LP, KDA, CS/min never move between screens or versions without notice (M) [65].

## States and retention
- Empty state = system status + one action (« Enregistreur prêt. Joue une ranked, ta review arrivera
  ici. »); never « aucune game » during import (M, NN/g) [44].
- Session goal « n / N », real head-start explained, never fake (S, goal gradient / endowed progress) [29][30].
- First launch: an annotated demo game, labelled as a demo; 3 visible non-blocking onboarding steps,
  only real ones ticked; no modal tooltip chains (M/O).
- Weekly streak on progress actions, one free freeze, broken streak never spotlighted (S, Silverman &
  Barasch 2023) [33]. Keep discreet (risk: too gamified).
- Push reminders opt-in, off by default; loop hooked to game end (S/O) [26].
- No dark patterns: nagging, confirmshaming, false urgency, paid streak repair, forced signup (S) [37][38].

## Showcase site
- CTA « Télécharger pour Windows — gratuit, vX, NN Mo » above the fold and at the bottom; first screen
  gets 57 % of view time (S, NN/g 2018) [118].
- LCP ≤ 2.5 s mobile, pre-sized AVIF/WebP hero, no autoplay video above the fold, CLS ≈ 0 (S/M) [126][127].
- SmartScreen explained with annotated capture + SHA-256 (S, Microsoft Learn 2026) [125].

## Sources (subset; full list in docs/design/RECHERCHE_UIUX.md § 7)
- [18] https://emilkowal.ski/ui/you-dont-need-animations · [19] https://vercel.com/design/guidelines
- [20] https://www.nngroup.com/articles/animation-duration/ · [22] https://m2.material.io/design/sound/applying-sound-to-ui.html
- [26] Lally et al. 2010 — https://blogs.ucl.ac.uk/bsh/2012/06/29
- [29] Kivetz et al. 2006 — https://business.columbia.edu/sites/default/files-efs/pubfiles/1200/goalgradient.pdf
- [33] Silverman & Barasch 2023 — https://www.colorado.edu/business/news/2023/04/20/research-streaks-marketing-tech-barasch
- [37] Gray et al. 2018 — https://par.nsf.gov/servlets/purl/10057203
- [41] https://www.nngroup.com/videos/3-response-time-limits-interaction-design/ · [43] https://nngroup.com/articles/skeleton-screens/
- [44] https://nngroup.com/articles/empty-state-interface-design · [56] https://www.nngroup.com/articles/dark-mode/
- [59] https://codelabs.developers.google.com/codelabs/design-material-darktheme/ · [60] https://git.apcacontrast.com/documentation/APCA_in_a_Nutshell.html
- [84] https://support.chess.com/en/articles/8572705-how-are-moves-classified-what-is-a-blunder-or-brilliant-etc
- [98] Cleveland & McGill 1984 — https://doi.org/10.1080/01621459.1984.10478080 · [100] https://www.nngroup.com/articles/dashboards-preattentive/
- [105] https://blogarchive.statsbomb.com/articles/soccer/revisiting-radars/ · [107] https://www.hullmanlab.northwestern.edu/paper/2020/02/01/visualizing-inferential-uncertainty.html
- [109] https://www.datawrapper.de/blog/colorblindness-part2 · [110] https://www.nngroup.com/articles/data-tables/
- [114] https://carbondesignsystem.com/data-visualization/color-palettes/ · [118] https://www.nngroup.com/articles/scrolling-and-attention/
- [125] https://learn.microsoft.com/windows/apps/package-and-deploy/smartscreen-reputation
