# Publier l'extension sur le Chrome Web Store

DECISIONS 07/12/2026 « Extension publiée sur le Chrome Web Store » : **tu crées le compte développeur et tu paies les 5 $
toi-même**. Claude ne touche ni au paiement ni au compte. Tout le reste est prêt ici.

> **Ne soumets qu'une fois la politique de confidentialité 0.5 en ligne** (`https://asc3nd.app/confidentialite` affiche
> « Version 0.5 »), et **décoche « Publish automatically after review »** au moment de soumettre (§ 7). La fiche renvoie
> à cette politique ; elle doit déjà décrire l'extension quand Google la relit et quand le public la voit.

## Ce qui est prêt

| Quoi | Où |
|---|---|
| Paquet à téléverser | `release/browser-extension/ascend-bracket-chrome-0.2.0.zip` (refaire : `node scripts/build-extension.mjs`) |
| Icône de la fiche 128×128 | `browser-extension/icon-128.png` |
| Captures 1280×800 (FR et EN, 3 chacune) | `browser-extension/store-screenshots/fr-*.png`, `en-*.png` (refaire : `.harness/_storeshots.mjs`) |
| Petite vignette promo 440×280 (FR et EN) | `browser-extension/store-screenshots/fr-promo-440x280.png`, `en-promo-440x280.png` |
| Textes de la fiche (FR / EN) | `browser-extension/STORE.md` |
| Politique de confidentialité | `https://asc3nd.app/confidentialite` (FR), `https://asc3nd.app/en/privacy` (EN) |

`scripts/build-extension.mjs` vérifie le paquet avant de le zipper. Il refuse le build si une de ces règles casse :
- Manifest V3, avec seulement les permissions `activeTab` et `scripting`.
- Aucun accès à un site (`host_permissions`), aucun script injecté d'office.
- Icônes 16, 32, 48 et 128 présentes, chacune à la bonne taille.
- Nom de 75 caractères au plus, description de 132 au plus, en FR et en EN.
- Aucun code distant ni dynamique : ni `eval`, ni `new Function`, ni `import()`, ni `importScripts`, ni script chargé depuis une URL.
- Aucun appel réseau : ni `fetch`, ni XHR, ni WebSocket.

Le paquet a été chargé dans Chromium (Edge) le 07/12 : le service worker démarre, le nom et la version s'affichent.

## Avant de commencer (une fois)

1. **La politique de confidentialité 0.5 doit être en ligne.**
   - Ouvre `https://asc3nd.app/confidentialite`. Elle doit indiquer « Version 0.5 » et contenir le paragraphe « L'extension de navigateur Ascend » (§ 4).
   - Le 07/12, le site en ligne était encore en 0.4. Le Chief déploie la 0.5 (avec les migrations de purge) avant ta soumission.
2. **Refais le paquet si le code a changé :** `node scripts/build-extension.mjs`. Il doit afficher `OK` et la liste des 9 fichiers.

## 1. Le compte développeur (toi seul)

1. Va sur `https://chrome.google.com/webstore/devconsole` et connecte-toi avec le compte Google qui publiera.
2. Accepte l'accord développeur, puis **paie les frais d'inscription (5 $)**. C'est la seule étape payante, une seule fois.
3. Ouvre l'onglet **Account** (Compte) :
   - **Publisher display name** : `Ascend`.
   - **Contact email** : ton adresse de contact. Google envoie un e-mail de vérification : clique le lien.
   - **Trader / non-trader** (déclaration DSA pour l'UE) : c'est à toi de choisir. Une extension gratuite sans activité commerciale est en général « non-trader ».

## 2. Nouvel élément

1. Dans le tableau de bord, clique **New item** (Nouvel élément).
2. Choisis `release/browser-extension/ascend-bracket-chrome-0.2.0.zip`.
3. Google lit le paquet et ouvre la fiche. Le nom, la description et la langue par défaut (français) viennent du paquet (`_locales/`).

## 3. Onglet « Store listing » (Fiche)

La langue par défaut est le **français**. Remplis-la, puis ajoute l'anglais avec le menu des langues (en haut de la fiche).

| Champ | Français | Anglais |
|---|---|---|
| Description | « Description » de `STORE.md`, section Français | « Description » de `STORE.md`, section English |
| Category (Catégorie) | Outils (*Tools*) | — |
| Language | Français | English |
| Store icon (128×128) | `icon-128.png` | — |
| Screenshots | `fr-1-received.png`, `fr-2-bracket.png`, `fr-3-pools.png` | `en-1-received.png`, `en-2-bracket.png`, `en-3-pools.png` |
| Small promo tile (440×280) | `fr-promo-440x280.png` | `en-promo-440x280.png` |
| Marquee promo tile (1400×560) | laisser vide (facultatif) | — |
| Homepage URL | `https://asc3nd.app` | — |
| Support URL | `https://asc3nd.app` | — |
| Official URL | laisser vide (il demande un domaine vérifié dans Search Console) | — |

Règle de la décision : **ni le nom ni le logo de Toornament ou de Leamateur** dans le titre, l'icône ou la vignette.
- Ces sites ne sont cités que dans la description, comme pages que l'extension sait lire.
- La ligne de non-affiliation est à la fin de chaque description.
- Les captures montrent l'écran d'Ascend avec des données inventées uniquement :
  - les équipes (Lunar Foxes, Ember Owls…), les tournois et le groupe sont fictifs ;
  - le compte affiché est « Demo » ;
  - la page lue est `tournoi.example`, un domaine réservé aux exemples.
- Aucune équipe, aucun joueur ni aucun pseudo réel n'y apparaît (`.harness/storeDemo.ts`, `harness:demoUser`).

Clique **Save draft** (Enregistrer le brouillon).

## 4. Onglet « Privacy practices » (Pratiques de confidentialité)

**Single purpose (objectif unique)** : colle ce texte.

> FR : Envoyer à l'application Ascend, à la demande de l'utilisateur, le bracket ou la phase de poules d'un tournoi affiché dans l'onglet actif, pour que le staff de l'équipe le vérifie et l'importe.
>
> EN : Send the tournament bracket or group stage shown in the active tab to the Ascend app, when the user clicks, so the team's staff can check and import it.

**Permission justification (justification des permissions)** :

| Permission | Justification à coller |
|---|---|
| `activeTab` | Lire la page du tournoi seulement quand l'utilisateur clique le bouton de l'extension, et seulement cet onglet. Aucun accès permanent à un site. / Read the tournament page only when the user clicks the extension's button, and only that tab. No standing access to any site. |
| `scripting` | Injecter, au moment du clic, le script de lecture (`reader.js`, inclus dans le paquet) dans l'onglet autorisé par `activeTab`, pour en lire les noms d'équipes, scores et classements. / Inject, at the click, the reader script (`reader.js`, shipped in the package) into the tab granted by `activeTab`, to read team names, scores and standings. |

**Are you using remote code? (Code distant ?)** : **No, I am not using remote code** (Non). Tout le code est dans le paquet ; il n'y a ni `eval` ni script chargé depuis Internet.

**Data usage (utilisation des données)** :
- Coche **Website content** (Contenu de site web), et rien d'autre.
  - Raison : l'extension lit le texte de la page affichée (noms d'équipes, scores, classements) et le passe à l'app Ascend sur l'ordinateur.
  - Si le staff confirme l'import, l'app enregistre ce bracket dans le groupe.
  - Les adresses e-mail et numéros de téléphone sont écartés. Les Riot ID ne passent pas par l'extension.
- Ne coche pas : informations personnelles identifiables, santé, finances, authentification, communications personnelles, localisation, historique web, activité de l'utilisateur.
- Coche les trois certifications :
  - les données ne sont ni vendues ni transférées à des tiers, hors cas autorisés ;
  - elles ne servent à rien d'autre que l'objectif unique ;
  - elles ne servent pas à évaluer la solvabilité ni à prêter de l'argent.
- Note pour Cyber : côté Firefox, le manifeste déclare `data_collection_permissions: none`. Firefox ne compte que ce que l'extension elle-même envoie hors de l'ordinateur, ce qu'elle ne fait pas. Chrome compte aussi ce que l'app en fait ensuite. D'où la case « Website content » ici.

**Privacy policy URL** : `https://asc3nd.app/confidentialite`

Clique **Save draft**.

## 5. Onglet « Distribution »

- **Payments** : gratuit (*Free of charge*).
- **Visibility** :
  - **Public** si tu veux qu'elle soit trouvable sur le store.
  - **Unlisted** (non répertoriée) si tu préfères ne donner le lien qu'aux équipes. Tu pourras passer en public plus tard.
- **Regions** : toutes les régions.

## 6. Onglet « Test instructions » (pour les relecteurs Google)

Colle :

> No account is needed. Open a public tournament page, for example https://play.toornament.com/en_US/tournaments/2399602823406704639/stages/ or https://lol.leamateur.pro/play-off, then click the extension's button. The extension reads the bracket shown and opens an ascend://bracket-import link. Without the Ascend desktop app installed, the browser says no application handles the link; nothing is sent over the network.

## 7. Soumettre

1. **Vérifie d'abord que la politique 0.5 est en ligne** : `https://asc3nd.app/confidentialite` affiche « Version 0.5 » et le paragraphe sur l'extension. Sinon, attends et ne soumets pas.
2. Vérifie que les onglets n'ont plus de point rouge (champ manquant).
3. Clique **Submit for review**.
4. Dans la fenêtre, **décoche « Publish automatically after review »** (publier automatiquement), pour choisir toi-même le jour de la mise en ligne. Elle doit avoir lieu après celle de la politique 0.5.
5. La relecture prend en général de quelques jours à deux semaines. Google écrit à l'adresse de contact.
6. Une fois acceptée : bouton **Publish** dans le tableau de bord.

## Mettre à jour plus tard

1. Monte `version` dans `browser-extension/manifest.json` (0.2.0 → 0.2.1…).
2. Lance `node scripts/build-extension.mjs`.
3. Dans le tableau de bord : **Package › Upload new package**, puis **Submit for review**.

Firefox (addons.mozilla.org, gratuit) et Edge Add-ons (gratuit) prennent le même dossier `browser-extension/`. Firefox lit les
clés `browser_specific_settings` et `background.scripts`, que le build Chrome retire.
