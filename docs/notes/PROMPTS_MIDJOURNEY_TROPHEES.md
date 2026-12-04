# Prompts Midjourney : trophées, médailles, bagues, logo par défaut (Lot 26, révision 2 du 04/12/2026)

## La direction : des objets de collection numériques, pas des photos

- **Révision 1 refusée** : « trop réaliste ». Ce sont des trophées **numériques**, on ne simule pas la réalité. L'effet voulu est
  celui d'un objet de collection type NFT : **beau, unique, qu'on ne trouve que sur Ascend**, dans l'esprit des cartes du Lobby
  (cadres ornés, flammes, glow, fond violet).
- **Premier essai refusé** : la coupe géométrique à facettes, trop simple et générique
  ([lot26-trophees-refs/0-rendu-refuse-prompt1.png](lot26-trophees-refs/0-rendu-refuse-prompt1.png)).
- Des références de l'utilisateur ([lot26-trophees-refs/](lot26-trophees-refs/)), on garde **les formes** : silhouette sculptée et
  élancée, anses en ailes ou en lames, cannelures torsadées, filigrane, pierres serties, halo. On abandonne le rendu photo.
- S'inspirer, ne jamais copier un trophée existant : des designs à nous.

## Le style commun

- **Art de jeu stylisé**, comme un objet légendaire d'un jeu ou une carte rare : contours nets, formes lisibles, couleurs
  saturées, lumière qui vient de l'objet lui-même.
- **Matière** : métal argenté **holographique / irisé** (reflets arc-en-ciel discrets), arêtes qui brillent, gravures lumineuses.
- **Énergie** : halo de lumière derrière l'objet, particules et éclats autour, runes qui luisent. Les **pierres serties** et le glow
  prennent la couleur du tournoi dans l'app ; dans le prompt, ils sont bleu-violet.
- **Emplacement du logo vide** : un médaillon rond, plat et lisse, sans motif ni texte.
- **Pas de texte** : le pseudo des bagues est ajouté par l'app.
- **Fond** : violet très sombre, uni, pour aller avec les cartes du Lobby et se détourer facilement.
- **Cohérence** : garde le meilleur trophée régulier, puis mets son URL en `--sref <url>` sur tous les autres. Tu peux aussi
  mettre en `--sref` une capture d'une carte du Lobby pour caler l'ambiance.
- Paramètres : `--v 7 --stylize 400 --ar 2:3` et
  `--no text, letters, words, numbers, watermark, logo, photorealistic, photograph, realistic, low poly`.

---

## 1. Trophée, tournoi régulier : la coupe ailée légendaire

```
a legendary digital collectible esports trophy, stylized game art, a tall slender sculpted chalice with two sweeping blade-shaped wings as handles, spiraling twisted stem, iridescent holographic silver metal with glowing engraved runes and filigree, glowing blue-violet gemstones set along the wings, a smooth empty flat circular medallion on the front reserved for a logo, soft aura of light behind it, floating sparkles and light particles, crisp clean edges, rare item showcase, centered, front view, plain very dark purple background --v 7 --stylize 400 --ar 2:3 --no text, letters, words, numbers, watermark, logo, photorealistic, photograph, realistic, low poly
```

## 2. Trophée, tournoi one-shot : le halo

```
a legendary digital collectible esports trophy, stylized game art, a large upright halo ring of interlocking sculpted orbit bands floating above a spiraling twisted pedestal, iridescent holographic silver metal with glowing engraved runes, glowing blue-violet gemstones where the bands cross, a smooth empty flat circular medallion floating at the center of the ring reserved for a logo, energy glow inside the ring, floating sparkles and light particles, crisp clean edges, rare item showcase, centered, front view, plain very dark purple background --v 7 --stylize 400 --ar 2:3 --no text, letters, words, numbers, watermark, logo, photorealistic, photograph, realistic, low poly
```

## 3. Médaille 2e place, tournoi régulier

```
a rare digital collectible esports medal, stylized game art, a silver crest medal framed by two small blade wings, iridescent holographic silver with glowing engraved filigree, one glowing blue-violet gemstone on top, a smooth empty flat circular center reserved for a logo, hanging from a glowing ribbon of light, soft aura and sparkles, crisp clean edges, centered, front view, plain very dark purple background --v 7 --stylize 400 --ar 2:3 --no text, letters, words, numbers, watermark, logo, photorealistic, photograph, realistic, low poly
```

## 4. Médaille 2e place, tournoi one-shot

```
a rare digital collectible esports medal, stylized game art, a round silver medal shaped like a halo of interlocking orbit bands, iridescent holographic silver with glowing engraved runes, glowing blue-violet gemstones where the bands cross, a smooth empty flat circular center reserved for a logo, hanging from a glowing ribbon of light, soft aura and sparkles, crisp clean edges, centered, front view, plain very dark purple background --v 7 --stylize 400 --ar 2:3 --no text, letters, words, numbers, watermark, logo, photorealistic, photograph, realistic, low poly
```

## 5. Médaille 3e place, tournoi régulier

```
a rare digital collectible esports medal, stylized game art, a bronze crest medal framed by two small blade wings, iridescent warm bronze with glowing engraved filigree, one glowing blue-violet gemstone on top, a smooth empty flat circular center reserved for a logo, hanging from a glowing ribbon of light, soft aura and sparkles, crisp clean edges, centered, front view, plain very dark purple background --v 7 --stylize 400 --ar 2:3 --no text, letters, words, numbers, watermark, logo, photorealistic, photograph, realistic, low poly
```

## 6. Médaille 3e place, tournoi one-shot

```
a rare digital collectible esports medal, stylized game art, a round bronze medal shaped like a halo of interlocking orbit bands, iridescent warm bronze with glowing engraved runes, glowing blue-violet gemstones where the bands cross, a smooth empty flat circular center reserved for a logo, hanging from a glowing ribbon of light, soft aura and sparkles, crisp clean edges, centered, front view, plain very dark purple background --v 7 --stylize 400 --ar 2:3 --no text, letters, words, numbers, watermark, logo, photorealistic, photograph, realistic, low poly
```

## 7. Bague de champion, tournoi régulier

La plaque du pseudo doit être **bien visible** : une large plaque lisse sur le côté de l'anneau, tournée vers nous (vue de 3/4
côté), sans aucune gravure. L'app y écrit le pseudo.

```
a legendary digital collectible esports championship ring inspired by NBA championship rings, stylized game art, side three-quarter view showing both the top and the side of the ring, a large flat empty circular bezel on top reserved for a logo, ringed by glowing blue-violet gems, shoulders sculpted as sweeping blade wings, and on the side of the band facing the viewer a wide smooth blank polished rectangular nameplate with a thin raised rim, clearly visible and completely empty, reserved for an engraved player name, iridescent holographic silver with glowing engraved runes around the plate, soft aura of light and floating sparkles, crisp clean edges, rare item showcase, centered, plain very dark purple background --v 7 --stylize 400 --ar 1:1 --no text, letters, words, numbers, watermark, logo, photorealistic, photograph, realistic, low poly
```

## 8. Bague de champion, tournoi one-shot

```
a legendary digital collectible esports championship ring inspired by NBA championship rings, stylized game art, side three-quarter view showing both the top and the side of the ring, a large flat empty circular bezel on top reserved for a logo, encircled by interlocking glowing orbit bands set with blue-violet gems, spiraling twisted shoulders, and on the side of the band facing the viewer a wide smooth blank polished rectangular nameplate with a thin raised rim, clearly visible and completely empty, reserved for an engraved player name, iridescent holographic silver with glowing engraved runes around the plate, soft aura of light and floating sparkles, crisp clean edges, rare item showcase, centered, plain very dark purple background --v 7 --stylize 400 --ar 1:1 --no text, letters, words, numbers, watermark, logo, photorealistic, photograph, realistic, low poly
```

## 9. Logo de tournoi par défaut (quand il n'y a pas de logo)

```
an original esports tournament emblem, a sculpted crest framed by two stylized blade wings with a small halo ring above, glowing engraved lines, flat vector game emblem style, single neutral light grey color on a plain very dark purple background, generous empty horizontal band below the crest left completely blank for a name, symmetrical, centered, bold clean shapes --v 7 --stylize 200 --ar 1:1 --no text, letters, words, numbers, watermark
```

Le nom du tournoi est écrit par l'app dans la bande vide, et la couleur choisie du tournoi teinte l'emblème.
