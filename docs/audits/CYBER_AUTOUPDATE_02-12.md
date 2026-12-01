# Revue Cyber : mises à jour entièrement automatiques (02/12/2026)

Revue demandée par le Chief.

**Fichiers revus** (diff non commité de back-replay-instant) :
- `electron/main/autoUpdate.ts`, `autoUpdatePolicy.ts` et `busyWork.ts` ;
- `src/lib/unsavedEdits.ts` ;
- l'ajout dans `lcuClient.ts` ;
- la surface IPC du preload (`electron/preload/index.ts`) ;
- `electron-builder.yml`.

C'est une revue de code : je n'ai rien lancé, aucun test, et rien n'est commité.

**Verdict d'ensemble : OK, aucun défaut bloquant.**
- **U1** est un risque d'organisation, rendu plus fort par l'installation silencieuse.
- **U2** est une recommandation.

| Point | Verdict |
| --- | --- |
| Ajout à la liste blanche LCU (`gameflow-phase`) | OK |
| Intégrité de la mise à jour (sha512, flux, configuration de publication) | OK, avec U1 à connaître |
| Installation et redémarrage silencieux : surface IPC, déclenchement depuis une page web | OK |
| Contenu de `updater.log` | OK |
| Boucle de redémarrage, blocage volontaire par une tâche ou une édition en cours | OK, avec U2 recommandé |
| Lien « Voir les nouveautés » | OK |

## Liste blanche LCU : OK

- **Une seule expression a été ajoutée**, ancrée : `^\/lol-gameflow\/v1\/gameflow-phase$` (`lcuClient.ts`). Elle ne
  prend aucun paramètre et autorise un seul chemin exact.
- Elle passe par le même `lcuGet` que les autres chemins, et ses règles déjà revues dans `CYBER_LCU_01-12.md` restent
  inchangées :
  - méthode `GET` écrite en dur ;
  - `127.0.0.1` seulement ;
  - délai de 5 s et réponse de 8 Mo au plus.
- La réponse est filtrée par `^[A-Za-z]{1,32}$`, puis comparée à une liste fixe de phases.
- Le client n'est interrogé que si aucune partie ne tourne. Aucune autre route n'est ouverte.

## Intégrité de la mise à jour : OK, avec U1

- **La configuration de publication n'a pas changé.** `electron-builder.yml` n'est pas modifié : `provider: github`,
  `owner: ExCiiD`, `repo: nexusmind`, donc un flux en HTTPS depuis les releases GitHub.
- **Aucun réglage n'affaiblit la vérification.** Le code ne contient ni `setFeedURL`, ni `forceDevUpdateConfig`, ni
  `verifyUpdateCodeSignature`, ni `allowDowngrade`.
- **Contrôle sha512 :** electron-updater compare toujours le sha512 de l'installeur téléchargé à celui de `latest.yml`,
  et refuse l'installation s'ils diffèrent. Comme l'installeur n'est pas signé, aucune vérification d'éditeur n'est
  faite. C'était déjà le cas, et l'utilisateur le sait (seuil des 300 utilisateurs).
- **U1, à connaître, ne bloque pas.** Sans signature, la sécurité de toute la chaîne repose sur **le compte GitHub
  `ExCiiD` et le jeton `GH_TOKEN`** qui peut publier.
  - Avant, une release piégée attendait qu'un utilisateur quitte l'app ou clique.
  - Désormais, elle s'installe **en silence chez tous les utilisateurs** en moins d'une heure.
  - Avec `allowPrerelease = true`, n'importe quelle prerelease publiée, même un build de test, part chez tout le monde.
  - **À faire :**
    - activer la double authentification sur le compte GitHub ;
    - un jeton de publication à droits minimaux (fine-grained, limité au dépôt et aux releases), gardé hors du dépôt ;
    - ne publier en prerelease que des builds prêts à être distribués ;
    - la signature de code reste la vraie protection, une fois le seuil atteint.

## Installation et redémarrage silencieux : OK

Le preload n'expose que ces fonctions :
- les écouteurs d'état (`update-available`, `download-progress`, `update-downloaded`, `error`) ;
- `installUpdate`, qui appelle `updater:install-now`, c'est le bouton « Redémarrer » ;
- `reportUnsavedEdit`, qui ne peut que retarder une installation ;
- `getJustUpdated` ;
- `openReleaseNotes`.

Aucune fonction ne choisit une version, une URL ou un fichier. `updater:install-now` ne fait qu'appeler
`quitAndInstall` sur la mise à jour **déjà téléchargée et vérifiée**. Sans mise à jour téléchargée, electron-updater ne
fait rien.

**Aucune page web ne peut déclencher une installation :**
- la fenêtre principale ne charge que le bundle local ;
- `will-navigate` bloque toute autre origine ;
- `setWindowOpenHandler` refuse toute fenêtre enfant ;
- `lftPoster` n'a ni preload ni JavaScript ;
- la fenêtre de `wgcRecorder` ne charge que du contenu local.

Une page externe n'a donc jamais accès à `window.api`.

## `updater.log` : OK

- Il contient :
  - la version, le PID et les étapes de démarrage ;
  - le marqueur de redémarrage (versions, et l'état de la fenêtre : barre des tâches, réduite ou affichée) ;
  - la liste des raisons d'attente ;
  - les messages d'electron-updater et ses erreurs.
- Il ne contient **ni jeton ni donnée de compte**. Le dépôt est public, aucun jeton n'est utilisé à l'exécution, et
  `app-update.yml` n'en contient pas.
- Les seules données personnelles possibles sont des chemins locaux. Le dossier `logs` et le cache d'electron-updater
  contiennent le nom de session Windows, mais le fichier reste sur le PC.
- `unsavedEdit` est tronqué à 60 caractères, et il ne contient qu'un libellé (« text field », « review notes »), jamais
  le texte tapé.

## Boucle de redémarrage et blocage volontaire : OK, avec U2

**Pas de boucle :**
- le marqueur `update-restart.json` est validé à la lecture : les versions par regex, et `failures` est un entier ;
- un redémarrage qui retombe sur l'ancienne version compte un échec ;
- un échec rallonge l'attente : 30 min, puis 1 h ;
- au troisième échec pour la même version, il ne reste que l'installation à la fermeture ;
- si l'app n'a pas quitté au bout de 2 min (`INSTALL_TIMEOUT_MS`), un échec est compté et une nouvelle tentative a
  lieu plus tard ;
- un marqueur d'une autre version est ignoré.

**Blocage volontaire :**
- `busyWork` ne compte que des tâches lancées par le processus main (processus enfants terminés sur `exit`, `close` ou
  `error`, ou promesses terminées) ;
- `unsavedEdit` vient du renderer local, qui est de confiance ;
- aucune source extérieure ne peut bloquer : une page web n'a pas accès au preload ;
- même bloquée, l'installation à la fermeture (`autoInstallOnAppQuit`) reste active.

**U2 (recommandé).** Une édition laissée ouverte (des notes de review non enregistrées, un champ qui garde le focus) ou
une tâche qui ne se termine jamais repousse l'installation **sans limite**. Or l'app vit dans la barre des tâches et
quitte rarement. **Correctif proposé :** après 24 h d'attente pour une même version téléchargée, afficher un bandeau
persistant (« Mise à jour prête, redémarre quand tu veux »), sans jamais forcer. Noter aussi l'âge de cette attente
dans `updater.log`.

## Lien « Voir les nouveautés » : OK

- `releaseNotesUrl` construit `https://github.com/ExCiiD/nexusmind/releases/tag/v<version>`. L'origine est fixe, et la
  version est validée par `^\d{1,4}\.\d{1,4}\.\d{1,6}(-[0-9A-Za-z.-]{1,40})?$`, en plus d'un `z.string().max(64)`.
- Le renderer ne peut donc ouvrir qu'une page de release de ce dépôt. `shell.openExternal` est appelé côté main avec
  cette URL construite, jamais avec une URL reçue.
