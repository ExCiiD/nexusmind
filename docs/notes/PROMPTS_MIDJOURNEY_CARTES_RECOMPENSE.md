# Prompts Midjourney : cartes de récompense de tournoi (révision 1 du 04/12/2026)

La carte de récompense se construit **comme les cartes du Lobby**, en 3 couches séparées, chacune générée à part :

1. **le fond** : un motif de lignes, comme les fonds du Lobby (`src/assets/cards/` : waves, hextech, topo, circuit,
   constellation…) ;
2. **le liseré** : un filet fin à l'intérieur du bord, comme les liserés du Lobby (`cards/default-frames/` : ancien, asiatique,
   hextech) ;
3. **le cadre** : la bordure ornée par-dessus, qui change selon le classement, comme les cadres de récompense du Lobby.

L'app superpose les trois, teinte le fond et le liseré à la couleur du tournoi, pose le logo au centre et écrit les textes.
La révision précédente générait une carte entière, dos compris : refusée.

## Règles communes

- **Format 4:7** (400 × 700), celui des cartes du Lobby : `--ar 4:7`.
- **Blanc sur noir pur** pour le fond et le liseré : l'app retire le noir et teinte le blanc.
- **Centre vide** pour le liseré et le cadre : rien au milieu, sur fond noir pur (le noir est retiré).
- **Aucun texte**, aucun personnage, aucun logo.
- Paramètres de base : `--v 7 --style raw --ar 4:7 --no text, letters, numbers, watermark, logo, character, person`.

---

## 1. Fonds (motif de lignes, un par thème)

Modèle commun, remplace `[MOTIF]` :

```
a minimal card background pattern, [MOTIF], thin clean white line art on a pure black background, flat vector style, evenly spread over the whole surface, some lines brighter than others, no shading, no gradients, no frame, no border, no center object --v 7 --style raw --ar 4:7 --no text, letters, numbers, watermark, logo, character, person, frame, border
```

Motifs proposés pour les tournois :

- **Bracket** : `interlocking tournament bracket lines and connectors forming a geometric grid`
- **Lauriers** : `repeating stylized laurel branches and small stars`
- **Rayons** : `sharp light rays bursting from the center with fine concentric rings`
- **Couronnes** : `small geometric crowns scattered on fine diagonal lines`
- **Hextech-arène** : `hexagonal arena tiles with thin circuit traces between them`

## 2. Liseré (filet intérieur)

```
a thin elegant decorative inner border line for a vertical trading card, a single fine white line running parallel to the card edge with small ornamental corner flourishes and a tiny emblem at the top center, white line art on a pure black background, completely empty black center, flat vector style, symmetrical --v 7 --style raw --ar 4:7 --no text, letters, numbers, watermark, logo, character, person, background pattern
```

Variantes : remplace `small ornamental corner flourishes` par l'une de ces formules.

| Style | Formule |
| --- | --- |
| Hextech | `angular hextech corner brackets` |
| Asiatique | `asian-style cloud scroll corners` |
| Runique | `carved nordic rune knots at the corners and tiny runes along the line` |
| Art déco | `art deco stepped corners with fan motifs and parallel double lines` |
| Gothique | `gothic pointed arch tracery at the top and small fleur-de-lis corners` |
| Celtique | `interlaced celtic knotwork at the corners` |
| Arcane | `arcane magic circle glyphs at the corners and small rotating sigils` |
| Laurier | `fine laurel branches growing from the corners toward the center of each side` |
| Cristal | `sharp crystal shard clusters at the corners and faceted notches along the line` |
| Circuit | `circuit board traces with small nodes and right-angle turns at the corners` |
| Égyptien | `egyptian lotus and winged sun disc motifs at the top and the corners` |
| Baroque | `baroque acanthus scrolls curling at the corners` |
| Néon / synthwave | `double neon tube lines with rounded corners and small chevrons` |
| Draconique | `stylized dragon scale bands at the corners and a small claw at each corner` |
| Céleste | `tiny stars and crescent moons at the corners, dotted constellation lines along the edge` |
| Tribal | `bold tribal hook patterns at the corners` |

## 3. Cadres, selon le classement

### 1re place : légendaire (or)

```
an ornate legendary vertical trading card border frame that follows the outer edges of the card, radiant polished gold border about one tenth of the card width, small sculpted blade wings only at the two top corners, a low crown-like crest at the top center that stays inside the border band, glowing gold filigree, inset glowing gemstones at the four corners, subtle holographic shimmer on the metal, the whole inside of the frame completely empty pure black, isolated on a pure black background, stylized game art, crisp clean edges, symmetrical, front view --v 7 --style raw --ar 4:7 --no text, letters, numbers, watermark, logo, character, person, center ornament, window
```

### 2e place : épique (argent)

```
an ornate epic vertical fantasy trading card frame, polished silver border with small blade wings at the top corners, engraved silver filigree, inset glowing blue gemstones at the corners, subtle holographic shimmer on the metal, completely empty pure black center, isolated on a pure black background, stylized game art, crisp clean edges, symmetrical, front view --v 7 --style raw --ar 4:7 --no text, letters, numbers, watermark, logo, character, person
```

### 3e place : rare (bronze)

```
an ornate rare vertical fantasy trading card frame, warm polished bronze border with engraved bronze filigree and small corner ornaments, small inset glowing gemstones at the corners, completely empty pure black center, isolated on a pure black background, stylized game art, crisp clean edges, symmetrical, front view --v 7 --style raw --ar 4:7 --no text, letters, numbers, watermark, logo, character, person
```

### Top 4 et au-delà : sobre

```
a simple elegant vertical trading card frame, thin dark steel border with a fine engraved line and small corner ornaments, no wings, no gems, completely empty pure black center, isolated on a pure black background, stylized game art, crisp clean edges, symmetrical, front view --v 7 --style raw --ar 4:7 --no text, letters, numbers, watermark, logo, character, person
```

**Cohérence** : garde ton meilleur cadre « 1re place », puis ajoute son URL en `--sref <url>` aux trois autres. Les cadres du Lobby
déjà faits sur Midjourney (`src/assets/cards-backs/exciid_*`) peuvent aussi servir de `--sref` pour garder la même famille.
