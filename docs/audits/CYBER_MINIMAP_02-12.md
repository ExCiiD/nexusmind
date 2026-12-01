# Revue Cyber : lecteur de minimap des enregistrements (02/12/2026)

Demandée par le Chief.

**Périmètre.** Le diff non commité d'engine-prio-crossmap :
- `electron/main/minimap/` : `ffmpegFrames.ts`, `minimapRead.ts`, `minimapReader.ts`, `minimapWorker.ts`,
  `minimapIcons.ts` et `minimapStore.ts` ;
- les branchements dans `electron/main/index.ts` et `electron/main/ipc/mistakes.ipc.ts`.

**Méthode.** Revue de code seulement : rien n'a été lancé ni commité.

**Verdict d'ensemble : correctif requis sur le cycle de vie de ffmpeg (S1).** Le reste est OK, avec trois
recommandations (F1, F2 et I1).

| Point | Verdict |
| --- | --- |
| Lancement des processus (binaire, arguments, injection) | OK |
| Délais, arrêt à la fermeture, pause pendant une partie | **Correctif requis (S1)** |
| Priorité | OK |
| Accès aux fichiers (dossier, lecture seule, symlink, UNC) | OK pour la lecture seule, avec F1 et F2 recommandés |
| Stockage (positions dérivées, aucune image, rien d'envoyé) | OK |
| Ressources (CPU, mémoire, fichiers temporaires) | OK |
| Rattrapage déclenché par l'utilisateur | OK |
| Icônes Data Dragon | OK, avec I1 |

## Lancement des processus : OK

- Le binaire est fixe : `getFfmpegBinaryPath()` renvoie celui de `ffmpeg-static`. Rien ne vient du renderer ni de la
  base.
- `spawn` reçoit un **tableau d'arguments**, sans `shell`, avec `windowsHide` et `-nostdin`. Il n'y a donc aucune
  interprétation par un shell.
- Le chemin de la vidéo est passé comme une seule valeur après `-i`. Un nom commençant par `-` reste une valeur. Les
  valeurs numériques (`-ss`, `-t`, recadrage) viennent de calculs internes, pas de chaînes reçues.
- Le nom du champion n'atteint ffmpeg qu'à travers un chemin d'icône construit par `minimapIcons.ts`, avec
  `^[A-Za-z0-9]{1,40}$`.

## Délais, arrêt et pause pendant une partie : correctif requis (S1)

**Ce qui marche :**
- une seule lecture à la fois, dans un worker thread ;
- elle ne démarre pas pendant une partie (`isInGame` est vérifié avant chaque tick) ;
- un `setInterval` de 2 s envoie `stop` au worker dès qu'une partie commence.

**Le défaut :** l'arrêt n'est que **coopératif**. Le worker passe `stop = true`, puis `readFrames` ne s'arrête qu'au
prochain `onFrame` (`minimapRead.ts:116`), qui appelle `job.stop()`.
- **Aucun délai d'attente** n'existe sur `readFrames`, `probeVideo` ni `decodeIcon` (`ffmpegFrames.ts`). Si ffmpeg
  bloque (fichier tronqué, décodeur matériel en panne, disque réseau lent), il ne produit plus d'image. `onFrame`
  n'est alors jamais appelé, et `stop` n'a aucun effet.
- **Pendant une partie :** un ffmpeg bloqué, ou une sonde ou une icône en cours, n'est pas arrêté. Il peut rester actif
  pendant la partie, contrairement à ce qui est annoncé.
- **À la fermeture :** `stopMinimapReader` envoie `stop`, puis `worker.terminate()` au bout de 2 s.
  `terminate()` **ne tue pas les processus enfants** lancés depuis le worker. Sous Windows, ffmpeg survit à l'app et
  continue de décoder jusqu'à la fin de la vidéo : c'est un **processus orphelin**.
- **Pas de garde-fou global :** si le worker ne répond jamais, `running` reste défini, la planification s'arrête pour
  toujours, et l'app ne relit plus aucune minimap jusqu'au prochain redémarrage.

**Correctif :**
1. Dans le worker, garder les `ChildProcess` en cours (`readFrames`, `probeVideo`, `decodeIcon`) et les tuer
   (`proc.kill()`) **dès la réception de `stop`**, sans attendre une image.
2. Donner un délai à chaque processus, et le tuer quand il est écoulé :
   - `probeVideo` : 15 s ;
   - `decodeIcon` : 10 s ;
   - `readFrames` : par exemple durée lue ÷ 4 + 120 s, ou 60 s sans aucune donnée sur stdout.
3. Côté `minimapReader`, un délai global par partie (par exemple 30 min) qui envoie `stop`, puis `terminate()`, et
   remet `running = null`.
4. À la fermeture, attendre la réponse du worker à `stop`, qui tue ffmpeg, avant `terminate()`. En plus, garder les
   PID des ffmpeg dans le processus main et les tuer dans `before-quit`.

## Priorité : OK

- `readFrames` passe ffmpeg en `PRIORITY_BELOW_NORMAL`. Le décodage est demandé à 1 image par seconde, avec un
  recadrage et `-hwaccel auto`.
- `probeVideo` et `decodeIcon` gardent la priorité normale, mais ils sont très courts.

## Accès aux fichiers : OK pour la lecture seule, F1 et F2 recommandés

- **Lecture seule :** la vidéo n'est jamais qu'une entrée de ffmpeg (`-i`), et la sortie part dans un pipe
  (`pipe:1`). Aucun fichier n'est écrit à côté de la vidéo.
- **Origine du chemin :** `recording.filePath`, tel que l'enregistreur l'a écrit en base. Le renderer ne fournit aucun
  chemin.
- **F1 (recommandé, même règle que L4) :** le chemin n'est pas vérifié avant d'être passé à ffmpeg.
  - Un chemin UNC (`\\serveur\…`) déclencherait un accès SMB, et un lien symbolique pourrait mener hors du dossier.
  - **Correctif :** refuser un chemin qui commence par `\\` ou `//`, sauf si le dossier d'enregistrement configuré est
    lui-même sur ce partage ; résoudre le chemin réel (`realpathSync`) et exiger qu'il soit dans le dossier
    d'enregistrement configuré, ou dans le dossier par défaut ; sinon, noter l'échec `no-video`.
- **F2 (recommandé) :** ffmpeg traite l'entrée comme une URL et en devine le format d'après le contenu.
  - Un fichier piégé, par exemple une playlist HLS renommée en `.mp4`, pourrait lui faire ouvrir d'autres fichiers ou
    des URL réseau. C'est une faiblesse connue de ffmpeg.
  - Le risque est faible, puisque les fichiers sont ceux de l'enregistreur.
  - **Correctif :** ajouter `-protocol_whitelist file` avant `-i`, passer `file:` suivi du chemin et, si possible,
    imposer le format attendu (`-f mp4` ou `-f matroska,webm` selon l'extension). La même chose s'applique à
    `probeVideo` et `decodeIcon`.

## Stockage : OK

- Tables SQLite locales créées en SQL brut (`MinimapTrack`, `MinimapMeta`), hors du schéma Prisma, donc hors du moteur
  de synchronisation. Rien n'est envoyé.
- Les requêtes sont paramétrées (`?`), sans concaténation.
- Ce qui est gardé :
  - des positions par seconde (gzip et base64) ;
  - un décalage, une erreur médiane, un statut.
- **Aucune image n'est conservée :** les frames ne vivent qu'en mémoire, dans le worker.
- **Petit écart avec le commentaire « no path to the video » :** `detail` peut contenir jusqu'à 500 caractères du
  message d'erreur de ffmpeg, qui cite souvent le chemin du fichier. Cela reste local. On peut le nettoyer en remplaçant
  le chemin par le nom du fichier.

## Ressources : OK

- Une seule lecture à la fois, dans un worker thread, avec ffmpeg en priorité basse : l'app reste fluide.
- Pas d'autre lecture pendant 5 s après une lecture, puis un tick toutes les 5 min.
- Mémoire bornée :
  - des images recadrées (carré de la minimap) ;
  - environ 60 images pour la localisation et 90 pour l'amorçage ;
  - un réservoir de 31 images ;
  - les détections par seconde, d'environ 160 Ko par partie.
- **Aucun fichier temporaire :** tout passe par des pipes.

## Rattrapage déclenché par l'utilisateur : OK

- `minimap:backfill` et `minimap:status` passent par `validatedHandle` avec `z.tuple([])`, sans argument : le renderer
  ne peut désigner aucun fichier.
- Le rattrapage ne fait que poser l'indicateur `backfill`. La lecture reste séquentielle, en priorité basse, et
  s'interrompt pendant les parties (une fois S1 corrigé).

## Icônes Data Dragon : OK, avec I1

- Le nom du champion doit correspondre à `^[A-Za-z0-9]{1,40}$`, et la version à `^\d+\.\d+\.\d+$`. Le fichier est
  écrit uniquement dans `<userData>/minimap-icons/<version>/`.
- La réponse doit être un PNG de 512 Ko au plus, téléchargé en HTTPS depuis `ddragon.leagueoflegends.com`.
- **I1 (faible) :** ajouter `-frames:v 1` à `decodeIcon`. Un PNG animé (APNG) produirait sinon plusieurs images en
  sortie : rien n'est corrompu (la longueur est vérifiée), mais la mémoire n'est pas bornée et du temps est perdu.

## Contre-revue des correctifs (02/12/2026)

**Verdict : peut être livré.** S1, F1, F2 et I1 sont corrigés (relecture du code). Il reste une vérification à faire
une fois, à la main, et une remarque mineure.

- **S1 : corrigé.**
  - Tous les ffmpeg passent par `runProcess` (`ffmpegFrames.ts`), sans shell et avec `SIGKILL`.
  - Trois délais tuent le processus : un délai total, un délai sans sortie de 60 s, et la sonde (15 s) ou l'icône
    (10 s) ; une lecture d'images dure au plus son temps de vidéo ÷ 4 + 120 s.
  - À la réception de `stop`, le worker bloque tout nouveau lancement et tue immédiatement ses processus
    (`killAllProcesses`), sans attendre une image.
  - Le processus main garde les PID que lui signale le worker (`PidTracker`) et tue l'arborescence lui-même
    (`taskkill /T /F`), à trois moments :
    - au début d'une partie (`minimapGameStarted`, branché sur `onGameStart`) ;
    - après un délai global de 30 min par partie ;
    - à la fermeture (`stopMinimapReader` dans `before-quit` et `window-all-closed`, de façon synchrone).
  - Après chaque lecture, `running = null` est remis et un `killAll` final est lancé.
- **F1 : corrigé.** `videoPathAllowed` (`minimapProcess.ts`) exige :
  - un chemin absolu, dont le chemin réel (`realpathSync.native`, liens et jonctions résolus) est dans un dossier
    d'enregistrement, lui aussi résolu ;
  - un chemin UNC est refusé, sauf si le dossier d'enregistrement est lui-même sur ce partage ;
  - un chemin refusé devient un échec noté.

  Le message d'erreur gardé localement est nettoyé par `scrubPath`, qui remplace le chemin par le nom du fichier.
- **F2 : corrigé.** `inputArgs` passe `-protocol_whitelist file`, `-f mp4` (`webm` pour `.webm` et `.mkv`, `png_pipe`
  pour `.png`) et `-i file:<chemin>`. Il est utilisé par `readFrames`, `probeVideo` et `decodeIcon`.
- **I1 : corrigé.** `decodeIcon` passe `-frames:v 1`, et la sortie est bornée à `size × size × 3` octets.

**À vérifier une fois avant la livraison (non bloquant pour la revue) :** l'arrêt n'a été testé qu'en simulation.
Lancer une lecture (le rattrapage), fermer l'app par la croix ou par « Quitter », puis vérifier dans le Gestionnaire
des tâches qu'il ne reste aucun `ffmpeg.exe`.

**Remarque mineure :** le chemin vérifié est le chemin réel, mais ffmpeg reçoit le chemin enregistré en base. Pour
fermer la petite fenêtre entre la vérification et l'ouverture, passer à ffmpeg le chemin réel renvoyé par la
vérification. Le risque est négligeable : il faudrait un remplacement de lien pendant ces quelques millisecondes, par un
processus du même utilisateur.
