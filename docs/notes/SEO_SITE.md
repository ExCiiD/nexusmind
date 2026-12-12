# SEO du site vitrine asc3nd.app (12/12/2026)

Demande : « commence à travailler le SEO du site (mots clé, faut qu'il apparaisse en première page Google, faut que les joueurs qui cherchent des outils de progression/coaching/management sur Google trouvent Ascend) ».

Périmètre : `site/` (source + `site/public`), servi par le worker Cloudflare `ascend-site`. Rien n'est déployé ; les corrections de la partie 4 attendent le go.

---

## 0. En bref

- **Technique** : le socle est sain. Le site est indexable, HTTPS, avec canonical et hreflang réciproques, un sitemap, une vraie 404 et des images légères. Deux défauts pèsent vraiment :
  - **le H1 se lit « AscendAAAAASCEND »** pour Google (les lettres décoratives du logo sont dans le H1) ;
  - **le site n'a qu'une page par langue**, et elle ne parle ni de scrims, ni de draft, ni de scouting, ni d'essais.
- **Contenu** : la page d'accueil raconte la progression solo et le coaching. Les requêtes « gestion d'équipe », « scrim », « draft » et « scouting » n'ont aucune page en face. C'est le plus gros manque, et c'est là qu'Ascend peut gagner le plus vite, parce que ces niches sont moins disputées que « progresser sur LoL ».
- **Notoriété** : une recherche web sur « asc3nd.app » ou « Ascend League of Legends app » ne remonte rien sur Ascend (12/12). Le site n'a aucun lien entrant connu. Le nom « Ascend » est très générique : la requête de marque devra être « Ascend LoL » ou « Ascend app LoL ».
- **Première page Google** : jamais garantie. Comptez quelques semaines pour la marque, 1 à 3 mois pour des niches FR avec une page dédiée, et 3 à 9 mois, avec des liens, pour les requêtes EN disputées (voir § 5).

---

## 1. Audit technique

État mesuré le 12/12 avec `curl` sur la production et le build local (preview `site-headers`, port 5202).

| Point | État | Impact | Action |
|---|---|---|---|
| `robots.txt` | `Allow: /` + `Sitemap:` | — | OK |
| `sitemap.xml` | 6 URL : 2 accueils + 4 légales, sans `/demo`, `/invite` ni 404 | — | OK. Il s'enrichira avec les nouvelles pages (le build les ajoute seul) |
| Indexation | Pas de `noindex` sur les pages publiques. `/demo/*` et `/invite` sont en `X-Robots-Tag: noindex` (voulu) | — | OK. **Ne jamais vider `SITE_URL`** dans `site.config.mjs` : tout le site passerait en noindex |
| HTTPS / hôte | `http://` → 301 `https://` ; `www.` → 301 apex ; HSTS | — | OK |
| Canonical | Auto-référent sur chaque page (`https://asc3nd.app/`, `/en/`…) | — | OK |
| hreflang | FR ↔ EN réciproques, chaque page se cite elle-même, `x-default` = FR sur l'accueil ; les pages légales sont aussi appariées | — | OK |
| `/en` sans slash | Répondait **307** (temporaire) vers `/en/` | Faible | **Corrigé** : 301 dans `site/worker.ts` |
| `/index.html`, `*.html` | 307 vers l'adresse propre (règle des assets Cloudflare) | Faible | Aucun lien interne ne les utilise ; on laisse en l'état |
| 404 | Vrai statut 404, page bilingue, `noindex` | — | OK |
| `<title>` | FR 104 caractères, EN 82 : tronqués dans Google, sans « coaching », « équipe » ni « review » en tête | Moyen | **Corrigé** : 62 et 60 caractères (§ 4) |
| Meta description | FR et EN autour de 200 caractères, rien sur l'équipe | Moyen | **Corrigé** : 160 et 141 caractères, avec planning, scrims, stats collectives et scouting |
| **H1** | Un seul H1, mais son texte DOM est `Ascend` + `A` + `AAAA` + `SCEND` : les lettres de l'animation du A sont dans le H1. Google lit « AscendAAAAASCEND » | **Élevé** | **Non corrigé** : ça touche le balisage de la fissure du A (décision 11/12 « on ne touche pas »). Proposition § 3.1 |
| H2 | « Définis ton plan de progression », « Revois ta partie en 5 minutes », « Crée un cadre pour ton équipe »… Ils sont clairs, mais ne nomment jamais LoL, ni review, coaching, scrim ou draft | Moyen | Pages dédiées (§ 3.2). L'accueil peut garder ses titres |
| Données structurées | Un seul `SoftwareApplication`, sans `url`, éditeur ni image | Moyen | **Corrigé** : `@graph` avec `Organization`, `WebSite`, `SoftwareApplication` (url, image, éditeur) et `FAQPage` (les 4 vraies questions de la page, texte identique). **Aucune note, aucun avis, aucun nombre d'utilisateurs** |
| FAQPage | Depuis 2023, Google n'affiche plus les FAQ enrichies que pour des sites officiels de santé ou d'État. Le balisage reste valide et aide Bing et les moteurs IA | Faible | Fait. Ne rien en attendre dans Google |
| Images | 15 images, toutes avec `alt` (vides pour Yi et Viktor, décoratifs : correct), WebP de moins de 100 Ko, `width` et `height` posés (pas de CLS), `loading="lazy"` sauf les 6 cartes | Faible | Les 6 cartes (≈ 0,5 Mo) se chargent tout de suite à cause d'un bug Chromium sur les faces 3D. Piste : `fetchpriority="low"` |
| Poids | HTML 29 Ko, CSS 35 Ko, JS 8 Ko, 2 polices préchargées. Le LCP est le texte du hero | — | Bon a priori. **Core Web Vitals non mesurés sur la prod** : PageSpeed Insights, gratuit, à lancer après le déploiement |
| Liens internes | Navbar et footer vers des ancres de l'accueil, les pages légales et l'app web. Pas de page orpheline | — | À enrichir avec les pages du § 3 |
| Open Graph / Twitter | Titre, description, image 1200 × 630 par langue | — | OK |
| Mobile | Viewport, menu replié, mise en page responsive | — | OK |
| Search Console | Un fichier de vérification Google existe (`/googlec7dae68e8dccf3cd.html`, posé le 21/11 pour YouTube) : une propriété « préfixe d'URL » existe peut-être déjà | — | Actions de l'utilisateur, § 3.5 |

## 2. Contenu : ce qui manque par intention

| Intention de recherche | Ce que la page actuelle couvre | Ce qui manque |
|---|---|---|
| Progresser seul (review, suivi, plan) | Bien couvert : Mon plan, sessions, micro-review, Labo d'erreurs, stats | Une page dédiée, avec les mots que les gens tapent : « review de partie », « enregistrer ses parties », « suivi de progression » |
| Coaching (le coach qui suit ses joueurs) | Une phrase dans « Revue » et la section Équipe (Suivi équipe) | Une page « pour les coachs » : review partagée et verdict, objectifs fixés par le coach, Suivi équipe, ordre du jour des séances |
| Gestion d'équipe / management | Section 05 : Suivi équipe et Lobby | **Absent** : Planning, scrims, sessions d'équipe, stats collectives, essais (tryouts), rôles du staff, bot Discord |
| Draft | **Absent** | Draft Sim (préparation, Réponses), salle de draft en ligne liée au scrim, fearless |
| Scouting | **Absent** | Scouting par groupe, dossier adverse (en précisant qu'il est supprimé après 1 mois) |
| Confiance (« est-ce un cheat », Vanguard) | FAQ, claire | OK. À relier depuis chaque nouvelle page |

---

## 3. Mots-clés

**Sources et limites.** Aucun outil payant n'a été utilisé (règle des 0 €), et je n'ai **aucun chiffre de volume mesuré**. Les colonnes « volume » et « difficulté » sont des **estimations** tirées de :

- la lecture des premières pages de résultats (recherches web du 12/12) ;
- la taille connue des sites qui les occupent.

Pour des chiffres réels, trois outils gratuits :

1. **Google Keyword Planner**, qui demande un compte Google Ads sans payer de campagne ;
2. **Google Trends** ;
3. surtout **Search Console**, qui donne les vraies requêtes 4 à 6 semaines après l'indexation.

Échelle : volume **bas** (quelques dizaines par mois), **moyen** (centaines), **haut** (milliers et plus). Difficulté **faible** (forums, petits outils en page 1), **moyenne** (outils établis mais spécialisés), **forte** (Mobalytics, op.gg, médias).

### 3.1 Concurrence observée en page 1 (12/12)

- **Progression et stats** : Mobalytics, op.gg, Porofessor, deeplol, League Tracker (tracker.gg). En FR, les guides Millenium et WeCoach occupent « progresser sur LoL ».
- **Enregistrement et review** :
  - Outplayed (Overwolf, gratuit) ;
  - Insights Capture (insights.gg) ;
  - MIAPIN.GG (payant dès 14,99 $/mois) ;
  - Omnicoach ;
  - LeagueRecord (open source) ;
  - Revu.
- **Coaching** : en FR, la requête « coaching LoL » renvoie surtout vers des **services de coachs** (WeCoach, Fiverr, Metafy). L'intention n'est pas celle d'un outil.
- **Gestion d'équipe et scrims** :
  - Guild Order (Scrim Board) ;
  - Esports Planner ;
  - TeamLinkt ;
  - des modèles ClickUp ou Airtable ;
  - côté pros, Shadow et le Team Data Portal de Riot.

  Aucun outil francophone ne ressort. **C'est la meilleure ouverture.**
- **Draft** : Drafter.lol en tête, puis WeDraft et ProComps (Overwolf), des simulateurs open source et Draft Battle.
- **Scouting** : Porofessor, Facecheck et LoLwiz (overlays en partie), l'outil Clash de lolvvv, WeDraft et DEEPLOL Pro.

### 3.2 Tableau par intention

| Intention | Requête FR | Requête EN | Volume prob. | Difficulté | Visable vite ? |
|---|---|---|---|---|---|
| Marque | ascend lol, ascend app lol | ascend lol app | bas | faible (si on prend le mot LoL) | **Oui**, dès l'indexation |
| Progression | outil progression lol | lol progress tracker | moyen | forte | Non (Mobalytics…) |
| Progression | review partie lol, faire la review de ses games | lol vod review tool, league game review app | bas-moyen | moyenne | **Oui en FR** avec une page dédiée |
| Progression | enregistrer ses parties lol | league of legends game recorder | moyen | moyenne-forte (Outplayed) | Moyen terme |
| Progression | améliorer son elo, progresser sur lol | how to climb in league | haut | forte (médias, guides) | **Non** : c'est une intention de guide, il faudrait un blog |
| Coaching | outil coach lol, logiciel coaching lol | lol coaching tool, league coach app | bas | moyenne | **Oui en FR** |
| Coaching | coaching lol | league coaching | haut | forte, et l'intention est « acheter un coach » | Non, et pas la bonne cible |
| Management | gestion équipe lol, outil management équipe esport | lol team management tool, esports team management software | bas | faible-moyenne | **Oui**, surtout en FR |
| Management | planning scrim lol, organiser des scrims | lol scrim scheduler, scrim planner | bas | faible | **Oui** |
| Management | essais joueurs équipe lol, tryouts lol | lol team tryouts tool | bas | faible | **Oui** (niche) |
| Draft | draft tool lol, simulateur de draft lol | lol draft tool, draft simulator, fearless draft tool | moyen | forte (drafter.lol) | Moyen terme. « fearless draft » est plus atteignable |
| Scouting | scouting lol équipe adverse | lol scouting tool, clash scouting | bas-moyen | moyenne | Moyen terme |

### 3.3 Top 10 des mots-clés visés

Classés par chance réelle, pas par volume :

1. ascend lol (marque, FR et EN)
2. gestion équipe lol / lol team management tool
3. planning scrim lol / lol scrim scheduler
4. outil coach lol / lol coaching tool
5. review partie lol / league game review app
6. tryouts équipe lol / lol team tryouts
7. fearless draft tool (FR et EN)
8. scouting équipe lol / lol scouting tool
9. enregistrer ses parties lol / league of legends game recorder
10. suivi progression lol / lol progress tracker (le plus disputé, visé en dernier)

« améliorer son elo » et « coaching lol » ne sont **pas** retenus : ce sont des intentions de guide ou d'achat de coach, et les médias les tiennent.

---

## 4. Corrections faites (non déployées)

Fichiers touchés :

- `site/src/copy/fr.mjs` et `site/src/copy/en.mjs` : `meta.title`, `meta.description`, `meta.jsonLd` ;
- `site/build.mjs` : JSON-LD ;
- `site/worker.ts` : redirection `/en` ;
- `site/public/*` reconstruit.

| Avant | Après |
|---|---|
| FR title (104 c.) « Ascend — l'enregistrement, la review et le suivi de progression de tes parties de LoL, au même endroit » | « Ascend : review LoL, suivi de progression et coaching d'équipe » (62 c.) |
| EN title (82 c.) « Ascend — recording, review and progress tracking for your LoL games, in one place » | « Ascend: LoL game review, progress tracking and team coaching » (60 c.) |
| FR description (~205 c.) | « Ascend enregistre tes parties de LoL et guide ta review. Pour ton coach et ton équipe : planning, scrims, stats collectives et scouting. Windows, bêta gratuite. » (160 c.) |
| EN description (~200 c.) | « Ascend records your LoL games and guides your review. For your coach and team: schedule, scrims, team stats and scouting. Windows, free beta. » (141 c.) |
| JSON-LD : `SoftwareApplication` seul | `Organization` (sameAs : le dépôt GitHub public des releases), `WebSite`, `SoftwareApplication` (url, image, éditeur, description avec les fonctions d'équipe), `FAQPage` (les 4 questions affichées) |
| `/en` → 307 | `/en` → 301 (`site/worker.ts`) |

Chaque fonction citée est dans `docs/REFERENCE.md` : enregistrement, review, planning, scrims, stats collectives, Draft Sim, scouting. « Gratuite » reprend la FAQ : « gratuit pendant la bêta ».

**Vérifié en local** (`site-headers`, 5202) :

- le build passe tous ses contrôles ;
- les titres FR et EN sont les bons ;
- le JSON-LD se lit et contient ses 4 types ;
- toutes les images ont un `alt` ;
- une page inconnue répond 404 ;
- aucune erreur console.

La redirection du worker n'est pas testable avec `serve.mjs` : son bundle compile, et on la vérifiera avec `curl -I https://asc3nd.app/en` après le déploiement.

**À savoir avant de déployer** : `site/public` n'avait pas été reconstruit depuis des changements de source déjà commités. Le rebuild embarque donc aussi :

- les **Conditions d'utilisation 0.4 du 12/12** (nouvel article « Propriété d'Ascend »), FR et EN ;
- le lien de téléchargement **v2.0.0-beta.4** sur le dépôt `ExCiiD/ascend`.

Un déploiement du site publierait ces deux choses en même temps que le SEO.

---

## 5. Plan d'action

### 5.1 À valider : le H1 (sans toucher à la fissure)

Le H1 doit se lire « Ascend » plus une phrase, pas « AscendAAAAASCEND ». Proposition : sortir du `<h1>` le bloc des lettres décoratives (`.v3-letters`, déjà `aria-hidden`) et le mettre dans un `<div>` frère, sans changer une classe ni une règle CSS. Le dessin et l'animation du A restent identiques au pixel près.

Le H1 deviendrait alors :

- **A** (rien de visible ne change) : un texte réservé aux lecteurs d'écran, « Ascend, l'outil de review et de progression pour League of Legends ». C'est légitime pour l'accessibilité, mais Google donne moins de poids à un texte caché.
- **B** (recommandé) : une **ligne visible** sous le logo, dans le H1, à la place du texte actuel « Un outil pour t'offrir un cadre et rendre tout le travail hors game plus facile ». Propositions à valider :
  - « L'outil de review et de suivi de progression pour League of Legends. Pour toi, ton coach et ton équipe. »
  - EN : « The review and progress tracking tool for League of Legends. For you, your coach and your team. »

### 5.2 Pages à créer : textes à valider avant toute écriture

Ces pages vont contre la décision du 29/11 (refonte v2 : une seule page par langue, anciennes pages produit redirigées). Il faut une nouvelle décision. Je propose **4 paires FR/EN**, chacune centrée sur une intention, avec de vraies captures de l'app (build de démo, données fictives étiquetées) et sans répéter l'accueil.

| Page | FR | EN | Requêtes visées | Contenu (vrai, vérifiable) |
|---|---|---|---|---|
| Progression | `/review-progression-lol` | `/en/lol-review-progress-tracker` | review partie lol, enregistrer ses parties, suivi progression | enregistrement auto à chaque partie, micro-review des 3 moments, Labo d'erreurs, Mon plan et bilan, stats d'habitudes |
| Coaching | `/outil-coach-lol` | `/en/lol-coaching-tool` | outil coach lol, lol coaching tool | review envoyée au coach et son verdict, objectifs du coach, Suivi équipe (points à travailler, KPI suivis, avis des joueurs, ordre du jour), app web pour le coach sur tout appareil |
| Équipe et management | `/gestion-equipe-lol` | `/en/lol-team-management` | gestion équipe lol, planning scrim, tryouts | Planning, scrims et tournois, sessions d'équipe auto, stats collectives, essais (tryouts) et comparaison de candidats (en cours de dev, à n'annoncer qu'une fois publié), rôles du staff, bot Discord, Lobby |
| Draft et scouting | `/draft-scouting-lol` | `/en/lol-draft-scouting-tool` | fearless draft tool, simulateur draft, scouting lol | Draft Sim et ses Réponses, salle de draft en ligne liée au scrim (fearless par défaut), scouting par groupe, dossier adverse (supprimé après 1 mois) |

Règles pour ces pages :

- Un H1 qui contient la requête, un title de 60 caractères au plus, une description de 160 au plus.
- Les mots des joueurs : « review », « scrim », « draft », « fearless » restent en anglais.
- Un CTA « Télécharger » ou « Demander l'accès », et un lien vers la FAQ « Est-ce un cheat ».
- Aucune promesse de gain d'elo, aucun chiffre d'utilisateurs, aucun avis.
- Le build ajoute les pages au sitemap et vérifie leurs liens tout seul. Il faudra ajouter leurs paires hreflang dans `build.mjs`.
- Les textes seront écrits avec la skill `copywriting` puis soumis à l'utilisateur. **Rien n'est écrit tant qu'il n'a pas validé le principe.**

### 5.3 Maillage interne

- Accueil : chaque section renvoie à sa page (« 03 · Revue » → Progression, « 05 · Équipe » → Équipe…). La navbar garde son format ; le footer gagne une colonne « Pour qui » (Joueurs, Coachs, Équipes, Draft).
- Chaque page renvoie aux trois autres, à la démo, à la FAQ et à l'accès bêta.
- Les liens portent les mots de la page visée (« outil de gestion d'équipe »), pas « en savoir plus ».
- Les anciennes adresses (`/entrainement-solo`, `/environnement-equipe`, `/en/solo-training`, `/en/team-environment`) redirigent aujourd'hui vers l'accueil. Une fois les nouvelles pages en ligne, il vaut mieux les rediriger vers la page qui leur correspond.

### 5.4 Netlinking légitime (aucun achat de liens)

Par ordre d'effort :

1. **Ce qu'on contrôle déjà** :
   - le README et la page des releases de `github.com/ExCiiD/ascend` : un lien vers asc3nd.app ;
   - la description du serveur Discord d'Ascend et du bot ;
   - la chaîne YouTube des clips, si elle est publique.
2. **Annuaires d'outils gratuits** :
   - AlternativeTo : fiche Ascend, « alternative à » Outplayed, Insights et drafter.lol ;
   - Product Hunt : à garder pour l'ouverture de la bêta, un seul lancement ;
   - les listes « awesome » sur GitHub (par exemple awesome-lcu, si Ascend entre dans leur cadre).
3. **Reddit**, en respectant les règles anti-autopromo de chaque sub (lire leurs règles avant chaque post) :
   - r/leagueoflegends ;
   - r/summonerschool, pour un post utile sur la review avec l'outil en mention ;
   - r/CompetitiveLoL et r/LeagueOfLegendsFR (ou leurs équivalents) ;
   - les subs d'équipes amateurs.

   Un compte qui ne poste que sa promo se fait bannir : participer d'abord.
4. **Discord et ligues amateurs FR** : serveurs de ligues et de tournois amateurs (organisateurs Toornament, Leamateur), serveurs de coaching. Ascend importe déjà leurs brackets, ce qui donne un vrai argument pour leur parler.
5. **Presse esport** (Millenium, Breakflip, Dexerto FR, Esports.net FR ; Dot Esports et Esports Insider en EN) : seulement avec une vraie nouvelle, comme l'ouverture de la bêta, le Drafter gratuit ou une v2.0. Un communiqué court, des captures et un lien.
6. **Créateurs et coachs** : proposer l'accès à des coachs et à des créateurs FR. Un lien de leur part vaut plus que dix annuaires.

### 5.5 Ce que l'utilisateur doit faire lui-même

1. **Google Search Console** (gratuit) :
   - ajouter une propriété **« Domaine »** `asc3nd.app`. La vérification se fait par un **enregistrement TXT** dans la zone DNS Cloudflare : Google donne la valeur, il faut la coller dans Cloudflare › DNS › Ajouter un enregistrement TXT ;
   - une propriété « préfixe d'URL » `https://asc3nd.app/` existe peut-être déjà (fichier de vérification du 21/11) ; la propriété Domaine couvre en plus `www` et `app.` ;
   - puis **Sitemaps** : soumettre `https://asc3nd.app/sitemap.xml` ;
   - puis **Inspection de l'URL** : demander l'indexation de `/` et `/en/` après le déploiement.
2. **Bing Webmaster Tools** (gratuit) : se connecter avec le même compte Google et choisir « Importer depuis Google Search Console ». Bing nourrit aussi ChatGPT et Copilot.
3. **Donner le go** pour déployer le site (corrections du § 4, avec les CGU 0.4 et la beta.4).
4. **Décider** : H1 A ou B (§ 5.1) ; le principe des 4 pages (§ 5.2).
5. Plus tard : créer les fiches d'annuaires et les posts communautaires. C'est son compte et sa voix, et c'est la règle « rien de publié sans son go ».

### 5.6 Délais réalistes

| Objectif | Délai probable | Condition |
|---|---|---|
| Site indexé, marque « ascend lol » en page 1 | 1 à 3 semaines | Search Console + sitemap soumis |
| Niches FR (gestion équipe lol, planning scrim, outil coach lol, tryouts) en page 1 | 1 à 3 mois | Pages dédiées en ligne + quelques liens communautaires |
| Requêtes EN de niche (lol team management tool, fearless draft tool) | 3 à 6 mois | Pages EN + liens (Reddit, annuaires) |
| Requêtes disputées (lol progress tracker, game recorder, draft tool) | 6 à 12 mois, sans garantie | Liens de presse ou de créateurs, contenu régulier |
| « améliorer son elo », « coaching lol » | Pas visé | Demanderait un blog de guides et des mois de publication |

Mesure : Search Console (impressions, position moyenne par requête) toutes les deux semaines après l'indexation. On ajuste les titres des pages qui sont entre la 8e et la 20e place.

---

Sources des observations du § 3 (recherches du 12/12/2026) :

- WeCoach, outils du coach LoL : https://wecoach.gg/fr/blog/article/5-tools-every-league-of-legends-coach-should-use
- Insights.gg, LoL : https://insights.gg/games/league-of-legends
- Revu : https://revu-site.pages.dev/learn
- Outplayed : https://www.overwolf.com/app/overwolf-outplayed
- MIAPIN.GG : https://www.overwolf.com/app/miapin.gg-miapin.gg
- Guild Order, Scrim Board : https://guildorder.com/fr/plugins/league-scrim-board?game=league
- Esports Planner : https://sourceforge.net/software/product/Esports-Planner/
- WeDraft : https://www.overwolf.com/app/wedraft-wedraft
- Drafter : https://drafter-n0nu.onrender.com
- Outil Clash de lolvvv : https://www.gosugamers.net/lol/news/51960-lolvvv-com-upgraded-their-clash-scouting-feature-based-on-feedback-from-the-reddit-community
- DEEPLOL Pro : https://pro.deeplol.gg
- Team Data Portal de Riot : https://lolesports.com/news/how-secure-data-is-leveling-up-lol-esports-professional-competition
- Esports.net FR : https://www.esports.net/fr/actualites/lol/nouvelle-regle-coaching-en-jeu/

---

## 6. Suite du 12/12 : décisions appliquées (non déployées)

Décisions de l'utilisateur relayées par le Chief : H1 option B, et les 4 pages dédiées en FR et EN, qui remplacent la règle du 29/11 « une page par langue ».

**H1 de l'accueil.**
- Le H1 est maintenant la phrase visible sous le logo (`hero.lead`, FR et EN).
- Le logo A S C E N D est passé dans un `<p>`, avec les mêmes classes. Une règle `h1.v3-lead` garde à la phrase l'apparence du paragraphe qu'elle remplace.
- Contrôle pixel (`captures/seo-1212/before` et `after`, scripts `.harness/_seohero1212.mjs` et `_seodiff1212*.cjs`) :
  - 1920, 1440 et 390 en EN, 1920 et 1440 en FR : logo au repos et A fissuré identiques, 0 pixel différent ;
  - **390 FR** : la phrase prend 3 lignes au lieu de 2, et le bloc centré remonte de 13 px. Le dessin du A au repos est identique (écart maximal 3/255 sur les lettres). Au survol, 20 pixels d'anticrénelage changent, à cause de la nouvelle position sous-pixel.

**Pages.**
- Textes : `site/src/copy/pages.mjs`. Rendu : `site/src/pages/topic.mjs`. Médias : `site/public/media/pages`, tirés de la démo (données fictives étiquetées), via `.harness/_seoscreens1212.mjs` et `_seomedia1212.cjs`.
- Ajoutées au sitemap, avec les paires hreflang FR/EN et `x-default` en FR, et un JSON-LD `WebPage`.
- Liens vers ces pages : depuis l'accueil (sections Plan, Suivi, Équipe) et depuis une colonne « Pour qui » dans le pied de page de toutes les pages.
- Les anciennes adresses `/entrainement-solo` et `/environnement-equipe` (et leurs versions EN) redirigent maintenant en 301 vers la page Progression ou Équipe correspondante.

**Volontairement absents des textes**, en attendant une confirmation de leur mise en ligne :
- la salle de draft en ligne (Drafter) ;
- le sous-onglet « Réponses » de Draft Sim ;
- le scouting léger de la beta.4 ;
- la comparaison des essais et l'évaluation des joueurs (en développement).

**Vérifié** à 1440 et 390 : aucun débordement horizontal, aucune erreur console. Captures : `captures/seo-1212/pages`.

**Mise à jour du 12/12 (confirmations du Chief).**
- Le Drafter et Draft Sim › Réponses et Compositions sont publiés depuis la beta.3, le scouting léger depuis la beta.4. La page Draft les cite désormais, avec 5 sections : Draft Sim, Réponses, salle de draft en ligne, scouting, Journal et stats.
- Toutes les captures des pages viennent maintenant d'un build de démo du code actuel (v2.0.0-beta.4, données fictives étiquetées). Ce build a été fait dans un dossier temporaire : `site/public/demo` n'a pas été touché et reste en beta.1.
- Ce build a été fait dans le dossier partagé, avec le travail non commité d'une autre session (essais). Aucun écran d'essai n'apparaît sur les captures.
- La salle de draft n'a **pas de capture** : il faudrait le worker `draft-room` en local et des noms d'équipe fictifs. Les captures du dossier Drafter sont des maquettes, avec des noms réels et la v0.2.0 : elles sont écartées.

## 7. Champions détourés (12/12)

Choix validé par l'utilisateur, via le Chief : Lee Sin God Fist pour Progression, Jarvan IV Victorious pour Gestion d'équipe, Azir (skin de base) pour Draft.

**Détourage.**
- Même méthode que pour Yi et Viktor : BiRefNet lite sur CPU seulement, 2 threads, priorité basse, un champion à la fois. Environ 21 s de calcul par champion, sans GPU.
- Finition : `.harness/_champfinish1212.cjs`. On y a ajouté deux règles de nettoyage et des fondus intégrés à l'image :
  - effacer, dans un polygone, ce qui est semi-transparent (la bannière de Jarvan IV) en gardant ce qui est plein (sa lance) ;
  - effacer par couleur ;
  - un fondu en bas pour chacun, et un fondu en haut pour Jarvan IV, dont la lance et la hampe touchent le bord haut du splash.
- Médias : `site/public/media/champions` (`.harness/_champmedia1212.cjs`). Taille native, sans agrandissement par IA : Lee Sin pèse 39 Ko, Jarvan IV 52 Ko.

**Intégration.**
- Chaque champion est placé dans le bloc « Aussi dans Ascend », à droite des liens, posé sur le bord bas de la section. Il est en lazy-load, décoratif (`aria-hidden`), et toujours sous la ligne de flottaison : il ne compte pas dans le LCP.
- En dessous de 64rem de large, il passe sous la liste des liens.
- Mesuré à 1440 et 1100 : aucun chevauchement entre l'image et la liste. Le débordement est contenu par la section.

**Azir n'est pas livré.**
- Le fond du splash est crème et lumineux, très proche de son or.
- La pointe de sa lance, fendue en deux et détachée du manche, ressort avec des bords déchirés.
- Le sable de sa main levée reste granuleux, et ses jambes se fondent dans le sable du tableau.
- La page Draft n'a donc pas de champion pour l'instant. Capture du résultat refusé : `champions-1212/azir-refuse.png`, dans les notes du Chief.
- Alternative possible : un essai d'Orianna Victorious (`orianna-essai.png`) est presque propre. Il reste une tache grise sous son bras et le haut de l'anneau de sa sphère, coupé par le bord du splash : environ 5 minutes de finition.

## 8. Écart avec HexCore (règle du 12/12) : propositions, rien n'est appliqué

Pages de HexCore lues le 12/12 (hexcore.gg et hexcore.gg/features) :
- title « League of Legends Team Management Platform » ;
- description « Roster, scrim calendar, champion pools, compositions and performance analytics - all in one place » ;
- H1 « The only tool your League of Legends team needs » ;
- 6 outils : Calendar, Draft, Prepare, History, Statistics, Discord bot ;
- « It all starts on one calendar », « The best slot, found for you » ;
- leur Draft Kit : « the picks you open with, who each one plays well with lane by lane, their pick, your answer » ;
- Prepare : « Paste the other team's op.gg, HexCore reads their pools ».

### Ce qui ressemble

| Page | Ressemblance | Gravité |
|---|---|---|
| Gestion d'équipe | Title « LoL team management: schedule, scrims and stats » ≈ leur title + leur description. Plan Planning → Sessions → Stats ≈ leurs Calendar → History → Statistics. Ouverture « Un planning qui part des dispos » ≈ « It all starts on one calendar ». | **Forte** |
| Draft et scouting | Section Réponses (« menaces, réponses, synergies ») ≈ leur Draft Kit. Scouting « depuis un multi-link » ≈ leur Prepare avec un op.gg. | Moyenne |
| Accueil (meta description) | La liste « planning, scrims, stats collectives et scouting » ≈ leur liste de fonctions. | Faible |
| Coaching | Le « rapport hebdo » rappelle leur « weekly recap ». Le contenu est différent : le nôtre parle des reviews, de l'erreur principale et des objectifs. | Faible |
| Progression | HexCore n'a rien pour le joueur seul. | Aucune |

### Corrections proposées

**Gestion d'équipe.** L'accroche part du joueur et remonte au staff.
- Title FR : « Équipe LoL : reviews des joueurs, essais et scrims | Ascend ».
- Title EN : « LoL team: player reviews, tryouts and scrims | Ascend ».
- Description FR : « Chaque joueur review ses parties dans Ascend ; le staff voit ce travail, suit les joueurs à l'essai et retrouve chaque scrim avec ses moments à revoir. Bêta gratuite. »
- H1 FR : « Une équipe LoL où le travail de chaque joueur remonte au staff ».
- Lead FR : « Tes joueurs enregistrent et reviewent leurs parties dans Ascend. Le staff voit ce travail, suit les essais et retrouve chaque scrim, partie par partie. »
- Nouvel ordre des sections :
  1. « Le travail des joueurs, sous les yeux du staff » (tableau du staff : reviews, erreur dominante, objectif, forme) ;
  2. « Les joueurs à l'essai, avec leurs parties » (l'onglet Essais : un joueur à l'essai voit ses parties remonter dès que son compte est lié, et rien de plus tant que la comparaison n'est pas publiée) ;
  3. « Chaque scrim, partie par partie » (sessions d'équipe enregistrées par l'app des joueurs, moments à revoir) ;
  4. « La semaine et ses drafts » (planning, avec le lien du Drafter sur chaque scrim) ;
  5. les stats collectives, en dernier.
- Lien dans le pied de page : « Équipe : reviews des joueurs, essais et scrims ».

**Draft et scouting.** L'accroche devient le Drafter en ligne et ce qui le relie à la préparation.
- Title FR : « Drafter LoL en ligne, fearless, lié à tes scrims | Ascend ».
- Title EN : « Online LoL drafter, fearless, tied to your scrims | Ascend ».
- Ordre : la salle de draft passe en premier, puis Draft Sim.
- La section Réponses devient « Ta préparation, dans la salle de draft » : le coach prépare ses réponses dans Draft Sim, et pendant la draft en ligne, seul le responsable de ton équipe les voit en bulles d'aide, sans pop-up. On quitte le registre « leur pick, ta réponse ».
- Scouting : mettre en avant le scouting léger, avec le rang et le pool tirés des maîtrises en quelques secondes, plutôt que l'import par multi-link.

**Accueil, meta description.**
- FR : « Ascend enregistre tes parties de LoL et guide ta review. Ton coach voit ton travail, ton équipe draft en ligne et suit ses essais. Windows, bêta gratuite. » (≈ 150 caractères).
- EN à l'identique.

**Coaching.** Renommer la section « Le rapport de la semaine » en « Le bilan de tes joueurs, chaque semaine ». Le reste est déjà propre à Ascend.

**Champions, état final (12/12).**
- Un champion par page : Lee Sin God Fist (Progression), Leona Solar Eclipse (Gestion d'équipe), Swain Chosen of the Wolf (Draft). La page Coaching n'en a pas.
- Chacun est placé sous le texte de la 2e section de sa page, dans la colonne du texte. Il est en lazy-load, n'apparaît jamais dans le hero, et ses fondus sont intégrés à l'image (`_champfinish1212.cjs`).
- Jarvan IV a été retiré, et Azir a été refusé : son détourage n'était pas propre.
