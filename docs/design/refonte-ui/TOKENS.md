# Tokens de la refonte v2 (Front, 29/11)

Source : `DIRECTION.md` § V1–V7. Code : `src/index.css` (variables), `tailwind.config.ts` (classes), `src/lib/theme.ts` (thèmes), `src/lib/severity.ts` (gravité).

## Couleurs (variables CSS → classes Tailwind)

| Variable | Classe Tailwind | Rôle |
|---|---|---|
| `--ground` | `bg-ground` | fond de l'app |
| `--surface` | `bg-surface` | panneaux, barre latérale |
| `--raised` | `bg-raised` | survol, sélection, menus |
| `--rule` | `border-rule` | lignes de tableau |
| `--rule-strong` | `border-rule-strong` | séparation de zones, contour de bouton secondaire |
| `--field` | `border-field`, `text-field` | contour de champ, texte désactivé |
| `--text-low` / `--text` / `--text-hi` | `text-ink-low` / `text-ink` / `text-ink-hi` | métadonnées / texte / titres et valeurs |
| `--accent` / `--on-accent` | `bg-brand` `text-brand` / `text-brand-on` | état actif seulement, bouton principal |
| `--fatale` `--grave` `--win` `--blue` `--behind` | `text-fatale` `text-grave` `text-win` `text-side` `text-behind` | couleurs de données, identiques dans les 4 thèmes |

Thèmes : `data-theme` = `or` (défaut, `:root`), `noir`, `marine`, `foret`, `custom` (palette de l'utilisateur, calculée sur les mêmes variables). Un choix enregistré avant la v2 (thème « région », ancien `hextech`) devient `or` (`normalizeTheme`).

**Alias** : les anciennes variables `--hextech-*` (et les classes `hextech-*`, `primary`, `card`…) pointent sur ces variables. Les écrans pas encore refaits s'affichent donc sur la nouvelle palette. Le code neuf n'utilise que les noms du tableau.

## Typographie

Sofia Sans et Sofia Sans Condensed (variables, OFL, `src/assets/fonts/`). `font-mono` est un alias de Sofia Sans en chiffres tabulaires : pas de mono. Pas de capitales : `.uppercase` et le tracking large sont neutralisés (sauf `.keep-caps`, pour le logo). Classes de l'échelle : `t-score` 44/800, `t-page` 32/700, `t-key` 24/700, `t-section` 20/700, `t-panel` 16/600, `t-body` 14, `t-dense` 13/500, `t-colhead` 12/600 `smcp`, `t-meta` 12/500. `h1` = `t-page`, `h2` = `t-section` ; `h3` = Sofia Sans 600. Logo : classe `font-logo` (Big Shoulders).

## Espacement, rayons, élévation

Grille de 4 px (échelle Tailwind, `--space-1…8`). Rayons : 6 px (`rounded-md/lg/xl`), 4 px (`rounded`, `rounded-sm`), plein pour les avatars. Une seule ombre (`shadow-lg/xl/2xl` = `shadow-menu`) ; `shadow`, `shadow-sm`, `shadow-md` sont vides. Pas de lueur, de dégradé ni de reflet.

## Mouvement

`--dur-0…4` = 0 / 100 / 180 / 240 / 400 ms (classes `duration-0…4`), courbes `ease-out` et `ease-in-out`. `prefers-reduced-motion` et `data-motion="reduced"` (réglage Apparence) coupent tout sauf l'opacité à 100 ms. Pas de son. Seul mouvement permanent : `.rec-pulse` (l'enregistreur).

## Composants (`src/components/ui/`)

`button` (principal / secondaire / texte / destructif, 36 et 32 px), `tabs` (trait accent de 2 px), `chip` (filtre), `kbd`, `data-table` (`DataTable` `Th` `Tr` `Td`), `data-state` (vide, erreur, chargement : sans icône), `severity-glyph`, `annotated-line` (la ligne annotée), `mini-timeline` (160 × 16), `score-band`. Gravité : `src/lib/severity.ts` (`fatale` `??`, `grave` `?`, `moyenne` `?!`, `anodine` `·`, occasion manquée `○`, bon moment `!`).
