# Dos de carte : 7 prompts pour Gemini (02/12)

Un dos par cadre de récompense du Lobby. À générer avec Gemini (génération d'image).

**Avant chaque prompt** : joins en image de référence le dos d'origine de la même famille :
- or orné : `src/assets/cards-backs/exciid_legendary_ornate_…c707abdf….png` ;
- acier cristal : `src/assets/cards-backs/exciid_ornate_…d540e426….png`.

Ajoute aussi le cadre du même nom (`src/assets/frames/<cadre>.webp`, ou `docs/design/refonte-ui/cadres-v3/` pour MVP et Grinder), pour que le dos reprenne ses pierres et son métal.

Format attendu : **portrait 4:7 (832 × 1456)**, carte seule sur fond noir, sans texte, centrée.

Dépose les résultats dans `src/assets/cards-backs/`, sous le nom du cadre (`mvp.png`, `grinder.png`…). Ils sont ensuite recadrés, compressés et branchés.

Règle commune à tous les prompts (déjà incluse) :
- dos de carte **plein** : toute la surface est ornée, aucune zone vide ;
- **une gemme centrale**, d'où partent les fissures de l'animation ;
- symétrie gauche-droite ;
- ni texte, ni logo, ni personnage.

---

## 1 · MVP (or et topaze)

```
Back of a premium fantasy trading card, vertical 4:7 portrait, the whole card filled edge to edge with ornament, no empty area. Polished antique gold metalwork with engraved acanthus leaves and laurel branches, a raised sunburst of fine gold rays radiating from the centre. In the exact centre a large faceted golden topaz, warm amber light inside it, set in a round gold bezel with tiny pearls. Four smaller amber cabochons on a circular filigree ring around it, amber gems at the four corners. Background between the ornaments: deep warm bronze enamel with a subtle damask pattern. Strict left-right symmetry. Thick gold border with corner rosettes. Same rendering style as the reference image: highly detailed painted 3D relief, soft studio light from the top, rich specular highlights. Isolated on pure black, no text, no logo, no characters.
```

## 2 · Grinder (argent et saphir)

```
Back of a premium fantasy trading card, vertical 4:7 portrait, the whole surface covered edge to edge, no empty area. Brushed silver and blued steel structure, like a forged shield. The surface is paved with large faceted deep-blue sapphire crystal panels arranged in a diamond lattice, separated by riveted steel bands. In the exact centre one big square-cut sapphire in a raised octagonal steel mount, glowing cold blue from inside. Smaller sapphires at the lattice crossings and at the four corners. Cold, sharp, mechanical, hard-working mood. Strict left-right symmetry. Same rendering style as the reference image: highly detailed 3D relief, crisp reflections on the crystals. Isolated on pure black, no text, no logo, no characters.
```

## 3 · Addicted (bronze, rubis et braises)

```
Back of a premium fantasy trading card, vertical 4:7 portrait, fully covered edge to edge, no empty area. Dark blackened bronze with glowing ember cracks, like metal just out of a forge. Large faceted blood-red ruby crystal shards arranged like dragon scales across the whole surface, small embers and sparks trapped inside the gems. In the exact centre one big faceted ruby set in a jagged bronze mount, a faint red-orange fire glowing within. Ruby gems in each corner, thin smoke wisps in the background enamel. Intense, obsessive, burning mood but elegant, not gory. Strict left-right symmetry. Same rendering style as the reference image: highly detailed 3D relief, warm rim light. Isolated on pure black, no text, no logo, no characters.
```

## 4 · MVP + Grinder (or, argent et saphir, ailes)

```
Back of a premium fantasy trading card, vertical 4:7 portrait, fully ornamented edge to edge, no empty area. Two metals combined: polished gold wings and laurels over a silver and steel structure. A pair of large golden feathered wings spreads across the upper half. In the exact centre a large round deep-blue sapphire in a gold and silver double bezel, surrounded by a ring of small turquoise gems. Below, a second smaller pair of gold wings, and sapphire cabochons along a silver lattice background with fine engraved lines. Noble, champion mood. Strict left-right symmetry. Same rendering style as the reference images: highly detailed 3D relief, soft top light. Isolated on pure black, no text, no logo, no characters.
```

## 5 · MVP + Addicted (or et rubis)

```
Back of a premium fantasy trading card, vertical 4:7 portrait, fully ornamented edge to edge, no empty area. Rich red-gold metalwork with engraved acanthus scrolls, background in dark crimson velvet enamel with a subtle damask pattern. In the exact centre a large faceted ruby cut like a flame, glowing warm red, set in an ornate gold frame of curling leaves. Gold flame-shaped flourishes rise around it. Large round ruby cabochons in the four corners, small rubies and gold beads along a circular filigree ring. Glorious but burning mood. Strict left-right symmetry. Same rendering style as the reference image: highly detailed painted 3D relief, rich specular highlights. Isolated on pure black, no text, no logo, no characters.
```

## 6 · Grinder + Addicted (acier, saphir et rubis)

```
Back of a premium fantasy trading card, vertical 4:7 portrait, fully covered edge to edge, no empty area. Dark gunmetal steel frame structure, the surface split into large faceted crystal panels: deep blue sapphire panels in the upper half, blood-red ruby panels in the lower half, meeting on a diagonal steel seam. In the exact centre a big diamond-shaped crystal that is half sapphire, half ruby, in a riveted steel mount. Small alternating blue and red gems along the steel bands and in the corners. Cold against hot, tense mood. Strict left-right symmetry. Same rendering style as the reference image: highly detailed 3D relief, crisp reflections. Isolated on pure black, no text, no logo, no characters.
```

## 7 · Les trois (légendaire : or, saphir, rubis, couronne)

```
Back of a legendary fantasy trading card, the rarest of the set, vertical 4:7 portrait, fully ornamented edge to edge, no empty area. Masterwork gold and silver filigree over a deep royal-blue enamel background with an intricate damask pattern. At the top a jewelled crown of pale blue crystals with golden wings. In the exact centre a large dark sapphire in a radiant gold sunburst mount, encircled by alternating rubies and sapphires on a double filigree ring. Gold wings on both sides, a pink-red ruby above and below the centre, a pale blue crystal at the bottom. Small gems everywhere along the border. The most precious and detailed of all, regal mood. Strict left-right symmetry. Same rendering style as the reference image: extremely detailed painted 3D relief, rich specular highlights. Isolated on pure black, no text, no logo, no characters.
```

---

**Si un résultat déçoit**, ajoute à la fin du prompt :
- `the centre must be fully covered with ornament, not an empty window` : le centre est resté vide ;
- `no frame around an empty centre, this is a card BACK` : Gemini a dessiné un cadre au lieu d'un dos ;
- `exact 4:7 vertical, card fills the image height` : mauvais format.
