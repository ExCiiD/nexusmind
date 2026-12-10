# Rapport : tri des détourés de skins (05/12/2026)

**État : en ligne depuis le 06/12, avec l'accord de l'utilisateur** (« Yes, deploy it »), version du Worker
`ascend-cutouts` 340fd8a5-b21d-4013-9d23-e7756208cc25. **1 608 → 1 988 détourés** (1 retiré, 50 remplacés, 267
ajoutés, 121 tirés de l'art de chargement, 2 faits à la main). Le dossier hébergé `D:\DEV\NexusMind\cutout-pack-hosted`
est le nouveau pack ; l'ancien est gardé dans `D:\DEV\NexusMind\cutout-pack-hosted-prev-0612` (pour revenir en arrière :
remettre ce dossier en place et redéployer). Vérifié en ligne : manifeste de 1 988 skins, Braum_33 identique octet pour
octet, Ziggs_3 retiré (404), cache des images d'un jour. Tout a tourné sur le processeur seul (aucune carte graphique).

Demande de l'utilisateur : « certains skins détourés ont été mal attribués (Braum Folie sucrée montre Katarina).
Fais le tri […] Il faut absolument que ce soit le bon champion qui soit détouré. »

## 1. D'où venait l'erreur

- Le pack (`scripts/cutout-pack.ts`, 19/11) détoure **le personnage le plus saillant de toute la splash** Data Dragon
  du skin (`<Champion>_<num>.jpg`), avec les deux modèles BiRefNet. Les numéros de skin sont justes : les 1 608 clés
  hébergées existent toutes dans `championFull.json` 16.23.1, aucune n'est un chroma, et chaque fichier hébergé est
  bien une découpe de la splash de sa clé (score de correspondance ≥ 0,99).
- L'erreur vient des **splashes de groupe** : Braum_24 « Folie sucrée » montre Braum, Evelynn et Ziggs ; le modèle
  a détouré Evelynn (la personne de la capture l'a prise pour Katarina).
- La relecture du 19/11 n'attrapait que les splashes **identiques** entre champions (empreinte md5). Les splashes de
  groupe propres à un seul skin lui ont échappé.

## 2. Méthode de l'audit

Pour chaque détouré, sans se fier au nom du fichier (`src/lib/cutoutVerifyCore.ts`, `scripts/cutout-verify.ts`) :

1. la clé doit être un skin de ce champion dans `championFull.json`, avec une splash propre (pas un chroma) ;
2. le détouré est retrouvé dans la splash officielle du skin (corrélation normalisée, ≥ 0,85) ;
3. deux recadrages faits **par Riot** sur le bon champion sont retrouvés dans la même splash : l'**art de
   chargement** (`img/champion/loading`) et la **vignette** (`img/champion/tiles`, visage et épaules). Une
   correspondance compte à partir de 0,80 (les vraies sont entre 0,85 et 0,99, les fausses sous 0,75) ;
4. verdict :
   - **faux** : le détouré ne garde pas le visage du champion cadré par Riot (moins de 50 % opaque), ou le garde au
     bord de la fenêtre (un autre personnage est au centre) ;
   - **prouvé** : visage gardé, au centre, et la masse du corps dans la colonne du champion ;
   - **à relire** : aucun recadrage retrouvé (art redessiné), ou visage gardé mais corps décalé (pose large, ou
     second personnage). Seule une personne tranche.

Limite connue : quand deux personnages se chevauchent (le bras d'un autre devant le champion), le contrôle peut
valider un détouré qui montre aussi l'autre. C'est pourquoi **tout détouré refait ou ajouté est relu à l'œil**, posé
à côté de la vignette officielle, avant d'être hébergé.

## 3. Résultat sur les 1 608 hébergés

| Classe automatique | Nombre | Suite |
|---|---|---|
| Prouvés | 1 323 | gardés |
| Faux ou à relire | 285 | relus un par un à l'œil face à la vignette |

Relecture des 285 : **250 justes** (Annie avec Tibbers, fragments d'Anivia, poses larges…), marqués
`"proof": "reviewed"` dans le futur manifeste ; **21 faux confirmés** ; **14 douteux** (plusieurs personnages, ou
champion non reconnaissable avec certitude). Listes : `D:\DEV\NexusMind\cutout-audit\hosted-review.json`.

### Faux confirmés (21)

| Clé | Skin | Ce que montre le détouré hébergé |
|---|---|---|
| Braum_24 | Sugar Rush Braum (Folie sucrée) | Evelynn |
| Braum_33 | Pool Party Braum | Sett (Pool Party) |
| Malphite_7 | Ironside Malphite | Aatrox (même scène que Sea Hunter Aatrox) |
| Hwei_21 | | le personnage de Brand_53 |
| MonkeyKing_7 | | le personnage de Garen_24 |
| Karma_5 | | le personnage de Jax_12 |
| Fizz_26 | | le personnage de Kennen_25 |
| Kayle_0 | Kayle (base) | Morgana |
| Taliyah_3 | | le personnage d'Orianna_11 |
| Heimerdinger_15 | | le personnage de Syndra_7 |
| Heimerdinger_24 | Heimerstinger | Ziggs (BZZZiggs) |
| Caitlyn_10 | Lunar Wraith Caitlyn | une créature et Evelynn |
| Caitlyn_39 | Heartthrob Caitlyn | Vi |
| Janna_20 | Guardian of the Sands Janna | une bête (Rengar ?) |
| Leona_33 | Debonair Leona | un homme en gilet |
| Nami_32 | Bewitching Nami | une sorcière humaine |
| Poppy_16 | Astronaut Poppy | un chat astronaute |
| Singed_19 | Astronaut Singed | un autre astronaute |
| Swain_12 | Crystal Rose Swain | une femme |
| Draven_48 | La Ilusión Draven | jambes et créature |
| Illaoi_37 | | Irelia (même scène qu'Irelia_63) |

Correction après seconde relecture : Akali_103, d'abord classé faux, montre bien Akali (même personnage que sa
vignette) ; il est gardé.

### Plusieurs personnages (relecture du 05/12 au soir, 13)

Après le signalement de l'utilisateur (« plusieurs champions qui apparaissent des fois […] braum_33 »), les 1 323
détourés « prouvés » ont aussi été relus à l'œil, posés à côté de leur vignette officielle. Aucun autre champion
faux ; 13 détourés gardent un second personnage : Camille_44, DrMundo_9, Graves_14, JarvanIV_11, Leona_3,
Leona_53, Nidalee_3, Riven_4, Riven_7, Singed_4, Ziggs_3, Vladimir_30, Vi_2. Retirés, puis refaits recadrés sur le
champion quand c'est possible. Braum_33 était déjà dans les 21 faux : ce que l'utilisateur voit est encore l'ancien
pack en ligne, rien n'est publié.

Le contrôle automatique compte maintenant les silhouettes séparées (`silhouetteAreas`, `looksLikeGroup`) : une
deuxième silhouette d'au moins 25 % de la première et 2 % du détouré fait passer le verdict à « à relire ». Limite
mesurée : sur les 1 608 hébergés il n'en signale que 11, car des personnages qui se touchent forment une seule
silhouette. La relecture à l'œil reste donc obligatoire pour tout détouré nouveau ou refait.

### Douteux (14)

Varus_34, Talon_38 (même scène High Noon), Ambessa_8, Ashe_43, Anivia_37, Kayle_4, Ekko_56, Jayce_35, LeeSin_68,
Sona_45, Trundle_1, Malzahar_7, Soraka_18, Aphelios_1. Retirés, sauf s'ils sont refaits et relus justes.

## 4. Re-détourage (`scripts/cutout-fix.ts`)

Les modèles ne voient plus que les colonnes de la splash où Riot cadre le champion (art de chargement ou vignette),
les bords de la découpe sont fondus, et chaque résultat doit passer le contrôle, puis la relecture à l'œil. Un
recadrage manuel des colonnes est possible (`--crop Braum_24=360-720`), le contrôle s'applique quand même.

- **Braum_24** refait (colonnes 360–720) : Braum au centre ; le fouet et un talon d'Evelynn traversent le cadre,
  comme sur la splash. `D:\DEV\NexusMind\cutout-fix-b360-720\Braum_24.webp`.
- **Braum_33** (Pool Party, montrait Sett) refait à la main sur les colonnes 690–1140 : Braum seul, avec ses
  boissons et le poro du décor. Le contrôle ne peut pas le prouver (ni vignette ni art de chargement retrouvés dans
  cette splash) : il entre marqué `"proof": "reviewed"` après relecture à l'œil face à la vignette.
  `D:\DEV\NexusMind\cutout-manual\` contient les deux Braum faits à la main (webp + json), pris par
  `cutout-stage` via la liste `manual` du plan.
- Aatrox_3 refait : l'hébergé montrait un pirate torse nu (pas Aatrox) ; le refait montre Aatrox.
- Annie_2, 3, 4, 10 refaits : Annie au lieu de Tibbers seul.
- Lot arrêté à **453 / 570 traités, 357 gardés** par le contrôle. Relus à l'œil face à leur vignette :
  **261 acceptés, 96 rejetés** (deux personnages ou plus, fragments, silhouette minuscule : même exigence que la
  relecture du 19/11). Liste : `D:\DEV\NexusMind\cutout-audit\eye-review-1.json`.
- Reprise le 05/12 au soir sur ordre de l'utilisateur, processeur seul (2 threads, priorité basse, pause entre les
  images, arrêt automatique si le PC ralentit) : 130 skins restants, environ 4 min chacun. (35 faux ou douteux + 537 skins jamais hébergés : 459 refusés à la relecture du 19/11,
  75 refusés par l'algorithme, 3 sans splash). Résultats gardés dans `D:\DEV\NexusMind\cutout-fix\fix.json` (le lot
  reprend où il s'est arrêté).

### Cas spéciaux : la splash « centrée » (ajoutée au script le 05/12 au soir)

Demande de l'utilisateur : la méthode faite à la main pour Braum_33 doit être dans le script. Elle y est :
CommunityDragon fournit pour chaque skin une splash « centrée » (1280 × 720), le recadrage de Riot sur le champion
du skin. Le script la télécharge (`centeredSplash`), la retrouve dans la splash Data Dragon (`locateCentered`) et
en tire les colonnes à détourer, avant l'art de chargement et la vignette. Deux pièges réglés :

- Riot l'a parfois **retournée en miroir** (Braum_33, Caitlyn_39, Janna_20, Kayle_0, Varus_34…) : les deux sens
  sont essayés ;
- son fond est **flouté** : seule sa partie centrale (le champion, net) sert à la retrouver.

Sur les cas qui échouaient : Braum_33 0,81 (au bon endroit), Caitlyn_39 0,90, Janna_20 0,92, Kayle_0 0,83,
Varus_34 0,89. Pour viser le recadrage, 0,7 suffit ; pour prouver le résultat, le seuil reste 0,8. Elle sert aussi
de troisième référence au contrôle (`judgeSubject`, test du miroir). Les 210 skins encore sans détouré accepté
repassent avec cette méthode après le lot en cours, puis sont relus à l'œil.

Résultat (213 skins repassés) : **125 gardés par le contrôle, 45 acceptés à l'œil**, 80 rejetés
(`D:\DEV\NexusMind\cutout-audit\eye-review-3.json`). Parmi les acceptés, sept faux ou douteux hébergés sont
maintenant justes : Kayle_0, Caitlyn_10, Caitlyn_39, Janna_20, Varus_34, Ashe_43, Anivia_37. La relecture reste
indispensable : **Shen_6 montrait Nunu et Syndra_3 montrait Shaco** alors que le contrôle les validait (le
second personnage chevauche le cadrage de Riot) ; refusés.

## 5. Contrôle automatique (pour que ça ne se reproduise pas)

- `npm run cutout:verify` : vérifie tout le dossier hébergé (ou `--dir`) ; échoue sur tout détouré non prouvé et non
  marqué `"proof": "reviewed"`. **À lancer avant chaque mise en ligne.**
- `scripts/cutout-pack.ts` vérifie chaque découpe : une découpe non prouvée passe en `refused` (raison dans `why`).
- `npm run cutout:stage -- --plan plan.json` construit `D:\DEV\NexusMind\cutout-pack-hosted-next` (retraits,
  remplacements, ajouts, exceptions relues) sans toucher au dossier en ligne.
- Test : `tests/unit/cutoutVerifyCore.test.ts` (7 cas, dont le cas Braum_24, la splash centrée en miroir et les silhouettes).
- Les scripts tournent en priorité basse, 2 threads par défaut (`--threads`, `--jobs`).

## 6. Splashes de groupe : l'art de chargement (06/12)

Remarque de l'utilisateur : « tu as les bons persos zoomés mais quand tu détoures tu dézoomes ». C'était exact :
le script élargissait le cadre de Riot (toute la hauteur, colonnes +15 % à +100 %, splash centrée entière) et les
modèles revoyaient tout le groupe. Un cadre serré coupait des membres (le bras de Miss Fortune). Décision de
l'utilisateur (« Yes, for groups », DECISIONS 06/12) : pour les splashes de groupe, **détourer directement l'art de
chargement du skin**, le portrait que Riot cadre sur le champion.

- `npm run cutout:loading -- --from todo.json` (`scripts/cutout-loading.ts`) : processeur seul, quelques secondes
  par skin ; le vignettage sombre du cadre est fondu sur les bords gauche, droit et bas.
- Le bon champion est garanti par construction : Shen_6 donnait Nunu depuis la splash, Shen depuis son art de
  chargement ; Kled_18 garde Skaarl (sa monture), Kindred_22 son Loup (le corgi).
- Prix : 308 × 560 pixels, et le corps s'arrête où s'arrête le cadre de Riot.
- Résultat sur 171 skins : 153 découpés, 18 refusés par l'algorithme (masque incertain) ; relus à l'œil :
  **121 acceptés, 32 rejetés** (fragments, fond gardé, texte, second personnage peint dans le portrait).
  `D:\DEV\NexusMind\cutout-audit\eye-review-loading.json`.
- Manifeste : `"source": "loading"`, `"proof": "reviewed"`. `cutout:verify` vérifie que le fichier est bien une
  découpe de l'art de chargement de ce skin (≥ 0,85), puis exige la relecture.

## 7. Bilan et mise en ligne

| | Nombre |
|---|---|
| Hébergés aujourd'hui | 1 608 |
| Faux, douteux ou à plusieurs personnages (21 + 14 + 13) | 48 |
| … refaits justes depuis la splash (avec 12 autres refaits meilleurs : Aatrox_3, Annie…) | 50 remplacés |
| … tirés de l'art de chargement | 7 |
| … faits à la main (Braum_24, Braum_33) | 2 |
| … retiré faute de détouré juste | 1 (Ziggs_3) |
| Skins jamais détourés, ajoutés depuis la splash | 267 |
| Skins jamais détourés, ajoutés depuis l'art de chargement | 114 |
| Futur pack | 1 988 |

Le skin retiré garde son image officielle dans l'application, comme tous les skins sans détouré. Restent sans
détouré **156 skins** : art de chargement refusé par l'algorithme ou rejeté à la relecture (fragments,
fond gardé, second personnage peint dans le portrait). Dans le doute, aucun détouré n'est mis : jamais le mauvais
champion.

Plan : `D:\DEV\NexusMind\cutout-audit\plan.json` (construit par `make-plan.cjs`). Contrôle du futur pack :
`D:\DEV\NexusMind\cutout-audit\verify-next.log` (06/12) : 1 982 prouvés ou relus, 6 refusés. Relus à l'œil à côté de
l'art de chargement : bon champion pour les six. Pour cinq d'entre eux (Amumu_4, Shaco_64, Vel'Koz_1, Yuumi_49, Nocturne_0), les
« plusieurs silhouettes » sont des accessoires du champion lui‑même (cadeau, boîte, pince, livre). Pour Xerath_12, ni l'art de
chargement ni la vignette n'ont été retrouvés dans la splash. Les six sont marqués `proof: reviewed`
(`eye-review-verify.json`), puis revérifiés : **1 988 / 1 988 passent**. Typecheck propre, 3 994 tests passent.

Mise en ligne, **seulement avec l'accord de l'utilisateur** : remplacer le dossier hébergé par
`cutout-pack-hosted-next`, puis `node ../discord-bot/node_modules/wrangler/bin/wrangler.js deploy` depuis
`cloudflare/cutouts`. Coût : aucun (fichiers statiques du Worker, moins de 20 000 fichiers). Le nouveau `_headers`
passe le cache des images de 7 jours `immutable` à 1 jour, pour qu'une image corrigée remplace l'ancienne chez les
joueurs en un jour au plus.
