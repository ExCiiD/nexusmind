# Ascend — import de bracket (extension navigateur)

DECISIONS 06/12/2026 « Import de brackets sans payer ». Manifest V3, Firefox (121+) et Chromium (Chrome, Edge, 121+).

## Ce qu'elle fait

Un clic sur son bouton, sur la page d'un bracket :

1. elle lit la page affichée, et rien d'autre (`activeTab` : l'onglet cliqué, au moment du clic) :
   - **Leamateur** (`lol.leamateur.pro`, page Playoffs) : lecteur dédié (une carte par match, noms, scores, tours) ;
   - **Toornament** (`play.toornament.com`, page d'une phase) : lecteur dédié (`.bracket-container`, « WB / LB Round n », grande finale) ;
   - pages de **poules** (classement, matchs de chaque tour ou semaine, liste « Matchs ») : mêmes lecteurs, poules à part ;
   - **autre site** : mode générique, chaque texte visible avec sa position ; l'app reconstruit le bracket (colonnes = tours, paires = matchs, nombres = scores) ;
2. elle ouvre un lien `ascend://bracket-import?d=…` (JSON compressé) ; le navigateur demande d'ouvrir Ascend ;
3. Ascend ouvre Management › Tournois : le staff choisit le tournoi et **vérifie / corrige** le bracket avant tout enregistrement.

Aucun appel réseau, aucun stockage, aucune autre permission (`scripting` sert seulement à lancer la lecture dans l'onglet cliqué).
Un bracket trop grand pour un lien (plus de 30 000 caractères) : l'extension le dit ; copier le texte de la page et le coller dans
Ascend (Paramétrage du tournoi › Importer › Texte copié).

## Fiche et confidentialité

`STORE.md` : nom, résumé et description (FR / EN). DECISIONS 06/12 « Confidentialité des tournois » : ni le nom ni le logo de
Toornament ou de Leamateur dans le nom, l'icône ou les captures (cités seulement dans la description). L'extension ne lit pas les
rosters ; ceux que l'import par lien lit ne sont gardés que pour les équipes que la nôtre peut encore croiser.

## Installer (sans store)

- **Firefox** : `about:debugging#/runtime/this-firefox` › « Charger un module complémentaire temporaire » › choisir `manifest.json`.
  Pour une installation durable : signature gratuite sur addons.mozilla.org (en « non listé »), avec l'accord de l'utilisateur.
- **Chrome / Edge** : `chrome://extensions` (ou `edge://extensions`) › « Mode développeur » › « Charger l'extension non empaquetée » › ce dossier.
- **Pas de Chrome Web Store** (5 $) sans l'accord de l'utilisateur ; Edge Add-ons et addons.mozilla.org sont gratuits.

Le lien `ascend://` n'est enregistré que par l'app installée (installateur NSIS, `electron-builder.yml` › `protocols`) ou par
l'app en développement au démarrage (`electron/main/bracketDeepLink.ts`).

## Chrome Web Store

`PUBLISH.md` : les étapes du tableau de bord, champ par champ (compte et paiement : l'utilisateur). Paquet : `node scripts/build-extension.mjs`
(vérifie les règles du store, écrit `release/browser-extension/ascend-bracket-chrome-<version>.zip`). Captures et vignettes : `store-screenshots/`
(`.harness/_storeshots.mjs`).

## Fichiers

- `manifest.json` : MV3, `activeTab` + `scripting`, arrière-plan `background.js` (service worker sur Chromium, script sur Firefox).
- `background.js` : au clic, injecte `reader.js`, puis ouvre le lien `ascend://` rendu (et seulement ce schéma).
- `reader.js` : les trois lecteurs, la compression (deflate-raw), le lien. Même contrat que `src/lib/bracketDeepLinkCore.ts`.
- `icon-16/32/48/128.png` : l'icône de l'app réduite.
- `_locales/fr|en/messages.json` : nom, description et messages (français par défaut).

Tests : `tests/unit/bracketDeepLink.test.ts` (le contrat du lien), `tests/unit/bracketText.test.ts` (le moteur, dont deux pages réelles
lues le 06/12 en mode générique), `.harness/_extreader.mts` (le lecteur sur les vraies pages Leamateur et Toornament, `npx tsx`).
