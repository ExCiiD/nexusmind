# Archiver une version du jeu pour relire les replays d'un ancien patch : étude (Back, 03/12/2026)

Demande : DECISIONS 03/12 « Version back », relayée par le Chief. Étude sans code. Rien n'a été téléchargé, installé ni lancé.
Seule action sur le PC : la mesure, en lecture seule, du dossier du jeu (`D:/lol/Riot Games/League of Legends`, patch 16.23).

## Recommandation

**Pas faisable en un clic dans Ascend, tel que demandé.** Il y a deux blocages, et aucun n'est technique de notre côté :

1. **Vanguard empêche un autre programme de lancer `League of Legends.exe`.** C'est la seule façon de lire un replay d'un ancien patch : le client, lui, ne lit que le patch courant. Le mainteneur de ReplayBook l'écrit : « Vanguard does not allow programs to start League of Legends.exe ». Ascend ne doit pas désactiver Vanguard : contourner une mesure technique est interdit par les conditions de Riot (ToS § 7.1, point 8), et Cyber le refuserait.
2. **Copier le jeu n'est pas autorisé noir sur blanc.** La licence interdit de « copy » les Riot Services (ToS § 3.1), et toute « reproduction » (§ 3.2). Les joueurs le font depuis des années avec ROFL Player et ReplayBook, sans sanction connue. Mais rien d'écrit ne le tolère, et le risque porte sur le compte du joueur.

**Alternative recommandée, faisable et sans risque : « Garder en vidéo avant la mise à jour ».** Quand un patch arrive, Ascend propose de lire dans le client les .rofl du patch qui finit (le bouton « Lancer le replay » de la piste 3, qui passe par le client, donc par Vanguard) et de les enregistrer avec l'enregistreur existant. La vidéo reste lisible pour toujours, n'a pas de lien avec un patch, et entre dans la review et le lecteur intégré. Coût : environ 2 à 3 jours (détails au § 6).

**Si l'utilisateur veut quand même l'archive** (en option avancée, à ses risques) : Ascend peut aider à copier le dossier et faire le lien entre un .rofl et sa version. Mais c'est le joueur qui doit quitter Vanguard lui-même avant chaque lecture, et le redémarrage du PC est sans doute nécessaire pour rejouer ensuite (à vérifier). Conditions : accord de Cyber, et un essai réel sur ce PC avant tout code (§ 2).

## 1. Fichiers à garder et taille

Mesure sur ce PC (patch 16.23, seule la langue en_US installée) :

| Partie | Taille |
|---|---|
| Dossier `Game` entier | 30 Go |
| dont `DATA/FINAL/Champions` | 19 Go |
| dont `DATA/FINAL/Maps` | 7,8 Go |
| dont voix et textes localisés (fichiers `*.en_US.wad.client`) | 3,6 Go |
| `League of Legends.exe` | 44 Mo |
| Le reste du dossier du client (`LeagueClient*`, plugins), inutile pour un replay | environ 8 Go |

- **Il faut le dossier `Game` en entier**, avec l'exécutable, ses DLL (`stub.dll`, `rpatch.dll`, …) et tout `DATA`. ReplayBook le dit : « needs the entire League of Legends installation, not just League of Legends.exe ». Un `stub.dll` manquant fait planter le jeu.
- **Une archive partielle n'est pas fiable.** Ne garder que les 10 champions de la partie, ou retirer la voix (environ 3,6 Go de moins, mais le jeu peut refuser de démarrer sans) : à vérifier, non documenté.
- **La vraie économie, c'est le dédoublonnage entre patchs.** Beaucoup de fichiers `.wad` ne changent pas d'un patch à l'autre. Un stockage par empreinte (SHA-256), comme le projet league-vcs (« only saving the difference between patches »), ne garde que ce qui change. Gain à mesurer sur deux patchs réels : probablement quelques Go par patch au lieu de 30, sans garantie.

## 2. Lancer une ancienne version hors client

- **Principe connu (ROFL Player, ReplayBook) :** lancer `Game/League of Legends.exe` de l'archive avec le chemin du .rofl et des arguments de spectateur (`-GameBaseDir=`, `-Region=`, `-PlatformID=`, `-Locale=`, …). La liste exacte des arguments n'est pas publiée par Riot et n'est pas sur la page de dépannage de ReplayBook : **à vérifier** dans le code de ReplayBook avant tout essai.
- **Vanguard :**
  - Depuis le patch 14.9 (2024), Vanguard bloque ce lancement. ReplayBook demande de désactiver Vanguard (« Vanguard must be disabled before ReplayBook will be able to launch replays ») et tente de le faire tout seul. **Ascend ne fera pas ça** (contournement, ToS § 7.1, point 8).
  - En mai 2024, le mainteneur notait aussi que l'exe « no longer supports playing replays by dragging them onto the .exe ». C'est corrigé dans ReplayBook (#310, juillet 2024), mais on ne sait pas comment.
  - **Vanguard On-Demand** (24/06/2026, d'après Wikipedia) ne tourne que pendant une partie, sur les PC éligibles (Windows 11 25H2, Secure Boot, TPM 2.0, HVCI…). Il pourrait lever le blocage quand aucune partie n'est ouverte. **À vérifier** sur un PC réel : rien n'est publié sur les replays.
- **Le format .rofl a changé en 14.11 (ROFL2) :** les replays de 14.9 à 14.10 n'ont pas de métadonnées et ne sont pas gérés par ReplayBook. Ascend lit déjà le format actuel (`roflCore`).
- **Le client (LCU) ne lit que le patch installé.** Le bouton de la piste 3 ne peut donc rien faire pour un ancien patch.

## 3. Conditions de Riot

- **Conditions d'utilisation** (riotgames.com, modifiées le 01/12/2024) :
  - § 3.1 : licence « for your individual, non-commercial, entertainment purposes only ». Interdit de « sell, copy, exchange, loan, reverse engineer » les services.
  - § 3.2 : « Any reproduction, redistribution, or modification of the Riot Services » est interdite. Les « game recordings » font partie du Game Content de Riot.
  - § 7.1, point 8 : interdit de contourner ou désactiver « any technological measure ».
  - § 7.1, point 11 : interdit d'utiliser des programmes tiers non autorisés qui « interact with the Riot Services ».
- **Lecture :** copier son dossier de jeu pour usage privé n'est **pas autorisé explicitement** (§ 3.1 « copy », § 3.2 « reproduction »). C'est **toléré en pratique** : ROFL Player puis ReplayBook le font depuis des années sans sanction connue. Lancer l'exe archivé ne touche pas aux serveurs de Riot (un replay se lit hors ligne). En revanche, **désactiver Vanguard pour y arriver est un contournement explicite**.
- **« Legal Jibber Jabber »** (le texte de Riot sur les outils tiers et les contenus de fans) : non retrouvé dans cette recherche. **À vérifier.**
- **Replays et outils tiers en 2026 :** un article (Sheep Esports) dit qu'un patch d'octobre 2026 a restreint le téléchargement de replays par les outils tiers. Les joueurs gardent leurs propres replays via le client, et les outils agréés ont jusqu'à avril 2027 pour passer aux API officielles. L'article n'a pas pu être lu (accès refusé) : **à vérifier**, cela pourrait aussi toucher notre piste 2.
- **Risque pour le compte du joueur :** faible pour la copie seule (aucun cas connu), réel si un outil manipule Vanguard. Ascend ne doit jamais le faire.

## 4. Expérience utilisateur (pour l'option archive, si elle est retenue)

- **Où ranger :** un dossier choisi par le joueur, sur le disque de son choix (proposer un disque avec de la place), qui appartient à Ascend. Taille affichée par patch, avec la place libre et un bouton « Supprimer cette version ». Rien n'est archivé sans action du joueur.
- **Quand proposer :** quand Ascend voit un patch du jeu qui change (le client télécharge la mise à jour : version dans `Game/content-metadata.json`) et qu'il reste des .rofl du patch qui finit, en une phrase : « Le patch 16.24 arrive : tes 7 replays du 16.23 ne seront plus lisibles. Les garder en vidéo ? » (l'alternative recommandée). L'archive du jeu n'est que le second choix. La copie doit se faire **avant** l'installation de la mise à jour : le client écrase les fichiers sur place.
- **Lien .rofl → version :** automatique. Ascend lit `gameVersion` dans l'en-tête du .rofl (déjà fait) et le compare à `content-metadata.json` de chaque archive (même patch majeur et mineur, `samePatch` de `replayWatchCore`). Sans archive du bon patch : « Replay du 16.21 : version non archivée. »

## 5. Sécurité (à faire relire par Cyber)

- **Exécution d'un binaire :** uniquement `League of Legends.exe` d'une archive créée par Ascend. Avant chaque lancement :
  - signature Authenticode « Riot Games, Inc. » valide ;
  - empreinte de l'exe et des DLL du dossier égale au manifeste écrit lors de l'archivage.

  Le dossier d'archive est modifiable par l'utilisateur, donc une DLL peut y être substituée : la vérification du manifeste est obligatoire.
- **Chemins et arguments :** le chemin vient seulement du manifeste de l'archive, résolu (`realpath`), sans liens symboliques ni jonctions. Les arguments sont construits dans le main ; le renderer ne fournit qu'un identifiant. Le .rofl passe par les mêmes contrôles que la piste 3 (en-tête, taille, scoreboard).
- **Intégrité :** un manifeste SHA-256 par fichier à l'archivage. Une archive altérée est marquée et jamais lancée. La copie se fait depuis le dossier du jeu lu dans `RiotClientInstalls.json`, jamais depuis un chemin fourni par le renderer.
- **Jamais :** toucher à Vanguard ou à ses services, modifier un fichier du jeu, ni lancer quoi que ce soit pendant une partie.

## 6. Coût en temps

| Option | Contenu | Estimation |
|---|---|---|
| **Garder en vidéo** (recommandée) | détection du changement de patch, file des .rofl, lecture par le client (piste 3) et enregistrement, liaison vidéo ↔ partie | 2 à 3 jours |
| Archive du jeu, copie simple | copie avec manifeste, réglage du dossier, espace disque, suppression, lien .rofl ↔ archive | 2 jours |
| + dédoublonnage par empreinte | stockage par contenu, restauration du dossier avant lancement | +2 jours |
| + lancement hors client | arguments, signature, essais avec et sans Vanguard (On-Demand) | 1 à 2 jours, **sans garantie** que Vanguard le permette |

**Avant d'engager l'option archive :** un essai manuel par l'utilisateur sur son PC : copier `Game`, mettre à jour, puis lancer un .rofl de l'ancien patch avec Vanguard On-Demand. S'il échoue sans couper Vanguard, l'option archive tombe et seule la vidéo reste.

## Sources

- ReplayBook, dépannage : https://www.fraxiinus.dev/ReplayBook/troubleshooting/issues-playing-replays/
- ReplayBook, issue #299 (Vanguard, nouveau format ROFL) : https://github.com/fraxiinus/ReplayBook/issues/299
- ReplayBook, dépôt : https://github.com/fraxiinus/ReplayBook
- ROFL Player (copier le dossier avant le patch) : https://github.com/fraxiinus/ROFL-Player/blob/master/README.md
- league-vcs (différences entre patchs) : https://github.com/preyneyv/league-vcs
- Riot Vanguard, On-Demand : https://en.wikipedia.org/wiki/Riot_Vanguard
- Conditions d'utilisation de Riot : https://www.riotgames.com/en/terms-of-service
- Restrictions des replays de 2026 (non lu, 403) : https://www.sheepesports.com/en/articles/riot-explain-league-replays-restrictions-in-new-anti-cheat-update/en
