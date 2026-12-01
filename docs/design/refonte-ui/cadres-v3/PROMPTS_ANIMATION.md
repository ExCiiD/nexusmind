# Animation de passage d'une carte à l'autre : prompts vidéo Gemini (Veo), 02/12

À faire dans Gemini, en mode vidéo. Joins **deux images** :
- l'image de départ : la carte actuelle avec son cadre et le champion (par exemple une capture du prototype à l'instant 0) ;
- l'image de fin : le nouveau dos plein (`src/assets/cards-backs/dos-<cadre>.webp`).

Gemini produit une vidéo de quelques secondes ; on la convertit ensuite en GIF ou en WebP si besoin.

## 1 · Transmutation en tesselles (notre version, pour comparer)
```
Animate a premium fantasy trading card transforming into a new card back. Start frame: the first image (a framed champion card, gold frame with amber gems). End frame: the second image (an ornate full card back with a large central gem). The card stays centred and still on a dark brown background. A wave of light starts from the centre gem and travels outward; as it passes, the old card breaks into small diamond-shaped tiles that flip over one by one like mosaic pieces, each tile catching a bright glint as it turns edge-on, revealing the matching piece of the new card back on its other side. A glowing ring follows the wave, shifting from amber gold to the new card's colour, throwing small sparks. When the last corner tile flips, the new back settles and its central gem pulses once. Elegant, premium, smooth, 60 fps feel, no camera shake, no text. Duration 3 seconds.
```

## 2 · Fonte et reforge (variante)
```
Animate a premium fantasy trading card being reforged into a new card back. Start frame: the first image. End frame: the second image. The old card's gold frame glows white-hot from the edges inward, the metal melts into flowing liquid gold that runs over the card surface, the champion portrait dissolves into embers. The liquid metal then reshapes itself into the ornaments and gems of the new card back, cooling from bright orange to its final colours, gems crystallising last with small light flares. Card stays centred, dark background, cinematic lighting, smooth and premium, no text. Duration 3 seconds.
```

## 3 · Gemmes qui migrent (variante)
```
Animate a fantasy trading card changing into a new card back. Start frame: the first image. End frame: the second image. The gems of the old frame lift off the card and float toward the camera, glowing, while the old card fades into dark smoke behind them. The new card back assembles itself in the smoke, ornament by ornament, from the centre outward. The floating gems change colour and fly into the matching sockets of the new back, each one snapping in with a small flash. Finally the big central gem lights up. Card centred, dark background, premium, smooth, no text. Duration 3.5 seconds.
```

Si Gemini change le dessin des cartes, ajoute : `keep both cards exactly as in the images, do not redesign them`. Si la caméra bouge trop, ajoute : `static camera, front view`.
