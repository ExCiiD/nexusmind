# Carte MVP du tournoi : idées et prompts Midjourney (06/12/2026)

Demande de l'utilisateur : une carte « MVP du tournoi », attribuée au meilleur joueur de l'équipe sur toute la durée du tournoi. Le joueur la garde dans son palmarès, avec la date du tournoi, sa durée et ses stats. Elle doit être spéciale, unique et différente des cartes du Lobby : liseré, cadre et effets différents.

## Ce qui la rend unique (idées)

**Repères :** les cartes du Lobby sont verticales, avec un cadre orné et un liseré choisi par le joueur, et elles sont verrouillées (on n'y touche pas). Les cartes de récompense de tournoi (1er, 2e, 3e, Top) ont un cadre or, argent, bronze ou sobre, avec le logo du tournoi. La carte MVP doit se reconnaître au premier coup d'œil parmi elles.

1. **Une autre matière : obsidienne et or en fusion.** Un cadre noir poli fendu de veines d'or, à la manière du kintsugi (une fissure réparée à l'or). Aucune autre carte n'a cette matière. Elle colle à la DA « Obsidian & Molten Gold ».
2. **Un autre format : pleine illustration.** Le skin du joueur déborde du cadre : la tête et l'arme passent devant le bord supérieur. C'est l'effet « hors cadre » des cartes rares. Les cartes du Lobby restent, elles, bien contenues dans leur cadre.
3. **Le sceau MVP.** Un médaillon gravé, avec une couronne au trait et la couleur du tournoi, posé à cheval sur le bas du cadre comme un sceau de cire.
4. **Un numéro de série** (« MVP · 001 » du groupe) et la date du tournoi gravés sur la tranche : un objet de collection, pas un écran de stats.
5. **Le recto reste épuré.** Il porte seulement le skin, le pseudo, le nom du tournoi et le sceau. Les stats vont au verso, sous forme de fiche de télémétrie :
   - KDA ;
   - score MVP moyen ;
   - parties jouées ;
   - durée du tournoi ;
   - meilleur match.
6. **Effets (faits en code, pas Midjourney) :**
   - un **reflet holographique** qui suit l'inclinaison, sur le cadre seulement, pour garder le skin lisible ;
   - un **balayage de lumière dorée** lent, toutes les 6 secondes ;
   - les **veines d'or qui pulsent** doucement, comme du métal chaud ;
   - de **fines braises** qui montent derrière le skin ;
   - l'**ouverture** : la première fois qu'on la reçoit, la carte arrive face cachée et se retourne, le sceau s'imprime en dernier (le « peak » du moment).
7. **Une teinte par tournoi.** La lueur des veines et du sceau prend la couleur du tournoi, comme le trophée. Deux cartes MVP de deux tournois différents ne sont donc jamais identiques.

## Prompts Midjourney : la réserve de pièces (mise à jour du 06/12)

L'unicité vient de l'assemblage par l'app : le champion du tournoi, la couleur du tournoi, le motif de veines calculé, l'édition, et **une combinaison de pièces tirée dans cette réserve**. Avec 4 cadres × 4 liserés × 4 sceaux × 4 fonds, il y a 256 combinaisons de base, multipliées par les champions, les couleurs et les motifs de veines. L'app évite de redonner une combinaison déjà reçue au même joueur.

**Chaque bloc est un prompt complet** : copie-le tel quel. Génère chaque prompt une fois et garde la meilleure image des 4. Les pièces sont demandées sur fond noir uni, avec le centre vide, pour être posées en couches. Format de la carte : 4:7 (800 × 1400). Tout est dans la palette « Obsidian & Molten Gold » ; la couleur du tournoi est appliquée par l'app (teinte des veines, du sceau, des braises), donc on génère tout en or.

### 1. Cadres (obsidienne)
**Cadre A · veines fines**

```
ornate trading card frame made of polished black obsidian, thin delicate molten gold #E5A93C kintsugi veins, sparse and elegant, sharp edges, thin inner gold line, completely empty black center, symmetrical, front view, isolated on pure black #000000 background, premium collectible card, high detail --ar 4:7 --v 7 --style raw --stylize 250 --no text, letters, numbers, logo, watermark, character, face, person, creature, champion
```

**Cadre B · veines épaisses**

```
ornate trading card frame made of polished black obsidian, thick bold molten gold #E5A93C kintsugi seams, dramatic, glowing hot, sharp edges, thin inner gold line, completely empty black center, symmetrical, front view, isolated on pure black #000000 background, premium collectible card, high detail --ar 4:7 --v 7 --style raw --stylize 250 --no text, letters, numbers, logo, watermark, character, face, person, creature, champion
```

**Cadre C · facettes**

```
ornate trading card frame made of polished black obsidian, sharp faceted geometric obsidian bevels, gold #E5A93C filling the joints between facets like a shattered and repaired gem, sharp edges, thin inner gold line, completely empty black center, symmetrical, front view, isolated on pure black #000000 background, premium collectible card, high detail --ar 4:7 --v 7 --style raw --stylize 250 --no text, letters, numbers, logo, watermark, character, face, person, creature, champion
```

**Cadre D · coins ornés**

```
ornate trading card frame made of polished black obsidian, restrained gold #E5A93C kintsugi veins plus four engraved angular corner ornaments in thin gold, sharp edges, thin inner gold line, completely empty black center, symmetrical, front view, isolated on pure black #000000 background, premium collectible card, high detail --ar 4:7 --v 7 --style raw --stylize 250 --no text, letters, numbers, logo, watermark, character, face, person, creature, champion
```

### 2. Liserés (bordure fine intérieure)
**Liseré A · circuit**

```
thin rectangular card border made of a single fine molten gold #E5A93C line with small angular circuit-like notches and tiny diamond nodes in each corner, completely empty black center, symmetrical, flat vector, isolated on pure black #000000 background --ar 4:7 --v 7 --style raw --stylize 75 --no text, letters, numbers, logo, watermark, character, face, person, creature, champion
```

**Liseré B · graduations**

```
thin rectangular card border made of a fine molten gold #E5A93C line with telemetry tick marks all along the edges, like a measuring instrument, completely empty black center, symmetrical, flat vector, isolated on pure black #000000 background --ar 4:7 --v 7 --style raw --stylize 75 --no text, letters, numbers, logo, watermark, character, face, person, creature, champion
```

**Liseré C · flammes**

```
thin rectangular card border made of delicate stylized flames in molten gold #E5A93C rising along both vertical edges and meeting at the top center, completely empty black center, symmetrical, flat vector, isolated on pure black #000000 background --ar 4:7 --v 7 --style raw --stylize 75 --no text, letters, numbers, logo, watermark, character, face, person, creature, champion
```

**Liseré D · double fil**

```
thin rectangular card border made of two parallel hairline gold #E5A93C lines with small crossing points every few centimeters, minimal, completely empty black center, symmetrical, flat vector, isolated on pure black #000000 background --ar 4:7 --v 7 --style raw --stylize 75 --no text, letters, numbers, logo, watermark, character, face, person, creature, champion
```

### 3. Sceaux MVP
**Sceau A · couronne**

```
round embossed seal like a wax seal, a minimal crown engraved in the center, slightly irregular wax-like edge, made of molten gold #E5A93C and black obsidian, front view, isolated on pure black #000000 background, premium, high detail --ar 1:1 --v 7 --style raw --stylize 200 --no text, letters, numbers, logo, watermark, character, face, person, creature, champion
```

**Sceau B · étoile**

```
hexagonal badge seal with a raised rim, a single sharp four-pointed star engraved in the center, tiny laurel branches in thin line at the bottom, made of molten gold #E5A93C and black obsidian, front view, isolated on pure black #000000 background, premium, high detail --ar 1:1 --v 7 --style raw --stylize 200 --no text, letters, numbers, logo, watermark, character, face, person, creature, champion
```

**Sceau C · cible**

```
round medallion seal, concentric engraved rings and a small crosshair in the center, fine radial tick marks on the rim, made of molten gold #E5A93C and black obsidian, front view, isolated on pure black #000000 background, premium, high detail --ar 1:1 --v 7 --style raw --stylize 200 --no text, letters, numbers, logo, watermark, character, face, person, creature, champion
```

**Sceau D · chevron**

```
shield-shaped seal, a bold upward chevron engraved in the center, thin double rim, made of molten gold #E5A93C and black obsidian, front view, isolated on pure black #000000 background, premium, high detail --ar 1:1 --v 7 --style raw --stylize 200 --no text, letters, numbers, logo, watermark, character, face, person, creature, champion
```

### 4. Fonds derrière le skin
**Fond A · colonne de lumière**

```
dark premium card background, a single vertical column of warm molten gold #E5A93C light falling from above, slow rising embers, deep blue-black #07080C surroundings, volumetric haze, empty center for a figure, cinematic --ar 4:7 --v 7 --style raw --stylize 200 --no text, letters, numbers, logo, watermark, character, face, person, creature, champion
```

**Fond B · prisme**

```
dark premium card background, subtle prismatic light refractions diffused through black glass, faint rainbow edges, molten gold #E5A93C highlights, deep blue-black #07080C, empty center for a figure, cinematic --ar 4:7 --v 7 --style raw --stylize 200 --no text, letters, numbers, logo, watermark, character, face, person, creature, champion
```

**Fond C · anneaux**

```
dark premium card background, faint concentric thin golden #E5A93C measurement rings radiating from behind the center, soft glow, deep blue-black #07080C, empty center for a figure, cinematic --ar 4:7 --v 7 --style raw --stylize 200 --no text, letters, numbers, logo, watermark, character, face, person, creature, champion
```

**Fond D · éclats**

```
dark premium card background, floating shards of black obsidian catching gold #E5A93C rim light at different depths, deep blue-black #07080C, bokeh, empty center for a figure, cinematic --ar 4:7 --v 7 --style raw --stylize 200 --no text, letters, numbers, logo, watermark, character, face, person, creature, champion
```

### 5. Verso et calques (une seule version suffit)
**Verso**

```
back side of a premium collectible card, polished black obsidian surface with a faint engraved 1px technical grid and measurement ticks, molten gold #E5A93C kintsugi veins at the corners only, a large empty dark area in the middle for stats, a small empty circular recess at the top center for a seal, front view, isolated on pure black #000000 background --ar 4:7 --v 7 --style raw --stylize 150 --no text, letters, numbers, logo, watermark, character, face, person, creature, champion
```

**Foil holographique**

```
seamless holographic foil texture, fine diagonal prismatic interference pattern, subtle iridescent gold and cyan, mostly dark, uniform, flat --ar 1:1 --tile --v 7 --style raw --stylize 50 --no text, letters, logo, watermark
```

**Braises**

```
sparse tiny glowing molten gold #E5A93C embers rising upward with slight motion blur, varied sizes, on pure black #000000 background --ar 4:7 --v 7 --style raw --stylize 75 --no text, letters, logo, watermark
```

### Range-les ici

`assets/carte-mvp/cadre/A.png` … `D.png`, puis de même pour `lisere/`, `sceau/` et `fond/`, et enfin `verso.png`, `foil.png` et `braises.png`. Je trie, j'assemble 4 cartes différentes avec ces pièces et je te les montre avant tout code.

## Questions pour l'utilisateur (avant de coder)

1. **Qui est le MVP du tournoi ?** Proposition : la moyenne du score MVP (le même que le cadre MVP de la semaine) sur toutes les parties du tournoi. Il faut un minimum de parties jouées, par exemple 60 % des games. En cas d'égalité, le KDA décide.
2. **Qui l'attribue ?** Proposition : calculée automatiquement à la clôture du tournoi. Le manager peut la confirmer ou la changer avant qu'elle soit remise.
3. **Est-ce qu'elle s'affiche aussi dans le Lobby** (badge « MVP du tournoi » au dos de la carte, comme les titres de la semaine), ou seulement dans le palmarès ?

## Après génération

Range les images dans `assets/carte-mvp/`, avec un sous-dossier par pièce (`cadre`, `lisere`, `sceau`, `fond`, `verso`, `calques`). Je trie, j'assemble une maquette recto et verso de la carte MVP à côté d'une carte du Lobby et d'une carte de récompense pour comparer, et je te la montre avant tout code.

## Chaque carte MVP est unique (06/12, demande de l'utilisateur : « il ne faut pas qu'un joueur ait 10 fois la même carte »)

Midjourney ne peut pas produire une image différente pour chaque carte. La carte est donc **assemblée par l'app** à partir de couches, et chaque couche varie selon le tournoi et le joueur. Une **graine** (tournoi + joueur) rend le tirage déterministe : la carte est toujours redessinée pareil, partout, et jamais deux cartes ne tombent sur la même combinaison.

1. **Le contenu raconte CE tournoi** (la source principale d'unicité) :
   - le **champion qu'il a le mieux joué pendant le tournoi**, avec son skin ;
   - le **logo et la couleur du tournoi**, qui teintent les veines, le sceau et les braises ;
   - la date, la durée et le numéro de série ;
   - au verso, ses stats et son meilleur match.
2. **Des veines d'or générées par code :** le motif des fissures kintsugi est calculé à partir de la graine (fractures de type Voronoi ou bruit). Chaque carte a son propre motif, comme une empreinte digitale, sur la même base d'obsidienne.
3. **Des pièces tirées dans une réserve :** plusieurs cadres, liserés, fonds et sceaux générés avec Midjourney (3 à 4 de chaque). La graine choisit la combinaison, et l'app évite de redonner au même joueur une combinaison déjà reçue.
4. **Une édition selon la performance :** la matière change avec l'exploit.
   - **Standard** : obsidienne et or.
   - **Invaincu** (aucun match perdu) : édition prismatique, avec le reflet holographique sur toute la carte.
   - **MVP et vainqueur du tournoi** : édition « couronnée », avec un cadre plus orné et un sceau doré plein.
   - **Série** (MVP de plusieurs tournois d'affilée) : un liseré qui s'épaissit d'une étoile par tournoi.
5. **Des réglages fins tirés de la graine :** l'angle du reflet holographique, la direction du balayage de lumière, la densité des braises, la position du sceau (gauche, centre ou droite).

Résultat : même si un joueur est MVP de 10 tournois, ses 10 cartes n'ont ni le même champion, ni le même tournoi, ni le même motif de veines, ni forcément la même édition. Dans le palmarès, elles se lisent comme une collection.
