# Démo interactive sur le site vitrine (contrat Front, 30/11/2026)

Décision : DECISIONS 30/11 « Démo interactive sur le site vitrine ». Une section du site embarque **l'app v2 réelle**
(le renderer `src/`), navigable, sur des données de démonstration étiquetées comme telles, sans compte, sans
Riot ID réel, sans aucun appel réseau. 0 € (fichiers statiques du worker `ascend-site`). Revue Cyber : CSP et isolation.

## 1. Approche

Le renderer desktop est construit une seconde fois, en **mode démo**, pour le navigateur.

| Pièce | Où | Rôle |
|---|---|---|
| Config de build | `demo/vite.config.ts` | même renderer (`@` → `src/`), même Tailwind ; `base: '/demo/'` ; `define: { __DEMO__: true }` ; sortie `site/public/demo/` |
| Entrée | `demo/index.html`, `demo/main.tsx` | bootstrap équivalent à `src/main.tsx` **sans `CloudGate`** ; installe d'abord le verrou réseau et l'API simulée, puis monte `<App />` (le vrai, `src/App.tsx`) |
| API simulée | `demo/demoApi.ts` | `window.api` = Proxy en mémoire (même mécanisme que `.harness/mockApi.ts`) ; lectures servies par le jeu de données, écritures acceptées en mémoire et perdues au rechargement ; tout ce qui demande Electron (enregistrer, ouvrir un dossier, YouTube, mise à jour, déconnexion) répond sans effet |
| Jeu de données | `demo/data/*.ts` | une histoire cohérente (§ 2) ; reprend les échantillons du harnais (`.harness/mockApi.ts`, `mockPages.ts`, `tryoutsSample.ts`, `recordPlayerMock.ts`…) pour la forme des données, puis les recouvre et les **assainit** (noms) |
| Étiquette | `demo/DemoBar.tsx` | bandeau fixe hors de l'app : « Démo · données fictives », « Quitter la démo » (`target="_top"`) |
| Script | `package.json` → `demo:build` | `vite build --config demo/vite.config.ts` ; `site:build` reste indépendant (voir § 5) |

**Le build desktop et le build web ne changent pas** : aucun fichier de `src/` ni de `web/` n'est modifié.
`__DEMO__` n'existe que dans la config démo. Si un écran a besoin d'un comportement propre à la démo, c'est fait
dans la couche démo (données, Proxy), jamais dans l'écran.

## 2. Données : une histoire de progression

Joueur fictif **Sora** (`Sora#DEMO`, EUW, main jungle), 5 semaines de jeu :

- ~60 parties, winrate qui passe d'environ 44 % (semaine 1) à 58 % (semaine 5) ; KDA, CS/min et vision en hausse.
- Sessions à objectif : « vision avant les objectifs » puis « tempo jungle » ; verdicts de session, notes.
- Reviews complètes et partielles (taux de review réel calculé par les règles du 29/11), notes horodatées.
- Erreurs avec **coût en or** (gravité v2 : fatale / grave / moyenne), dont le coût moyen baisse au fil des semaines :
  Labo d'erreurs, « Une partie revue » avec la ligne annotée et la courbe d'or.
- Stats, Mon plan (plan en cours avec axes et progression), profil.
- Équipe fictive **Lucioles** : Lobby (5 titulaires + 1 sub), Planning de la semaine, sessions d'équipe, stats
  collectives, tryouts avec deux joueurs en essai (grille par lane, onglets Équipe / SoloQ).

**Noms.** Aucun Riot ID réel, aucun nom de joueur ou d'équipe réelle. Les échantillons du harnais contiennent des
noms réels (Riot ID de l'éditeur, équipes pro) : un passage d'assainissement remplace chaque chaîne de la liste
interdite dans toutes les réponses du Proxy, et `demo:build` **échoue** si le bundle contient encore un nom de la
liste (`demo/denylist.mjs`, vérifié sur `site/public/demo/**`).

**Rang.** Le joueur et l'équipe n'ont pas de rang dans les données (pas de nom de rang officiel, pas d'emblème).

## 3. Vidéo

Pas d'enregistrement dans le navigateur. Le lecteur de replay ouvre un **clip sombre de 35 Ko** (celui du harnais,
`sample-record.mp4`, 31:12) avec un cartouche « Vidéo non incluse dans la démo » par-dessus l'image ; la timeline,
les erreurs, les notes, les bookmarks et les clips restent utilisables. L'écran « Enregistrer » montre l'état réel
de l'app sans jeu détecté. Rien n'est filmé, rien ne vient d'une vraie partie.

## 4. Aucun appel réseau ; icônes de champion hébergées sous /demo/

Les icônes de champion viennent de Data Dragon (CDN public de Riot, conditions fan-content), version figée
`16.23.1`, mais sont **hébergées sous `/demo/ddragon/`** (choix de l'utilisateur du 30/11, après la condition RGPD
de Cyber) : le navigateur d'un visiteur ne contacte jamais Riot, aucune IP ne part vers un tiers, et les textes
légaux ne changent pas. 29 icônes, 786 Ko (`demo/public/ddragon/16.23.1/img/champion/*.png`). Trois verrous :

1. **CSP** de `/demo/*` (en-tête, § 6) : `connect-src 'none'` (pas même ce site : `/api/access` reste hors
   d'atteinte, Cyber 30/11), `img-src 'self' data: blob:`, `media-src 'self' blob:`, `frame-src 'none'`. Aucun
   domaine tiers, Riot compris.
2. **Verrou JS** posé avant l'app (`demo/netLock.ts`) : `fetch` refuse tout ; la seule question de version de l'app
   (`versions.json`) reçoit la version figée sans requête. `WebSocket`, `EventSource` et `XMLHttpRequest` lèvent
   une erreur. Une URL d'icône Data Dragon de la liste hébergée (`demo/ddragon-assets.json`) est réécrite vers sa
   copie locale ; toute autre image hors origine reçoit une image vide (l'écran montre son repère sans image).
   Aucun client Supabase n'est créé dans le renderer (la sync passe par `window.api`, simulé).
3. **Preuve** : `demo/shots.mjs` parcourt 17 écrans et échoue sur toute requête hors origine, CDN de Riot compris.
   Résultat : aucune.

**Mettre la liste à jour** (nouvel écran, nouvelle saison) : changer la version figée dans `demo/netLock.ts`, puis
lancer `COLLECT=1 node demo/shots.mjs` (29 écrans, il ajoute à `ddragon-assets.json` les icônes demandées mais
absentes, sans requête), puis `node demo/fetch-ddragon.mjs` (télécharge seulement des PNG/JPEG/WebP de
`ddragon.leagueoflegends.com/cdn/`, signature vérifiée), puis `npm run demo:build`. Le dernier passage de collecte a
trouvé 0 icône manquante. Les cartes du Lobby (cut-outs hébergés) restent sans art.

## 5. Hébergement et build

- `npm run demo:build` écrit `site/public/demo/` (index.html, assets hachés, polices de l'app, clip). Fichiers
  statiques du worker `ascend-site` : 0 €, chaque requête compte dans les 100 000 / jour gratuites (une visite de
  démo ≈ 20 à 40 fichiers, cache `immutable` sur `/demo/assets/*`).
- `site:build` ne lance pas la démo (build plus lent, autres dépendances) ; il vérifie seulement que
  `public/demo/index.html` existe quand la page la met en lien. Ordre de déploiement :
  `npm run demo:build && npm run site:build`, puis le déploiement habituel.
- `noindex` sur `/demo/` (meta + `X-Robots-Tag`), pas dans le sitemap.

## 6. Intégration au site

Nouvelle section **« Essaie la démo »** (FR) / **« Try the demo »** (EN), après « Une partie revue » :

- Façade statique : titre, une phrase (« L'app complète sur des données fictives : navigue, ouvre une partie,
  regarde le suivi. »), étiquette « Démo · données fictives », bouton **« Lancer la démo »**.
- Au clic seulement, `client/demo.js` insère l'iframe (`src="/demo/?lang=fr|en"`, `title`, `loading`,
  `referrerpolicy="no-referrer"`), rendue à 1440 × 900 puis mise à l'échelle de la largeur de la section
  (`transform: scale`) : l'app garde sa mise en page de bureau. Lien « Ouvrir en plein écran » (`/demo/`).
- Sous 900 px de large : pas d'iframe, le bouton ouvre `/demo/` dans l'onglet, avec la mention « faite pour un
  écran d'ordinateur ».
- **LCP** : rien de la démo n'est chargé avant le clic (ni script, ni iframe, ni image) ; la section est sous la
  ligne de flottaison. Le LCP du site ne bouge pas.
- Fichiers : `site/src/pages/demo.mjs`, `site/src/copy/demo.mjs` (FR + EN), `site/src/styles/demo.css`,
  `site/src/client/demo.js`, plus **trois lignes d'accroche** dans des fichiers de front-site-v2 : `home.mjs`
  (insérer la section), `build.mjs` (feuille, entrée client, bloc `_headers`), `fr.mjs`/`en.mjs` (ancre de la
  barre du haut si voulue). À faire avec l'accord du Chief, après coordination avec front-site-v2.

### En-têtes (`_headers`, émis par `site/build.mjs`, revus par Cyber le 30/11)

```
/demo/*
  ! Content-Security-Policy
  ! X-Frame-Options
  Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self' data:; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'
  X-Frame-Options: SAMEORIGIN
  X-Robots-Tag: noindex

/demo/assets/*
  Cache-Control: public, max-age=31536000, immutable
```

Le `!` retire l'en-tête hérité de `/*` (sinon Cloudflare joint les deux CSP et `frame-ancestors 'none'` gagne).
La page d'accueil garde `frame-ancestors 'none'` et `DENY`. L'iframe porte
`sandbox="allow-scripts allow-same-origin allow-popups allow-top-navigation-by-user-activation"` (la dernière
pour « Quitter la démo », `target="_top"`).

**Verdict Cyber (30/11, `docs/AUDIT_SECURITE.md`) : même origine acceptée, sous conditions.**

- **C1** : le bloc `/demo/*` vient après `/*` dans `_headers` (sinon le `!` est sans effet). Fait.
- **C2** : après chaque déploiement, `curl -I https://asc3nd.app/demo/` montre une seule CSP avec
  `frame-ancestors 'self'` et `X-Frame-Options: SAMEORIGIN`, et `/` garde `'none'` et `DENY` (Chief).
- **C3** : **le jour où le site gagne un cookie ou une session, la démo passe sur `demo.asc3nd.app`**. Ce
  sous-domaine ne sert que `/demo/*` (404 sur `/api/access`), avec `frame-ancestors https://asc3nd.app`.
- **C4** : aucun secret du `.env` dans le bundle. La config démo lit son env dans `demo/` (pas de `.env`) avec le
  préfixe `ASCEND_DEMO_PUBLIC_`, qu'aucune variable n'utilise. `demo/check-bundle.mjs` fait échouer `demo:build`
  s'il trouve une valeur du `.env` ou une chaîne en forme de clé (`sk-`, `GOCSPX-`, jeton GitHub, `RGAPI-`, clé
  Supabase, JWT). Il imprime le nom de la variable, jamais la valeur.
- **C5** : `site/serve.mjs` n'applique que `/*`. La preuve passe donc par l'émulateur Cloudflare
  (`site-cloudflare-https`, port 5206 ; en HTTP le worker redirige vers HTTPS) et par `demo/serve.mjs`
  (`site-demo`), qui applique tous les blocs dans l'ordre avec `!`.
- `connect-src 'none'` va plus loin que la suggestion de Cyber (`https://asc3nd.app/demo/`) : la démo ne fait
  aucun fetch. `allow-popups-to-escape-sandbox` est retiré.
- Exception Data Dragon : validée par Cyber pour la sécurité, sous condition RGPD (l'IP du visiteur part chez Riot). Levée : les icônes sont hébergées sous `/demo/` et Riot sort de la CSP (§ 4).

## 7. Preuves attendues

- Captures `docs/audits/ui-batch-29-11/site-demo/` : section du site (avant / après clic, 1440 et 375), tableau
  de bord, Labo, une partie revue, lecteur, Stats, Mon plan, Lobby, tryouts, en FR et une ou deux en EN.
- Relevé réseau d'un parcours : seulement `/demo/*`.
- Poids : taille du premier chargement (gzip) et du dossier complet.
- `npm run check` et `npm run site:build` verts ; entrée `site-demo` dans le `launch.json` parent.

## 8. État au 30/11 (construit, non commité, non déployé)

- Fichiers : `demo/` (vite.config.ts, index.html, main.tsx, prelude.ts, netLock.ts, demoApi.ts, story.ts,
  DemoBar.tsx, VideoNotice.tsx, names.mjs, check-bundle.mjs, serve.mjs, shots.mjs, siteshots.mjs, public/sample-record.mp4) ;
  `site/src/{pages,copy,styles,client}/demo.*` ; accroches : `home.mjs` (1 import + la section), `client/main.js`
  (1 import), `build.mjs` (demo.css + bloc `_headers` du § 6), `eslint.config.mjs` (globales de `demo/*.mjs`,
  `site/public/demo/**` ignoré), `package.json` (`demo:build`), `.claude/launch.json` parent (`site-demo` port 5204, `site-cloudflare-https` port 5206).
- Noms : réécriture à la compilation des sources du harnais + passe à l'exécution sur chaque réponse (toute
  ligne de tag Riot devient `DEMO`). Seuls passages autorisés : l'éditeur nommé dans les textes légaux et le
  placeholder « Faker » du champ Riot ID, imprimés pareil par l'app desktop.
- Mesures sur l'émulateur Cloudflare (`demo/siteshots.mjs`) : 0 octet de `/demo/` avant le clic. LCP de l'accueil
  480 ms (FR, première page à froid) et 192 ms (EN). Premier chargement de la démo 2,87 Mo non compressés en 7
  fichiers : le bundle principal fait 2,6 Mo, ~825 Ko gzip, contre 2,4 Mo pour le renderer desktop seul. Le dossier
  complet pèse 4,98 Mo. Sur téléphone (375 px), le bouton mène à `/demo/` sans iframe.
- `demo/shots.mjs` : 17 écrans, aucune erreur, aucune requête hors origine (CDN de Riot compris). Les 29 icônes
  sont servies depuis `/demo/ddragon/` ; dossier complet 5,75 Mo. Les moments de chaque partie varient, avec un coût en or qui baisse au fil des semaines.
- Ordre de build : `npm run demo:build` puis `npm run site:build` (le contrôle des liens de `site:build` échoue si
  `public/demo/` manque).
- Reste : C2 (`curl -I` en production après le déploiement, Chief).
