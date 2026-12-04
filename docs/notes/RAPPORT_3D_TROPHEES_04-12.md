# Rapport Front : inspection 3D des trophées, médailles et bagues (Lot 26, 04/12/2026)

Demande du Chief : rapport avant tout code (DECISIONS 04/12 « Lot 26, assets et bagues », choix utilisateur « Vrais modèles
3D »). Rien n'a été installé ni codé. Les chiffres de taille sont des ordres de grandeur à mesurer dans un essai (voir §6).

## 0. Résumé

- **Bibliothèque recommandée : `three` seul** (sans react-three-fiber ni drei), MIT, dans un chunk chargé à la demande
  (la salle des trophées et le profil seulement). Une seule scène WebGL partagée par toute la page.
- **Modèles recommandés : générés en code**, dans notre style à facettes, à partir des images Midjourney (référence
  visuelle). Ce sont de vrais modèles 3D (on tourne autour, on zoome), avec des zones prévues dès le départ pour la
  couleur, le logo et le pseudo. Zéro compte externe, zéro coût, aucun fichier à télécharger.
- **Le pipeline image-to-3D (Meshy, Tripo) reste possible**, mais ses offres gratuites ne donnent pas une licence propre
  pour une app distribuée, une offre payante dépasse le plafond de 2 €, et le GLB obtenu doit être retouché dans Blender.
  À ne choisir que si l'utilisateur veut la ressemblance exacte avec les images Midjourney.
- **CSP : aucun élargissement** si on n'utilise ni Draco, ni KTX2, ni meshopt, ni environnement HDR distant, et si les
  textures ne passent pas par des URL `blob:` côté web (détail §2).

## 1. La bibliothèque

| | `three` seul | `three` + react-three-fiber (+ drei) | `@google/model-viewer` |
|---|---|---|---|
| Ajout au bundle (min + gzip, ordre de grandeur) | ~170 Ko pour le cœur, + ~15 Ko pour GLTFLoader et OrbitControls | ~170 Ko + ~45 Ko (R3F) ; drei ajoute vite 100 Ko et plus selon les imports | ~250 Ko (elle embarque sa propre copie de three) |
| Maintenance | mrdoob et la communauté, une version par mois, très active | pmndrs, très active ; drei suit avec retard les versions de three | Google, active ; versions plus espacées |
| Licence | MIT | MIT | Apache 2.0 |
| Électron et web | WebGL 2, même code partout | idem | idem ; Web Component (shadow DOM) dans React |
| Plusieurs vues sur une page | à nous de partager un seul renderer (facile : un canvas, des « vues ») | une `<Canvas>` = un contexte WebGL ; il faut `View` de drei pour en partager un | partage déjà un seul renderer entre toutes les balises |
| Couleur, logo, pseudo | accès direct aux matériaux et aux textures | idem, en JSX | API `materials[...]` (`setBaseColorFactor`, `createTexture`) : faisable, moins souple pour un texte gravé |
| Chargements externes par défaut | aucun | aucun (drei : environnements HDR sur un CDN si on utilise `<Environment preset>`) | décodeurs Draco et KTX2 sur `gstatic.com` dès qu'un modèle les utilise (surchargeables) |
| Clavier | `OrbitControls.listenToKeyEvents` + nos boutons (tourner, zoomer, remettre) | idem | flèches intégrées quand `camera-controls` est actif, `alt` pour le lecteur d'écran |
| `prefers-reduced-motion` | à nous : pas de rotation automatique, pas d'inertie | idem | à nous aussi (ne pas mettre `auto-rotate`) |

**Recommandation : `three` seul.** C'est la plus petite option qui garde tout le contrôle (textures générées pour le pseudo,
matériau teinté, décalque du logo). Une scène de trophées n'a pas besoin d'un moteur React de plus : un composant
`TrophyStage` qui crée le renderer une fois suffit. `model-viewer` serait plus rapide à poser, mais c'est un deuxième three
dans le bundle, avec des décodeurs sur un CDN par défaut, et moins de prise sur la gravure. React-three-fiber se
justifierait seulement si la 3D devenait une partie importante de l'app.

Accessibilité prévue dans tous les cas : la vue 3D est un bonus. Chaque objet garde une image fixe avec un `alt` (« Trophée,
1re place, Ligue X, saison 2026 ») ; l'inspection a des boutons visibles Tourner ←/→, Zoom +/−, Remettre, utilisables au
clavier ; avec `prefers-reduced-motion`, pas de rotation automatique ni d'inertie, et un pas fixe par appui.

## 2. CSP : ce qui serait chargé, et comment ne rien élargir

CSP actuelles :
- Electron (`out/renderer/index.html`) : `script-src 'self'`, pas de `worker-src` ni de `wasm-unsafe-eval`,
  `img-src 'self' data: blob: nxm: …`, `connect-src 'self' nxm: …ddragon… communitydragon`.
- Web (`web/dist/_headers`) : `script-src 'self'`, `worker-src 'self'`, `img-src 'self' data: …` **sans `blob:`**,
  `connect-src 'self' …supabase…`.

Ce qui casserait, et la parade :

| Source | Problème sous nos CSP | Parade (sans élargir) |
|---|---|---|
| Décodeur Draco, transcodeur KTX2 (Basis), décodeur meshopt | WASM : demande `'wasm-unsafe-eval'` dans `script-src` ; Draco tourne dans un worker créé depuis un `blob:` (bloqué) ; par défaut chargés depuis un CDN | **Ne pas les utiliser.** Nos modèles sont petits (quelques centaines de Ko au plus) : géométrie non compressée, textures WebP |
| Environnement HDR (`.hdr`, `.exr`) d'un CDN (drei `Environment preset`, exemples three) | `connect-src` | Éclairage généré en code (`RoomEnvironment` de three, aucune requête) ou une petite carte d'environnement embarquée dans `public/` |
| Textures incluses dans un GLB | GLTFLoader les lit via `URL.createObjectURL` → `blob:`. Electron : `img-src` a `blob:`, OK. Web : `img-src` n'a pas `blob:` → bloqué | Modèles en code : pas de GLB. Si GLB : textures en fichiers séparés (`.gltf` + `.webp` servis depuis `'self'`), ou les décoder nous-mêmes en `ImageBitmap` depuis le binaire (sans URL) |
| Polices pour graver le pseudo | `font-src 'self' data:` | Police de l'app, déjà locale ; on attend `document.fonts.load` avant de dessiner |
| Logo du tournoi | Supabase Storage (`group-logos`) : déjà dans `img-src` des deux côtés | On le charge en `<img crossOrigin="anonymous">` puis on le dessine dans un canvas. Il faut que le bucket réponde avec CORS, sinon le canvas est « sali » et WebGL refuse la texture. **À vérifier avec Back** |

Conclusion : avec ces choix, **aucune ligne de CSP ne change**. À faire relire par Cyber : la liste des fichiers de three
réellement importés (pas de loaders qui créent des workers) et le point CORS du logo.

## 3. Pipeline des modèles

### 3a. Option recommandée : modèles générés en code (style à facettes)

Chaque objet est construit par une fonction, avec les images Midjourney comme référence de forme et de matière :
- trophée régulier : coupe en `LatheGeometry` (profil de 12 à 16 points) + anses en `TubeGeometry`, socle à gradins en
  `CylinderGeometry` à 6 ou 8 côtés, `flatShading` pour les facettes ;
- trophée one-shot : flèche de cristal (prisme effilé, matériau `MeshPhysicalMaterial` avec transmission) sur socle platine ;
- médailles : hexagone ou bouclier biseauté (forme extrudée avec biseau), ruban en V (deux bandes légèrement courbées) ;
- bagues : anneau en `TorusGeometry` aplati, chaton en hexagone extrudé, halo de petites pierres en instances
  (`InstancedMesh`), panneaux latéraux lisses.

Avantages : les zones couleur, logo et pseudo existent par construction ; poids nul (du code) ; aucune licence tierce ;
même rendu partout ; Graphic peut ajuster les proportions sur des captures. Limite : moins de détail sculpté qu'une
image Midjourney ; c'est le style facetté de l'app, pas du photoréalisme.

### 3b. Option image-to-3D (si l'utilisateur veut la ressemblance exacte)

Image Midjourney (fond noir retiré) → outil image-to-3D → GLB → retouche → GLB final dans `public/models/`.

| Outil | Gratuit | Licence du gratuit | Payant |
|---|---|---|---|
| Meshy | 100 crédits par mois, ~20 crédits par modèle (~5 modèles) ; téléchargements limités (les modèles des derniers moteurs ne sont pas téléchargeables en gratuit selon l'aide de Meshy) | CC BY 4.0 (attribution), Meshy garde des droits | Pro ~20 $ / mois |
| Tripo | 200 crédits par mois (~8 modèles) | modèles publics ; non commerciaux selon la plupart des sources (sources contradictoires) | Pro ~20 $ / mois, licence commerciale attachée au modèle |
| Modèles ouverts à faire tourner soi-même (TRELLIS, Stable Fast 3D, Hunyuan3D) | gratuits | variables : Hunyuan3D exclut l'Union européenne d'après sa licence (à vérifier) | — ; demandent en pratique une carte NVIDIA (CUDA) : la RX 6950 XT de l'utilisateur ne convient pas sans bricolage |

Pour 8 objets (2 trophées, 4 médailles, 2 bagues), le gratuit suffit en volume, **pas en licence** pour une app distribuée.
Un mois payant (~20 $) dépasse le plafond de 2 € : décision de l'utilisateur.

### 3c. Couleur, logo, pseudo (quelle que soit l'option)

- **Couleur** : un matériau dédié et nommé (`Tint`) pour le trophée et un autre (`Ribbon`) pour le ruban. Base neutre
  (platine clair) ; l'app règle `material.color` à la couleur du tournoi (multiplication avec la texture neutre), garde
  `metalness` et `roughness`. L'argent et le bronze des médailles ne sont pas teintés.
- **Logo** : un maillage à part (`LogoSlot`), disque plat avec ses propres UV de 0 à 1. L'app dessine le logo dans un canvas
  (découpe ronde, fond de la couleur du tournoi si le logo est transparent), en fait une `CanvasTexture` et la pose comme
  `map` de ce maillage. Sans logo : le logo par défaut (prompt 9) avec le nom écrit par l'app dans la bande. Pas besoin de
  décalque projeté (DecalGeometry) : le disque prévu est plus simple et plus propre.
- **Pseudo gravé (bagues)** : deux panneaux latéraux (`NamePanel`) avec leurs UV. L'app écrit le pseudo dans un canvas
  (police de l'app, lettres capitales, largeur ajustée au panneau), puis en tire une texture de couleur plus sombre et une
  carte de relief (`bumpMap`, ou `normalMap` calculée sur le canvas) pour l'effet gravé. Une texture par joueur, créée à
  l'ouverture puis libérée.

### 3d. Ce qu'un GLB image-to-3D ne fournit pas, et qui le retouche

Il arrive en un seul maillage, avec l'éclairage cuit dans la texture, sans matériaux séparés, sans zone logo propre (le
disque n'est ni plat ni isolé), sans panneau pour le pseudo, avec une topologie lourde et irrégulière et une symétrie
approximative. Il faut donc, pour chaque modèle :
1. séparer les parties (trophée / ruban / disque du logo / panneaux) et leur donner des matériaux nommés ;
2. refaire les UV du disque et des panneaux ;
3. retirer l'éclairage cuit de la texture (ou repeindre une base neutre) ;
4. alléger (décimation) et exporter en GLB.

Les étapes 1 à 3 demandent **Blender** (gratuit, ~350 Mo à télécharger, un travail manuel d'environ une heure par modèle).
Ni Front ni Graphic ne peuvent le faire sans interface ; un script Blender sans interface (`bpy`) ne sait pas deviner où
est le disque. `gltf-transform` (MIT, en ligne de commande) ne sert qu'à l'étape 4 et au renommage. C'est la raison
principale de la recommandation 3a.

## 4. Où ça s'affiche, et comment rester fluide

- **Grille de la salle des trophées (12 cartes et plus)** : pas de 3D en direct. Chaque carte montre une **image fixe**
  rendue une fois par la scène partagée (couleur, logo et pseudo déjà appliqués), en WebP, gardée en cache (mémoire +
  IndexedDB, clé = modèle + couleur + logo + pseudo). Rendu à la demande, une carte après l'autre, seulement pour les cartes
  visibles (IntersectionObserver). Un seul contexte WebGL pour toute la page : les navigateurs en limitent le nombre (une
  quinzaine), une `<canvas>` par carte casserait au-delà.
- **Survol** : léger effet sur l'image (reflet qui glisse, légère rotation CSS), désactivé avec `prefers-reduced-motion`.
- **Clic : inspection en grand** (fenêtre) : la même scène, rendue en direct dans une grande vue. Rotation à la souris ou
  au doigt, zoom limité, boutons au clavier, « Remettre ». Rendu seulement quand quelque chose bouge (pas de boucle à 60 i/s
  au repos), `devicePixelRatio` plafonné à 2, ombres simples (une ombre de contact cuite, pas d'ombres dynamiques).
- **Opacité (subs)** : 30 % + 70 % × part jouée, appliquée sur l'image de la carte et sur les matériaux en inspection.
- **Profil (palmarès perso)** : même système d'images fixes ; inspection au clic.
- **Chargement** : le chunk three ne se charge qu'à l'ouverture de la salle des trophées ou du palmarès, jamais au
  démarrage de l'app.

## 5. Ce qui demande l'accord de l'utilisateur

| Élément | Option 3a (en code) | Option 3b (image-to-3D) | Coût |
|---|---|---|---|
| Nouvelle dépendance `three` (MIT) | oui | oui | 0 € ; ~185 Ko gzip dans un chunk à la demande ; revue Cyber |
| `@types/three` (dev) | oui | oui | 0 € |
| Compte Meshy ou Tripo | non | oui (compte de l'utilisateur) | gratuit : licence insuffisante pour une app distribuée ; payant ~20 $ / mois : au-delà du plafond de 2 € |
| Téléchargement de Blender | non | oui (~350 Mo) | 0 € ; temps de retouche ~1 h par modèle |
| `gltf-transform` (outil de dev) | non | oui | 0 € |
| CORS du bucket `group-logos` | à vérifier (Back) | idem | 0 € |
| Nouvel hôte dans la CSP | non | non | — |

## 6. Prochaines étapes proposées (après go)

1. Revue Cyber de `three` (version exacte, fichiers importés, pas de loaders à worker).
2. Essai court : une médaille en code, rendue dans une carte et en inspection, à 1024 / 1440 / 1920, avec mesure du chunk,
   du temps de rendu de 12 vignettes et de la mémoire GPU.
3. Graphic valide la forme sur captures avant les 7 autres objets.
