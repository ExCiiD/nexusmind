# Coach absent pendant une session d'équipe : vidéos et replays (rapport Back, 03/12/2026)

Demande de l'utilisateur (DECISIONS 03/12, « Coach absent pendant une session d'équipe ») : le coach doit pouvoir tout revoir plus tard. Ce rapport évalue trois pistes. **Rien n'a été codé, téléchargé, installé ni appliqué.** Aucun appel n'a été fait au client LoL : ses comportements décrits ici viennent de la documentation communautaire du client et sont marqués **« à vérifier »**. Il faudra les confirmer sur un vrai client avant de coder.

## Verdict

| Piste | Faisable ? | Principale limite | Coût d'hébergement | Travail |
|---|---|---|---|---|
| 1. POV de chaque joueur publiés sur YouTube | Oui, l'essentiel existe déjà | **Le quota YouTube du projet** : 100 envois par jour pour toute l'app (correction du 03/12), alors qu'une session en demande environ 30 | 0 € (les vidéos sont sur la chaîne du joueur) | ~2,5 jours |
| 2a. Chaque PC télécharge les .rofl pour lui-même | Oui pour les joueurs ; **le coach absent : à vérifier** | Un replay n'est lisible que sur son patch | 0 € | ~1 jour |
| 2b. .rofl partagés par un stockage Supabase | Oui, techniquement | **Le .rofl contient le puuid Riot brut des 10 joueurs** (contraire à la règle Cyber M1) | 0 € dans les quotas du plan Pro, au rythme actuel | ~2,5 jours, plus la revue Cyber |
| 3. Lancer le lecteur de replay depuis Ascend | Oui | Patch du replay = patch du client, client ouvert, pas en partie | 0 € | ~1,5 jour |

**Ordre conseillé : 3, puis 1, puis 2a. 2b seulement après une décision sur les puuid bruts.** Les pistes 3 et 2a se complètent : le coach récupère le replay et le lance en un clic. La piste 1 dépend d'une démarche chez Google (le quota), à lancer tout de suite parce qu'elle prend des semaines.

## Ce qui existe déjà

- **Accès du staff** : la RLS laisse le staff lire les fiches et écrire les reviews de session à tout moment (`can_manage_session`, sans limite de temps). Un coach absent y a donc déjà accès.
- **Upload YouTube** (`electron/main/youtubeAutoUpload.ts`, `ipc/youtube.ipc.ts`, `youtubeQueueCore.ts`) :
  - une seule autorisation Google, `youtube.upload` ;
  - l'envoi part du PC du joueur ;
  - une file persistante gère les reprises et le quota épuisé ;
  - visibilité « non répertoriée » et son « sans audio » par défaut (`src/lib/autoYoutubePref.ts`) ;
  - le réglage « upload automatique » est global : toutes les parties, tous les groupes ;
  - les réunions d'équipe restent en envoi manuel.
- **Le lien d'une vidéo de partie** est déjà synchronisé avec le compte. Le staff le voit **si le joueur partage ses reviews** avec le groupe (politique de confidentialité, § 4 bis).
- **`team_session_reviews`** a déjà `youtube_url`, `youtube_visibility` et `recording_local_path`, mais **une seule vidéo par partie** (index unique sur la partie) : c'est la review, pas le POV de chaque joueur.
- **Les replays** :
  - l'import .rofl existe (`roflImport.ts`, `roflCore.ts`) ;
  - le dossier Replays du client est déjà détecté (bloc `lol-replays` de `LCULocalPreferences.yaml`) ;
  - le header du .rofl donne la version du jeu.
- **Le client LoL (LCU)** : `electron/main/lcuClient.ts` est **en lecture seule par choix**. Il fait uniquement des GET, vers 127.0.0.1 seulement, sur une liste blanche de 4 chemins. Les pistes 2 et 3 demandent des **POST**, ce qui change cette posture : revue Cyber obligatoire.

Mesures faites pour ce rapport, en lecture seule :
- le stockage Supabase de la prod contient environ 170 Ko (bucket `backups` : 8 fichiers ; `group-logos` : 1) ;
- la base pèse 29 Mo ;
- les .rofl présents sur ce PC font de 9,9 à 24,3 Mo. Pour les scrims AscendTest : 14,2 Mo pour 24 min, 21,3 Mo pour 35 min, 24,3 Mo pour 37 min, soit environ **0,65 Mo par minute** et **~20 Mo par partie** en moyenne.

## Piste 1 · POV de chaque joueur sur YouTube

**Faisable.** L'enregistrement, la file d'upload et la reprise après erreur existent. Il manque quatre choses :

1. **Une table `team_session_game_videos`** : partie de la session, joueur, `youtube_url`, visibilité, date. Une ligne par joueur et par partie.
   - Lecture : le staff du groupe, et le joueur pour sa propre ligne.
   - Écriture : le joueur, pour sa ligne seulement.
   - Rattachement : le `match_id` de la partie enregistrée sur le PC = le `match_id` de `team_session_games`. Rien à deviner.
2. **Le consentement par groupe** : un réglage « Publier mes POV des sessions d'équipe de ce groupe », éteint par défaut. Indépendant de l'upload automatique global, qui reste tel quel.
   - Où : une colonne dans `group_sharing`, la table des partages par groupe, ou une nouvelle préférence.
   - Pourquoi par groupe : le joueur peut accepter pour son équipe et refuser pour un groupe d'essai.
3. **L'envoi** : à la fin d'une session d'équipe, ou quand la partie est liée à son enregistrement, la file reçoit les parties de la session de ce joueur. Visibilité **non répertoriée** imposée : « publique » n'est pas proposé pour ce cas. Puis le lien est écrit dans la table.
4. **L'écran (Front)** : dans la session, sur chaque partie, les POV disponibles par joueur. Pour les autres : « pas de vidéo », avec la raison si elle est connue.

**Le son, point sensible.** Le micro est mélangé au son de la partie à l'enregistrement : on ne peut pas le retirer seul. Une session d'équipe se joue en vocal : la voix des coéquipiers part donc avec chaque POV. Deux réglages possibles :
- **sans audio par défaut**, comme aujourd'hui ;
- **avec audio** seulement si le joueur le choisit pour ce groupe.

Dans les deux cas, la politique de confidentialité FR/EN doit mentionner ce nouvel usage (§ 4 bis) : les POV de session sont visibles du staff du groupe, et la voix d'autres membres peut y être.

**Si le joueur n'a pas connecté YouTube** : rien ne part. L'enregistrement reste sur son PC, et la partie affiche « POV non publié (YouTube non connecté) ». Le réglage du groupe peut proposer « Connecter YouTube ». Aucun envoi ne passe par un serveur Ascend : c'est la règle actuelle (§ 4 bis), et elle évite tout coût de stockage.

**Limite principale : le quota Google.** Correction du 03/12 : `videos.insert` a son propre compteur, **100 envois par jour pour tout le projet Google d'Ascend**, remis à zéro à minuit (heure du Pacifique). Une session de 6 parties à 5 joueurs, c'est 30 envois : trois sessions par jour suffisent à l'épuiser pour toute l'app.
- Sans extension, la file attend le lendemain : les POV arrivent sur plusieurs jours.
- La demande « Audit and Quota Extension » est déjà rédigée (§ 5 de ce document). Son état est à vérifier. **C'est le préalable de cette piste.**

**Sécurité, à faire relire par Cyber.**
- La RLS de la nouvelle table : chaque joueur n'écrit que sa ligne, et le lien doit être une URL YouTube valide (même contrôle que `youtube_url` aujourd'hui).
- Le consentement doit être vérifié côté serveur : la policy d'insertion exige le réglage actif du joueur pour ce groupe.
- Le quota est public : tout client peut le consommer. L'alerte à 80 % est déjà prévue dans le document Google.

**Coût** : 0 € d'hébergement.

**Travail** : Back ~1,5 jour (migration, consentement, branchement de la file, tests) ; Front ~1 jour ; plus la revue Cyber et la mise à jour de la politique de confidentialité.

## Piste 2 · Les .rofl de la session

**Disponibilité d'un replay (à vérifier).** Le client télécharge un replay depuis l'historique des parties.
- **Endpoints** :
  - `GET /lol-replays/v1/metadata/{gameId}` : l'état (téléchargeable, en cours, déjà là, incompatible, perdu ou expiré) ;
  - `POST /lol-replays/v1/rofls/{gameId}/download` : le téléchargement ;
  - `GET /lol-replays/v1/configuration` : la version du jeu et l'état de mise à jour ;
  - `GET /lol-replays/v1/rofls/path` : le dossier des replays.
- **Customs** : elles ont un replay téléchargeable. Preuve sur ce PC : les .rofl des scrims AscendTest (`EUW1-8061794095.rofl`, `EUW1-8061870769.rofl`, `EUW1-8061943314.rofl`), déjà importés dans le groupe.
- **Durée** : un replay n'est disponible chez Riot que pendant une durée limitée, et **ne se lit que sur le patch où la partie a été jouée**. Après la mise à jour suivante (environ 2 semaines), il devient « incompatible » ; plus tard, il expire côté Riot. La durée exacte côté serveur est à vérifier.

**(a) Chaque PC télécharge pour lui-même.**
- **Pour les joueurs** : à la fin d'une session, l'app demande au client de télécharger le replay de chaque partie de la session, celles que ce joueur a jouées. Simple et sans stockage ; ils ont leurs replays dans leur client.
- **Pour le coach absent : à vérifier, c'est le point décisif.** Peut-il télécharger le replay d'une partie qu'il n'a pas jouée ?
  - via l'historique d'un joueur ouvert dans son client : pour une partie classée, c'est en général possible depuis le profil d'un autre joueur ;
  - pour une **custom**, rien n'est garanti : elle n'apparaît pas toujours dans l'historique public d'un autre joueur ;
  - à tester sur un vrai client avec un compte qui n'a pas joué la partie.
- **Si c'est possible** : l'app du coach télécharge tout seule les parties de la session par leur `gameId`, que `team_session_games` connaît déjà, et (a) suffit.
- **Sinon**, il reste (b).
- **Sécurité** : deux POST ajoutés à la liste blanche du client LCU (download, et watch pour la piste 3), sur des chemins exacts avec un `gameId` numérique. Revue Cyber.
- **Coût** : 0 €.
- **Travail** : Back ~1 jour, Front ~0,5 jour.

**(b) Partage par un stockage Supabase.** Un joueur de la partie téléverse le .rofl dans un bucket privé, puis le staff du groupe le télécharge.

| | Valeur |
|---|---|
| Taille | ~20 Mo par partie (0,65 Mo/min), soit ~120 Mo par session de 6 parties |
| Rétention conseillée | 15 jours : un replay ne se lit plus après le patch suivant ; le garder plus longtemps ne sert à rien |
| Volume stocké | ~1 Go par équipe active (4 sessions par semaine, 15 jours) |
| Plan Pro (inclus) | 100 Go de stockage, 250 Go de sortie (egress) par mois |
| Au-delà | ~0,021 $ par Go et par mois stocké, ~0,09 $ par Go sorti |
| Coût réel au rythme actuel | **0 €** : 1 groupe actif, ~170 Ko stockés aujourd'hui |
| Seuil des 2 € | ~95 Go stockés au-delà du quota, ou ~22 Go de sortie au-delà du quota : il faudrait des dizaines d'équipes actives |

La sortie compte à chaque téléchargement : 2 membres du staff qui téléchargent une session, c'est ~240 Mo. Un plafond par fichier (bucket limité à 60 Mo) et un nombre maximal de fichiers par groupe gardent le coût sous contrôle. La purge à 15 jours doit passer par l'API Storage (une fonction ou l'app) : un `delete` SQL sur `storage.objects` ne supprime pas le fichier.

**Sécurité de (b), à faire relire par Cyber.**
- **Les puuid bruts.** Le .rofl contient le puuid Riot brut des 10 joueurs, adversaires compris. La règle Cyber M1 (01/12, rappelée dans `lcuCore.ts` et `appPuuids.ts`) dit que ce puuid ne quitte jamais le PC. Deux solutions :
  - réécrire le bloc de métadonnées du .rofl avant l'envoi, en remplaçant les puuid. Il faudra vérifier que le client lit encore le fichier (**à vérifier**) ;
  - ou faire décider l'utilisateur, avec l'avis de Cyber, d'une exception limitée au staff du groupe et à 15 jours.
- **Un fichier exécuté par le jeu.** Un .rofl modifié par un membre du groupe serait ouvert par le client LoL du coach. Les contrôles à faire :
  - l'en-tête du fichier ;
  - la taille ;
  - le `match_id` égal à celui de la partie de la session ;
  - une empreinte SHA-256 enregistrée par celui qui téléverse ;
  - un seul téléverseur par partie, membre de cette partie.
- **Les droits** : bucket privé, lecture par le staff du groupe uniquement, liens signés de courte durée.

**Travail** : Back ~2 jours (bucket et policies, téléversement, purge, contrôles), Front ~0,5 jour, plus la revue Cyber.

## Piste 3 · Lancer le lecteur de replay depuis Ascend

**Faisable (à vérifier sur un client).** Comme Replay Book :
1. Copier le .rofl importé dans le dossier Replays du client, sous le nom `<PLATEFORME>-<gameId>.rofl` (le dossier est déjà détecté).
2. Appeler `POST /lol-replays/v1/rofls/{gameId}/watch`. Le client ouvre le jeu en mode replay.

**Conditions** :
- **le client LoL doit être ouvert**, sans partie ni file d'attente en cours (la phase est déjà lue : `lol-gameflow/v1/gameflow-phase`) ;
- **le patch du replay doit être celui du client** : la version est dans le header du .rofl, à comparer à `GET /lol-replays/v1/configuration`. Sinon, le bouton est désactivé avec « Replay d'un ancien patch : le client LoL ne peut plus le lire ». C'est une limite de Riot, aucun contournement n'est possible ;
- le client ne doit pas être en pleine mise à jour.

**Sécurité, revue Cyber.**
- Un POST de plus sur la liste blanche, sur un chemin exact.
- La copie ne se fait que vers le dossier Replays détecté, avec un nom recalculé par l'app : jamais un chemin venu d'ailleurs.
- Le fichier est relu et contrôlé (header, taille) avant la copie.

**Coût** : 0 €.

**Travail** : Back ~1 jour (copie, contrôle du patch, appel, tests), Front ~0,5 jour (bouton, états désactivés).

## Complément (A) · « Revoir » sur la POV YouTube d'un coéquipier

**Aujourd'hui.** Dans la fiche individuelle, « Revoir » ouvre l'enregistrement local au moment voulu :
- `vodSeekSec` = temps de jeu de la mort − 10 s (`playerSessionStatsCore`) ;
- le lecteur le convertit en temps vidéo avec le décalage propre à cet enregistrement (`eventSync.deriveOffsetSec`, `startOffsetSec`).

Sur la fiche d'un autre joueur, il n'y a pas d'enregistrement sur ce PC : le bouton est grisé.

**Ce qu'il faut, quelle que soit la solution.** La POV publiée (piste 1) doit porter **son décalage vidéo/jeu**.
- La table des POV gagne une colonne `video_offset_sec`, calculée sur le PC du joueur au moment de l'envoi, avec la même règle (`deriveOffsetSec`).
- Le moment à ouvrir vaut alors : `t = vodSeekSec − video_offset_sec` (même convention que `eventSync` : temps vidéo = temps de jeu − décalage), arrondi à la seconde et jamais négatif.
- Sans décalage connu (une vieille POV), on ouvre à `vodSeekSec`, en indiquant « moment approximatif ».

| Solution | CSP (`frame-src`) | Sécurité (Cyber) | Vidéo non répertoriée | Expérience |
|---|---|---|---|---|
| **Extension navigateur** | Rien dans l'app | Nouveau code à maintenir et à publier sur le Chrome Web Store, droits sur youtube.com, compte développeur : une nouvelle surface d'attaque pour rien | Se lit (le lien suffit) | Le joueur doit l'installer ; et elle n'apporte rien, puisque YouTube accepte déjà `&t=` dans l'adresse |
| **Navigateur par défaut** (`shell.openExternal('https://www.youtube.com/watch?v=ID&t=123s')`) | Aucun changement | Déjà prévu : toute adresse http(s) ouverte par l'app part dans le navigateur (`setWindowOpenHandler`). À ajouter : n'ouvrir qu'un identifiant YouTube validé (11 caractères `[A-Za-z0-9_-]`) | Se lit | On quitte l'app, mais on a le lecteur complet de YouTube (qualité, vitesse) |
| **Lecteur intégré** (`<iframe src="https://www.youtube-nocookie.com/embed/ID?start=123&autoplay=1">`) | **Déjà autorisé** sur le desktop (`out/renderer/index.html`) et sur le web (`web/public/_headers`) : `frame-src https://www.youtube.com https://www.youtube-nocookie.com` | Aucun nouveau domaine. Garder l'identifiant validé et un `sandbox` sur l'iframe | Se lit en intégré si l'intégration est permise. C'est le réglage par défaut de YouTube, et l'upload d'Ascend ne la désactive pas | **La meilleure** : la vidéo s'ouvre dans la fiche, comme « Revoir » en local. Ce lecteur existe déjà dans l'app avec `start=` (Review VOD, réunions, micro-reviews) |
| Fenêtre Electron dédiée sur youtube.com | Fenêtre séparée, sans preload | Plus de code : session à part, navigation limitée à YouTube, connexion Google dans l'app | Se lit | Pas mieux que le lecteur intégré, pour plus de risques |

**Conseil : le lecteur intégré, avec un lien « Ouvrir sur YouTube » à côté** (la solution « navigateur par défaut », en secours). Pas d'extension : elle ne règle rien que l'adresse `&t=` ne règle déjà.

- **À vérifier dans l'app packagée** : YouTube refuse parfois une vidéo intégrée dans une page qui n'est pas en https, comme le `file://` d'Electron (« erreur 153 »). Les lecteurs déjà en place permettront de le constater. Si c'est le cas, la correction se fait côté Back : envoyer un en-tête `Referer` https pour youtube-nocookie seulement, via `session.webRequest`.
- **Droits** : la POV d'un coéquipier n'est proposée qu'au staff et au joueur lui-même, d'après la RLS de la table des POV. Un joueur qui ouvre la fiche d'un coéquipier ne la voit que si la décision de la piste 1 l'autorise.

**Travail** : Back ~0,5 jour (colonne `video_offset_sec`, calcul à l'envoi, calcul du moment, tests) ; Front ~0,5 jour (bouton actif, lecteur dans la fiche, lien de secours). Cela ne vient qu'après la piste 1.

## Décisions de l'utilisateur (DECISIONS 03/12)

1. **Quota YouTube** : la demande d'extension est à envoyer à Google (`GOOGLE_YOUTUBE_VERIFICATION.md` § 5).
2. **Son des POV de session : ACTIVÉ par défaut**, et chaque joueur peut le couper. Conséquences pour la piste 1 :
   - le consentement par groupe doit dire clairement que la voix de l'équipe part avec la vidéo ;
   - il faut mettre à jour la politique de confidentialité FR et EN : le § 4 bis dit aujourd'hui « sans audio par défaut », ce qui reste vrai pour l'upload automatique global mais plus pour les POV de session.
3. **Piste 2b : le puuid brut est RÉÉCRIT dans le fichier** avant l'envoi, sans exception à Cyber M1. **À vérifier en premier** : le client LoL lit-il encore un .rofl dont le bloc de métadonnées a été modifié ? Si le client vérifie une signature, la 2b n'est pas faisable dans cette forme.
4. Toujours ouvert : le test « le coach télécharge le replay d'une custom qu'il n'a pas jouée » sur un vrai client (5 minutes, deux comptes). Il décide si la 2a suffit au coach absent.
5. Piste 3 : codée le 03/12, validée par Cyber (RP1 à RP6). Elle reste à tester sur un vrai client.
