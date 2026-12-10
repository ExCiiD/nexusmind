# Prompts Midjourney : fonds d'écran par thème de couleur (06/12/2026)

Fonds pour « Apparence › Fond » (aujourd'hui : abysse, braise, écarlate, fracture dans `src/assets/backgrounds/`).
Un fond par palette de l'app (`src/lib/themeV4.ts`), plus un fond spécial pour la future palette principale « Obsidian Slate » (refonte Gemini, site vitrine).

## Règles communes (pour que le fond ne gêne pas l'interface)

- **Abstrait, sans personnage, sans champion, sans texte ni logo** : pas d'élément protégé de Riot, et rien qui attire l'œil sous les cartes.
- **Centre et moitié gauche calmes et sombres** (le contenu de l'app est là) ; le détail et la lumière vont sur les bords, surtout en haut à droite.
- **Peu de contraste** : le texte doit rester lisible par-dessus. L'app pose déjà un voile ; un fond trop chargé sera rejeté.
- Format 16:9, à exporter en 2560 × 1440 puis converti en webp (comme les fonds actuels, ~100 Ko) + vignette.
- Suffixe commun, à coller à la fin de chaque prompt :

```
--ar 16:9 --v 7 --style raw --stylize 150 --no text, letters, logo, watermark, people, character, face, creature, UI, interface
```

Astuce : génère 4 variantes, garde celle dont le centre est le plus vide. Pour un fond clair (Latte, Dawn, Ayu, Solarized Light), vérifie que le centre reste très clair et uniforme.

## Base de prompt

Chaque prompt ci-dessous suit ce modèle ; seules l'ambiance et les couleurs changent :

> abstract dark fantasy esports backdrop, [AMBIANCE], color palette [COULEURS], large calm empty dark area in the center and left, soft volumetric light and fine detail only on the right and top edges, subtle hextech arcane geometry, faint particles, low contrast, cinematic matte painting, wallpaper for a dark app interface

## Un prompt par palette

| Palette | Couleurs (fond / accent) | Prompt (à suivre du suffixe commun) |
|---|---|---|
| **Cendre et or** (défaut actuel) | #0D0A06 / #D4A24C | abstract dark fantasy esports backdrop, smoldering embers and drifting golden ash over black basalt, ancient gilded runes faintly glowing, color palette deep charcoal brown #0D0A06, burnished gold #D4A24C, warm amber, large calm empty dark area in the center and left, soft volumetric light and fine detail only on the right and top edges, subtle hextech arcane geometry, low contrast, cinematic matte painting, wallpaper for a dark app interface |
| **Arène** | #0B1020 / bleu esport | abstract esports arena backdrop at night, distant stadium light beams and haze, holographic grid on a dark stage floor, color palette midnight navy #0B1020, electric blue, cool white, large calm empty dark area in the center and left, light beams only on the right and top edges, low contrast, cinematic, wallpaper for a dark app interface |
| **Catppuccin Mocha** | #1E1E2E / #CBA6F7 | abstract dreamy night sky backdrop, soft lavender nebula and pastel mist, tiny floating crystals, color palette dark slate #1E1E2E, lavender #CBA6F7, soft pink, pastel blue, large calm empty dark area in the center and left, glow only on the right and top edges, low contrast, painterly, wallpaper for a dark app interface |
| **Catppuccin Latte** (clair) | #E6E9EF / #8839EF | abstract bright airy backdrop, pale morning mist with soft violet light leaks, delicate floating glass shards, color palette pale grey-white #E6E9EF, violet #8839EF, soft lilac, very light and uniform center, subtle detail only on the right and top edges, low contrast, high-key, wallpaper for a light app interface |
| **Nord** | #3B4252 / #88C0D0 | abstract arctic backdrop, frozen fjord at polar night, aurora faint on the horizon, ice crystals, color palette slate grey-blue #3B4252, frost cyan #88C0D0, snow white, large calm empty area in the center and left, aurora only on the right and top edges, low contrast, minimal, wallpaper for a dark app interface |
| **Dracula** | #282A36 / #FF79C6 | abstract gothic night backdrop, crimson-pink moon glow through purple fog, faint bat-wing silhouettes of mist only, color palette dark grey-violet #282A36, hot pink #FF79C6, purple #BD93F9, large calm empty dark area in the center and left, glow only on the right and top edges, low contrast, cinematic, wallpaper for a dark app interface |
| **Gruvbox** | #282828 / #FABD2F | abstract retro warm backdrop, desert canyon at dusk in grainy film, sun haze, color palette dark warm grey #282828, mustard yellow #FABD2F, rust orange, olive green, large calm empty dark area in the center and left, sunlight only on the right and top edges, low contrast, vintage film grain, wallpaper for a dark app interface |
| **Rosé Pine** | #191724 / #EBBCBA | abstract twilight pine forest backdrop, rose-gold mist between dark pines, soft moonlight, color palette deep violet-black #191724, rose #EBBCBA, muted iris purple, pine teal, large calm empty dark area in the center and left, light only on the right and top edges, low contrast, ethereal, wallpaper for a dark app interface |
| **Rosé Pine Dawn** (clair) | #FAF4ED / #D7827E | abstract soft sunrise backdrop, warm cream mist with rose light, faint pine silhouettes in haze, color palette cream #FAF4ED, dusty rose #D7827E, pale gold, very light and uniform center, subtle detail only on the right and top edges, low contrast, high-key, wallpaper for a light app interface |
| **Ayu Light** (clair) | #F8F9FA / #FA8D3E | abstract clean bright backdrop, white studio space with soft orange light streaks, floating paper-thin geometric panels, color palette near white #F8F9FA, tangerine #FA8D3E, light grey, very light and uniform center, accents only on the right and top edges, low contrast, minimal, wallpaper for a light app interface |
| **Solarized Dark** | #002B36 / #268BD2 | abstract deep ocean backdrop, bioluminescent currents in dark teal water, color palette deep teal #002B36, blue #268BD2, cyan, a touch of yellow #B58900, large calm empty dark area in the center and left, glow only on the right and top edges, low contrast, cinematic, wallpaper for a dark app interface |
| **Solarized Light** (clair) | #FDF6E3 / #268BD2 | abstract sunlit parchment backdrop, warm sand-colored haze with faint blue ink currents, color palette parchment #FDF6E3, blue #268BD2, soft ochre, very light and uniform center, subtle detail only on the right and top edges, low contrast, high-key, wallpaper for a light app interface |
| **Everforest** | #2D353B / #A7C080 | abstract misty forest backdrop, moss-covered ancient stones and fern silhouettes in fog, fireflies, color palette dark green-grey #2D353B, sage green #A7C080, soft beige, large calm empty dark area in the center and left, light only on the right and top edges, low contrast, painterly, wallpaper for a dark app interface |
| **Kanagawa** | #1F1F28 / #E6C384 | abstract japanese ink-wash night backdrop, great wave silhouette faint in the distance, lantern glow on dark water, color palette ink black-blue #1F1F28, lantern gold #E6C384, wave blue, large calm empty dark area in the center and left, glow only on the right and top edges, low contrast, ukiyo-e inspired, wallpaper for a dark app interface |

## Prompt spécial : palette « Obsidian Slate » (refonte Gemini, future palette principale)

Couleurs du site vitrine (prototype `prototype-vitrine-scroll.html` et planche `13-refonte-elements-app.png`) :
- fonds `#07080C` → `#0A0D14` → `#131823` / `#171D2B` (obsidienne, ardoise bleutée) ;
- texte `#F5F7FB`, gris `#B8C1D4` ;
- accents : **bleu avance `#4DA3FF`**, **rouge retard `#FF5E5B`**, **or `#F6CB6D`**, vert `#2ED573`, violet `#A855F7`, orange `#FF9F43` ;
- matière : surfaces d'obsidienne polie, **filet spéculaire fin en haut des surfaces**, profondeur, verre sombre.

Prompt principal (fond de l'app) :

```
abstract premium esports backdrop, polished black obsidian and dark slate glass surfaces floating in deep space, thin specular rim light along their top edges, faint holographic data lines and a very subtle tactical map grid, a soft electric blue glow #4DA3FF rising from the lower right and a thin molten gold accent #F6CB6D, tiny cool particles, color palette near-black #07080C, obsidian #0A0D14, slate #131823, steel blue-grey #171D2B, ice white #F5F7FB, large calm empty very dark area in the center and left, light and detail only on the right and top edges, high-end product render, sleek, cinematic depth of field, low contrast, wallpaper for a dark app interface --ar 16:9 --v 7 --style raw --stylize 200 --no text, letters, logo, watermark, people, character, face, creature, UI, interface, neon overload, rainbow
```

Variantes (même palette, à générer aussi) :
1. **Tension bleu / rouge** (l'avance et le retard, le cœur de la Revue) : remplacer la phrase de lueur par « a cool electric blue glow #4DA3FF on the upper right meeting a faint warm red glow #FF5E5B on the lower right, the two lights never touching the center ».
2. **Version vitrine plein cadre** (hero du site, plus spectaculaire) : retirer « large calm empty very dark area in the center and left », mettre « monumental obsidian monolith cracked with blue light in the center, floating slate shards orbiting around it », et `--stylize 350`.
3. **Version claire** (si une déclinaison claire est faite plus tard) : « pale frosted glass and white slate surfaces, soft daylight, thin blue #4DA3FF edge light, very light and uniform center, high-key ».


### v2 (06/12) : version alignée sur la DA « Obsidian Telemetry & Prestige »

La version ci-dessus est trop réaliste pour la DA de Gemini (traits fins, grilles de télémétrie, aplats). À préférer :

```
flat vector background, thin 1px line art, technical telemetry HUD aesthetic, very faint 1px grid with sparse tick marks and measurement rings on the right side, one fine Molten Gold #E5A93C curve and a few tiny Avance blue #4DA3FF data points near the top right edge, Void Ground #07080C fading to Slate Surface #0E1118, large calm empty dark area in the center and left, editorial, minimal, matte --ar 16:9 --v 7 --style raw --stylize 75 --no photorealistic, 3d render, realistic, texture, glossy, metal, stone, painterly, text, letters, logo, watermark, people, character, face, UI, interface
```

## Après génération

Dépose les images retenues dans `assets/sources/midjourney-<date>/` (exclu de git). Le Chief les convertit en webp 2560 px + vignette dans `src/assets/backgrounds/` et les branche sur la palette correspondante. Comme pour les autres fonds, il les regarde aussi en taille réelle derrière l'app avant de les proposer.
