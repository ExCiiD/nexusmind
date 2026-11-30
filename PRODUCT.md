# Product

<!-- impeccable:product-schema 1 -->

> Rédigé le 29/11/2026 par la session Graphic Design à partir de `docs/REFERENCE.md`,
> `docs/DECISIONS.md` et `site/DESIGN.md` (faits déjà confirmés par l'utilisateur).
> Pas d'entretien dédié : l'équipe passe par le Chief. À corriger si un point est faux.
> Mis à jour le 30/11/2026 : positionnement précisé par l'utilisateur (DECISIONS 30/11).

## Platform

web

(Application Electron pour Windows, plus une web app PWA qui reprend les mêmes écrans. Fenêtre de bureau de 1280×720 à 2560 px, cible 1440 ; la web app descend à 375 px.)

## Users

- **Tryharders de League of Legends**, surtout en soloQ, de Silver à Master, qui font déjà (ou veulent faire) un vrai travail après leurs parties. Aujourd'hui, ce travail est éparpillé entre un enregistreur, des notes de review et un suivi de progression tenus dans des outils séparés. Ils ouvrent l'app entre deux parties ou après une session, à leur bureau, souvent le soir, sur l'écran où ils jouent. Leur tâche : enregistrer, revoir et annoter leurs parties, puis suivre leur progression sur un objectif, au même endroit.
- **Novices de la review et du suivi** : des joueurs motivés qui ne savent pas encore par où commencer. Ils ont besoin d'un cadre (quoi revoir, quoi noter, quel objectif suivre) pour ne pas s'éparpiller.
- **Équipes amateur et semi-pro** (5 titulaires + subs) et leur **staff** : coach, manager, analyste, capitaine. Leurs tâches : préparer les scrims, revoir les sessions d'équipe, suivre les stats collectives, scouter les adversaires, gérer le roster et les essais de nouveaux joueurs.

## Product Purpose

Ascend est un outil d'accompagnement et de suivi de progression qui simplifie le travail post-game des tryharders : enregistrer ses parties, prendre ses notes de review et tenir son suivi de progression au même endroit, au lieu de plusieurs outils séparés. Pour ceux qui débutent dans la review et le suivi, Ascend donne un cadre (la boucle objectif → pratique → mesure → verdict) pour ne pas s'éparpiller et apprendre à se diagnostiquer seul. Les équipes y trouvent le même travail en commun.

Succès : le joueur n'a plus besoin d'autre outil pour son travail post-game, il sait quoi travailler et le mesure ; le staff prépare et revoit une session sans outil externe.

La détection des moments qui ont coûté la partie (« les trois moments ») est une feature importante qui nourrit la review. Ce n'est pas le cœur du produit ni la promesse principale.

## Positioning

Un seul endroit pour tout le travail post-game : enregistrement local de toutes les parties, review et notes sur la vidéo, objectifs et suivi de progression, et un environnement d'équipe complet (Lobby, Planning, sessions d'équipe, stats collectives, scouting). Ce qui le distingue d'une pile d'outils : tout est relié à la partie, et le joueur novice est guidé pas à pas.

L'analyse est entièrement à règles métier, déterministe et explicable (pas d'IA générative qui décide) : chaque erreur détectée cite l'heure, la lane, l'écart de gold, et peut être corrigée par le joueur. Elle alimente la review (moments clés, micro-review guidée de 45 s, Mistake Lab par tiers de gravité) sans la remplacer.

## Operating Context

- Usage hors partie seulement : **aucune information pendant la partie** (promesse publique).
- Écran de joueur, pièce souvent sombre, sessions longues ; l'app tourne à côté du client LoL.
- Données réelles : API Riot (via un proxy), timelines de parties, vidéos enregistrées en local.
- Interface en français (langue principale) et en anglais ; jargon LoL en anglais dans le français (shotcalling, spacing, trades, wave, gank, roam, cooldowns, games).

## Capabilities and Constraints

- Joueur : sessions à objectifs, enregistrement, lecteur unique avec clips, review et micro-review, Mistake Lab (tiers fatale / critique / moyenne / anodine), statistiques, Mon plan, profil.
- Équipe : groupes à rôles multiples, Lobby d'équipe (cartes à champion et skin détourés), roster lié au puuid, Champion Pool, Draft Sim, scouting, Planning et scrims, sessions d'équipe et historique, stats collectives, espace analyste, bien-être, annonces, tâches, essais.
- Thèmes de couleur choisis dans Réglages › Apparence ; fond d'écran personnalisable.
- Conformité Riot : pas de logo Riot, pas de splash art officiel en dehors des détourés validés, pas de nom de rang officiel sur le site.

## Brand Commitments

- Nom « Ascend » ; domaine asc3nd.app ; logo « A d'éclats » (`src/assets/brand/`), jamais recoloré, jamais de lueur.
- Le thème par défaut actuel (palette du site : encre #0D0A06, surface #1C140C, or #D4A24C comme seul signal) **reste disponible** ; l'utilisateur demande des thèmes sombres **en plus**.
- Le site (`site/DESIGN.md`) interdit dégradés, lueurs, emojis et phrases marketing vagues ; l'app suit la même règle.
- Les cartes joueurs du Lobby (champion et skin détourés, fonds de carte) sont validées et gardées.
- Promesse principale (site, onboarding, accueil vide) : le travail post-game simplifié et réuni au même endroit, avec un cadre pour progresser. « Les trois moments » se présente comme une feature parmi d'autres, jamais comme le titre ou la promesse unique.
- Le site n'affiche pas de chiffre de FPS (DECISIONS 30/11).

## Evidence on Hand

- Harnais d'interface `.harness/` avec données fictives (joueur « ExCiiD », équipe « Ascend Esport ») ; captures du site produites par `site/capture.cjs`.
- Aucun témoignage, chiffre d'utilisateurs ou benchmark publiable : ne pas en inventer.

## Product Principles

1. Expliquer plutôt qu'affirmer : chaque chiffre dit d'où il vient et peut être corrigé.
2. Hors partie seulement : l'app ne distrait jamais pendant une game.
3. Le joueur garde la main : ce que l'app détecte, il peut le retirer ou le requalifier.
4. Les sections forment un tout, sans liaison forcée.
5. Rapide : une page déjà chargée ne se recharge pas.

## Accessibility & Inclusion

Texte ≥ 4.5:1 et contours de contrôles ≥ 3:1 sur chaque thème ; jamais la couleur seule pour un état (victoire, défaite, gravité) ; animations coupées par `prefers-reduced-motion` ; focus clavier visible partout.
