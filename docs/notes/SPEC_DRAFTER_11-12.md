# Spec — Drafter Ascend (11/12, version décidée)

Session de spécification du Chief, 11/12/2026. **Statut : décidé.** Toutes les questions de la première version ont
reçu une réponse de l'utilisateur, dans `docs/DECISIONS.md`, ligne du 11/12 « Drafter Ascend : réponses aux 17
questions ». Les autres sources sont les lignes du 11/12 « Drafter Ascend : on commence » et du 10/12 « Drafter Ascend
en ligne » et « Drafter.lol mis de côté ».

Aucun code, aucune migration, aucun deploy : le code a seulement été lu. Les tarifs ont été lus le 11/12 sur les pages
officielles de Cloudflare (Durable Objects, *pricing* et *limits*) et de Supabase (Realtime, *pricing* et *limits*).

**Contraintes :**
- coût visé 0 €, plafond absolu 2 € au-delà des paliers gratuits (prévenir avant tout coût) ;
- règles Riot pour les assets ;
- **aucune copie de l'apparence de drafter.lol** : le visuel vient des maquettes de la session Graphic ;
- aucune production modifiée sans le feu vert de l'utilisateur au moment voulu.

**Vocabulaire :**
- **Série** : les parties jouées contre un même adversaire lors d'un événement (Bo1, Bo3, Bo5, ou série libre de
  1 à 7 parties).
- **Game** : une partie de la série. Chaque game a sa draft de 20 étapes.
- **Salle** : la page en ligne où la draft se joue.
- **Équipe A** : l'équipe Ascend qui crée la série. **Équipe B** : l'adversaire. Les côtés bleu et rouge changent
  d'une game à l'autre ; A et B ne changent jamais.
- **Responsable** : la personne de l'équipe A qui tient la draft (pick, ban, lanes). Elle doit être connectée avec un
  compte confirmé. Au départ c'est celle qui crée la série ; la responsabilité peut être transmise.
- **Capitaine B** : la personne qui ouvre le lien adverse et drafte pour l'équipe B, sans aide.
- **Compte confirmé** : un compte Ascend dont l'e-mail est confirmé (`auth.users.email_confirmed_at` renseigné),
  **membre du groupe de l'événement**, quel que soit son rôle (joueur ou staff).
- **Survol** : le champion qu'une équipe a **cliqué** sans encore le valider. Passer la souris dessus ne compte pas.

---

## 1. L'existant à réutiliser

### 1.1 Draft Sim

- **Écrans.** L'onglet `draft` de `src/pages/Coaching/CoachingPage.tsx` affiche `DraftSimSection`
  (`src/components/analyst/DraftJournalSection.tsx`). Celui-ci enveloppe `DraftTab` (`src/pages/Team/DraftTab.tsx`).
  - Deux sous-onglets existent : « Préparation » et « Journal », gardés dans l'URL (`?draftView=…`). « Réponses »
    sera le troisième.
  - La web app reprend les mêmes composants (`web/src/pages/TeamPage.tsx`).
- **Ordre de draft.** `DRAFT_SEQUENCE` (`DraftTab.tsx`, l. 111-132), l'ordre pro en 20 étapes. Il est recopié tel quel
  au lot 1 et rappelé en 8.1.
- **Préparations.**
  - En local : Prisma `DraftPrep`, synchronisé par `sync_records`.
  - Partagées avec l'équipe : `public.team_drafts` (`20261113200040_e1_team_shared.sql`), **lisible par tous les
    membres**.
  - Rattachées à une session : `public.team_session_drafts` (`20261120110520_team_session_prep.sql`).
- **Journal.** `public.draft_log` (`20261119223819_analyst_draft_log_dossiers.sql`).
  - Lecture par les membres, mais **écriture réservée au staff** (`is_group_staff`). Or le responsable peut être un
    joueur : le rangement dans le journal se fait donc **côté serveur** (lot 6), pas depuis son navigateur.
  - Il est déjà rempli à partir des parties des sessions par `syncDraftsFromGames` (`electron/main/cloud/analyst.ts`,
    `web/src/analystWeb.ts`, `src/lib/draftLogCore.ts`). Le Drafter **complète** la ligne d'une partie, repérée par
    `match_id`, au lieu de la doubler.
- **Dossiers adverses.** `opponent_dossiers` : lisibles par le staff, et par les membres seulement une fois
  « publiés ». Les validateurs `private.is_pick_list` et `private.is_champion_list` sont réutilisables.
- **Rien n'existe pour le fearless ni pour les séries.** Le format Bo est sur `scrims.bo_format` et
  `tournament_matches.bo`.

### 1.2 Événements, adversaire, roster

- **Événements.** `public.calendar_events` (`group_id`, `kind` parmi scrim, tournament, …).
- **Détail du match.**
  - `public.scrims` porte `calendar_event_id`, `bo_format`, `opponent_scouting_id` et `opponent_key`. La RPC
    `save_match_event` remplit `team_scouting` (nom, op.gg) et `team_rosters` (joueurs et rôles).
  - Pour les tournois : `tournament_teams` (nom, `opgg_url`, joueurs) et `tournament_matches` (`calendar_event_id`,
    `bo`).
- **Purges.** Les rosters adverses de tournoi sont vidés à 6 mois et le scouting à 1 mois. **Le serveur de draft ne
  recopie aucun Riot ID adverse** : il ne garde que les noms d'équipes et les champions.

### 1.3 Fin de partie détectée par la session

- **Détection.** `electron/main/gameDetector.ts` (API Live Client) et `gameEndConfirmCore.ts`.
- **Écriture côté serveur.** L'app insère `{session_id, match_id}` dans `public.team_session_games` :
  - pour une partie Riot, par `reportGameToLiveTeamSessions` ;
  - pour une partie personnalisée, environ 30 s après la fin, par `reportCustomToLiveTeamSessions`
    (`electron/main/index.ts`).
- **Lien avec l'événement.** `team_sessions.calendar_event_id`.
- **Conséquence.** Cette insertion est le signal serveur « game terminée ». Elle fonctionne avec les versions déjà
  publiées de l'app.

### 1.4 Champions, images, CSP

- **Source.** Data Dragon uniquement :
  - version : `src/lib/ddragon.ts` ;
  - liste : `src/hooks/useAllChampions.ts` ;
  - icônes : `src/hooks/useChampionIconUrl.ts` ;
  - rôles probables (pour préremplir les lanes) : `src/lib/championRoles.ts`.
- **CSP de la web app** (`web/public/_headers`). Elle autorise déjà Data Dragon. Il faudra **ajouter le wss du
  serveur de draft** à `connect-src`, et le vérifier dans le vrai build.
- **Mention légale Riot.** La page l'affiche ; elle n'appelle pas l'API Riot.

### 1.5 Serveurs, liens, rôles

- **Durable Object déjà en place.** `cloudflare/riot-proxy` a un Durable Object SQLite (`RiotBudgetObject`) et
  vérifie le JWT Supabase avec `jose` (`src/index.ts`, l. 23-46). Ses modules purs sont testés par vitest depuis
  `tests/unit/riotProxy*.test.ts`. **Le lot 1 suit exactement ce modèle.**
- **Hébergement.** La web app `nexusmind-web` tourne sur Workers (`app.asc3nd.app`) et le site `ascend-site` sur
  `asc3nd.app`.
- **Liens à jeton.** `access_invite_links`, `group_invite_links` et `matchup_board_links` : jeton aléatoire, seul le
  hachage est stocké, plafonds de création.
- **Secrets serveur à serveur.** Un en-tête secret comparé à temps constant (`x-purge-secret`,
  `x-invite-link-secret`).

---

## 2. Architecture (décidé : Cloudflare Durable Objects)

### 2.1 Pièces

- **Page de la salle** : route publique de la web app, `app.asc3nd.app/draft/<série>`. Lien court à partager :
  `asc3nd.app/d/<série>`, une redirection servie par `ascend-site`.
  - **Le jeton du lien est dans le fragment** (`#…`), qui n'est jamais envoyé à un serveur ni écrit dans un journal
    d'accès. La page le transmet dans son premier message WebSocket.
- **Worker `ascend-draft`** (nouveau, séparé du riot-proxy), avec un Durable Object par série (`DraftRoom`, SQLite,
  WebSocket en hibernation, une alarme pour le timer) et un Durable Object unique `DraftBudget`, qui compte les séries
  créées dans la journée. Adresse : `draft.asc3nd.app`, ou workers.dev à défaut.
- **Supabase.** La table des séries (lien avec l'événement, la session et le responsable), les vérifications de
  compte, le signal de fin de game et le rangement dans le journal. Les Réponses y sont aussi.

### 2.2 Pourquoi les Durable Objects

- Le timer est **côté serveur** (alarme).
- Les contrôles anti-triche sont en un seul endroit.
- Les visiteurs n'ont besoin d'aucun compte.
- La base et le quota Realtime de production restent intacts.
- Au-delà du palier gratuit, les opérations **échouent au lieu d'être facturées**.

Supabase Realtime aurait demandé un timer « paresseux », des canaux publics falsifiables ou des comptes anonymes, et un
quota partagé avec la synchro de l'app.

### 2.3 Coût à 100 drafts par jour (inchangé, survol public compris)

Hypothèses : environ 35 séries, 6 clients par draft, environ 80 messages entrants par draft.

| Poste (palier gratuit quotidien) | Par jour | Part du gratuit |
|---|---|---|
| Requêtes DO (connexions, messages entrants comptés 20 pour 1, environ 25 alarmes par draft avec les lanes, annulations) | ≈ 3 700 | 3,7 % de 100 000 |
| Durée (hibernation entre deux messages) | ≈ 70 GB-s | 0,5 % de 13 000 |
| Lignes SQLite écrites | ≈ 5 000 | 5 % de 100 000 |
| Requêtes Worker (partagées avec riot-proxy, bot, web app) | ≈ 1 000 | 1 % de 100 000 |

**Coût : 0 €**, avec une marge d'environ ×20. Les messages sortants sont gratuits, donc la diffusion du survol à tous
ne coûte rien. Garde-fou : `DraftBudget` refuse toute nouvelle série au-delà de **300 séries par jour** (environ ×8 la
cible).

### 2.4 Règles du serveur

- **Rôles de connexion.** Chaque connexion annonce un rôle, vérifié par le DO :

  | Rôle | Comment il est prouvé | Droits |
  |---|---|---|
  | `holderA` | JWT Supabase valide **et** `uid` = responsable actuel de la série | Agir pour l'équipe A ; piloter la série |
  | `memberA` | JWT valide d'un membre confirmé du groupe A, qui n'est pas responsable | Lecture seule ; peut recevoir la responsabilité |
  | `captainB` | jeton du lien adverse | Agir pour l'équipe B |
  | `spectator` | jeton du lien spectateur | Lecture seule |

  Le DO ne stocke que les hachages SHA-256 des deux jetons. Le responsable peut révoquer et régénérer chaque lien ;
  les connexions de l'ancien lien sont alors fermées.
- **Contrôles d'une action.** Le DO l'accepte seulement si :
  - elle vient du camp dont c'est le tour ;
  - elle porte sur l'étape en cours ;
  - le champion est dans la liste figée à la création ;
  - il n'est ni banni ni pris dans la game ;
  - il n'est pas interdit par le fearless pour ce camp.
- **Timer.** L'échéance est calculée et appliquée par le serveur (alarme). Les clients n'affichent qu'un compte à
  rebours vers l'échéance reçue, sous forme de barre dans la case active (5.9).
- **Limites.** 30 connexions par série, 10 messages par seconde et par connexion, 2 Ko par message, 7 games par série.
- **Durée de vie.** Les jetons deviennent invalides 24 h après la dernière game. La série est effacée du DO 7 jours
  après sa fin (la copie reste dans le journal).
- **Ce que le DO ne contient jamais :** les données de préparation (Réponses, préparations Draft Sim, dossiers), les
  Riot ID, les adresses e-mail. Il connaît seulement les `uid` du responsable et des membres connectés.

---

## 3. Le parcours

1. **Lancer.** Sur un événement scrim ou tournoi, le bouton « Lancer la draft » est proposé à **tout membre confirmé du
   groupe**, joueur ou staff. Le panneau est prérempli :
   - nom de l'adversaire ;
   - format : Bo1, Bo3 ou Bo5 selon l'événement, ou série libre ;
   - **fearless complet par défaut**, avec la variante « souple » en option ;
   - timer : 30 s par défaut, réglable de 20 à 60 s, ou « sans timer » ;
   - pénalités « proposées » ou non (5.3) ;
   - côté de l'équipe A pour la game 1.

   La personne qui lance devient **responsable**.
2. **Liens.** Le panneau donne le **lien adverse**, à envoyer au capitaine B, et le **lien spectateur**. Le
   responsable entre dans la salle avec sa vue Ascend. Les autres membres de l'équipe A qui ouvrent la salle connectés
   la voient en lecture seule (`memberA`), sans aide.
3. **« Prêt ».** Le capitaine B et le responsable passent « prêt ». À la game 1, c'est aussi le moment de l'accord sur
   les pénalités (5.3).
4. **Draft.** 20 étapes. Le survol est visible de tous. La validation joue une animation à un battement (5.1).
   L'annulation est possible (5.2).
5. **Fin de draft et lanes.** Une fenêtre de grâce de 10 s permet encore une annulation, puis vient la phase de lanes
   d'environ 30 s : chaque équipe place ses champions (5.5).
6. **La game se joue.** La salle affiche « Game N en cours ».
7. **Enchaînement automatique.**
   1. L'app d'un joueur inscrit la game dans `team_session_games`.
   2. Un trigger Supabase prévient le worker avec un secret partagé.
   3. Le DO clôt la game N, garde son `match_id` et son résultat, et ouvre la game N+1.
   4. **Toutes les pages connectées basculent d'elles-mêmes, sans rechargement.**

   Bouton de secours du responsable : « Game suivante ».
8. **Choix du côté.** À partir de la game 2, l'équipe perdante choisit son côté, **sans limite de temps** ; la draft
   ne commence pas tant que le choix n'est pas fait (5.7).
9. **Game N+1.** Le récapitulatif des champions injouables par game est affiché (5.6). Les anciens bans de l'équipe
   sont proposés en un clic dans chaque phase de ban. Une pénalité éventuelle retire des bans (5.3).
10. **Fin de série.** Quand le Bo est joué, ou que le responsable clôt la série, l'écran « Vérifier les lanes » s'ouvre
    (5.8). Au clic du responsable sur « Ranger dans le journal », ou 24 h après la dernière game, le serveur range
    chaque game dans le journal Draft Sim du groupe A (lot 6) :
    - les lanes placées par chaque équipe, corrigées s'il y a lieu, servent de rôles ;
    - les annulations et pénalités vont dans les notes ;
    - le `match_id` sert à compléter la ligne existante.

---

## 4. Qui voit quoi

| Élément | Capitaine B (lien adverse) | Spectateur | Membre A connecté | **Responsable** |
|---|---|---|---|---|
| Draft, timer, série, récap des injouables, pénalités | oui | oui | oui | oui |
| Survol de chaque équipe | oui | oui | oui | oui |
| Agir (survol, validation, annulation, lanes, côté) | pour B | non | non | pour A |
| Pause, game suivante, clôture, liens, transmission | non | non | non | oui |
| Proposition de pénalité quand A est lésée | non | non | non | oui |
| Proposition de pénalité quand B est lésée | oui | non | non | non |
| Joueurs, rôles et op.gg de l'adversaire | non | non | non | oui (lus depuis l'événement) |
| **Aide de préparation** | **jamais** | **jamais** | non | **oui** |

### 4.1 L'aide reste dans le seul navigateur du responsable

1. **Où l'aide est construite.** Elle est construite **dans le navigateur du responsable**, à partir de ce que **son
   propre compte** peut lire sous RLS : la bibliothèque de Réponses, les compositions et les préparations actives du groupe, avec leurs menaces (lisibles par les membres, décision 14, 6.2, 6.4 et 6.8). Depuis
   la décision « aide ciblée et situationnelle » (6.3), la salle n'affiche plus ni la préparation Draft Sim ni les
   dossiers adverses.

   Ces données sont croisées localement avec l'état public de la draft. Un responsable joueur voit donc la même aide qu'un
   responsable staff.
2. **Le serveur de draft ne reçoit jamais l'aide.** Aucun message du protocole ne la contient (8.1 en donne la liste
   fermée). Elle ne peut donc pas partir vers le capitaine B, même par une faille du DO.
3. **La RLS est la barrière.** Le capitaine B n'a pas de session Supabase de ce groupe, donc aucune requête de sa page
   ne peut lire les menaces, les réponses ni les préparations, même avec le code de la page entre les mains.
4. **Seule la sélection cliquée part au serveur.** Le survol est public (décision 6) : la page ne doit **jamais**
   sélectionner un champion seule. Survoler à la souris une suggestion de l'aide n'envoie rien ; seul un clic envoie
   un survol.
5. **« Masquer l'aide ».** Un bouton et un raccourci clavier retirent tout marquage, pour un responsable qui diffuse
   son écran.

### 4.2 La transmission ne transmet que le droit d'agir

- La cible doit être **un membre confirmé du même groupe A**, vérifié côté serveur (RPC Supabase sous le JWT de la
  cible), et **connecté à la salle** avec ce compte.
- Le capitaine B et un spectateur n'ont pas de compte vérifié dans ce groupe. Ils ne peuvent donc **ni recevoir ni
  demander** la responsabilité.
- Plus tard, avec deux équipes Ascend, la cible devra être membre du groupe du **même camp** : la règle est
  « membre du groupe lié à ce camp », jamais « un compte Ascend quelconque ».
- **Rien n'est transmis d'un navigateur à l'autre.** Le nouveau responsable charge l'aide **depuis son propre compte**.
  L'ancien perd immédiatement le droit d'agir et l'affichage de l'aide en salle.
- Contrôle Cyber (lot 8) :
  - tentative de transmission vers l'`uid` d'un capitaine B connecté par lien : refus ;
  - vers un compte non confirmé : refus ;
  - vers un membre d'un autre groupe : refus ;
  - capture du trafic du capitaine B et du spectateur pendant une série avec transmission : aucune donnée de
    préparation.

---

## 5. Mécaniques nouvelles

### 5.1 Survol public et validation

- Un clic sur un champion le place en **survol** dans l'emplacement de l'étape en cours, visible de tous en direct.
  Un autre clic le remplace. Le survol n'est possible que pour le camp dont c'est le tour.
- Le bouton unique **« Valider »** (5.9), placé sur la case active, verrouille le survol. Tous les clients jouent alors une **animation à un battement** (« heartbeat ») sur
  l'emplacement. Le serveur envoie un événement « validé » distinct d'une mise à jour, pour que l'animation ne joue
  qu'une fois, et pas à chaque reconnexion.
- **Fin du timer :**
  - un survol présent est validé ;
  - sans survol, un ban reste **vide** et un pick est **tiré au hasard** parmi les champions disponibles pour ce camp.
    Le tirage se fait sur le serveur, avec `crypto.getRandomValues`.

  L'action est marquée « automatique » dans l'historique.

### 5.2 Annulation d'une action validée

- **Qui :** le camp qui a validé (responsable pour A, capitaine B pour B), seulement pour **sa propre** action.
- **Quoi :** **la dernière action validée de la draft**, si elle appartient à ce camp. Cela comprend une action
  automatique (ban vide ou pick au hasard après la fin du timer).
- **Quand :** tant que l'action suivante de la draft n'est pas validée. Pour la 20e action, pendant la fenêtre de grâce
  de 10 s avant la phase de lanes.
- **Effet :**
  - l'emplacement redevient l'étape en cours ;
  - le champion retiré redevient disponible ;
  - le survol éventuel de l'étape suivante est effacé ;
  - le timer repart pour une **durée pleine** ;
  - l'historique de la game garde la trace : « B a annulé Ahri (pick 3) ».
- **Anti-blocage :** 3 annulations au plus par camp et par game. Ensuite le bouton disparaît pour ce camp.
- **Déclencheur de pénalité :** chaque annulation, si les pénalités sont actives (5.3).

### 5.3 Pénalités optionnelles

1. **Proposition.** À la création, le responsable choisit « Proposer les pénalités » ou non.
2. **Accord.** S'il les propose, l'écran « prêt » de la game 1 montre aux deux camps la case « J'accepte les
   pénalités ». Elles sont **actives pour toute la série seulement si les deux camps la cochent** au moment où ils
   passent « prêt ».
   - Sinon elles sont désactivées pour la série, et la salle l'affiche.
   - L'état reste visible dans l'en-tête : « Pénalités : actives » ou « désactivées ».
3. **Faits déclencheurs.** Ce sont les annulations de 5.2, qui couvrent les deux cas décidés :
   - **changement de champion au dernier moment** : annulation d'un pick ou d'un ban validé ;
   - **champion ajouté après un timer expiré sur case vide** : annulation d'une action automatique, puis nouveau choix.
4. **Proposition à l'équipe lésée.** C'est l'autre camp (responsable ou capitaine B).
   - Il voit, dans un bandeau intégré à son côté de la salle (pas de fenêtre), « B a changé Ahri → Syndra. Punir : un
     ban en moins à la game suivante ? » avec deux boutons, **Punir** et **Laisser**.
   - Il peut répondre jusqu'à la fin de la phase de lanes. Sans réponse, c'est « Laisser ».
   - Une seule décision par fait. Les autres clients ne voient que le résultat : « Pénalité : B, −1 ban en G3 ».
5. **Effet.**
   - À la game suivante, l'équipe punie perd **son dernier ban encore disponible**, en partant de la fin : ban 5 (2e
     phase), puis ban 4, et ainsi de suite.
   - L'étape est sautée par le serveur et l'emplacement est marqué « Pénalité ».
   - Les pénalités se cumulent, jusqu'à 5 bans au plus.
   - La pénalité suit l'**équipe**, pas le côté.
   - Si la game était la dernière de la série, la pénalité est seulement notée dans le journal.

### 5.4 Transmission de la responsabilité

1. Le responsable ouvre « Transmettre ». La liste montre les **membres confirmés du groupe A actuellement connectés à la
   salle**, avec leur nom Ascend.
2. Il en choisit un. La personne choisie voit dans sa salle « X te transmet la draft » avec les boutons **Accepter**
   et **Refuser**. Sans réponse en 60 s, la demande est annulée.
3. À l'acceptation, le DO **revérifie** la cible : JWT valide, `uid` égal à celui de la demande, et appartenance
   confirmée au groupe A par la RPC Supabase. Puis il change le responsable et en informe Supabase (colonne du
   responsable actuel de la série, lot 2).
4. L'ancien responsable passe en `memberA` (lecture seule) et la nouvelle personne reçoit les droits.
5. Effets en cours de draft :
   - le survol en cours est gardé ;
   - le timer n'est pas arrêté ;
   - une pénalité en attente de réponse passe au nouveau responsable.
6. Secours : si le responsable est déconnecté depuis plus de 2 min, un autre membre confirmé connecté voit « Prendre
   la main ». Même vérification ; l'historique garde la trace.

### 5.5 Phase de lanes (les rôles)

- **Quand.** Elle commence après la fenêtre de grâce de 10 s qui suit la 20e action. Elle dure **30 s**. En mode
  « sans timer », elle n'a pas de limite et se termine quand les deux camps ont validé.
- **Placement.** Chaque camp voit son panneau de picks devenir **cinq cases TOP, JUNGLE, MID, ADC, SUPPORT**,
  préremplies par le rôle le plus probable de chaque champion (`championRoles`, puis l'ordre de pick en cas
  d'égalité).
- **Correction.** Le camp corrige par **glisser-déposer** : déposer un champion sur une case occupée **échange** les
  deux. Au clavier ou au toucher : un clic sur un champion, puis un clic sur la case.
- **Visibilité.** Le placement est visible de tous en direct, comme le survol.
- **Fin.** Elle a lieu quand les deux camps ont cliqué « Lanes validées », ou à la fin des 30 s. À l'expiration, **les
  lanes déjà placées sont gardées** et la game est marquée « lanes non validées » pour le camp qui n'a pas validé ;
  elles pourront être corrigées à la fin du Bo (5.8).
- **Contrôle serveur.** Le placement doit être une permutation exacte des 5 picks du camp.
- **Après.** Les lanes deviennent les rôles du journal (TOP, JUNGLE, MID, ADC, SUPPORT, ce que `draft_log` attend
  déjà) et ordonnent le récapitulatif 5.6.

### 5.6 Section « Injouables », par lane, sur une seule ligne

À partir de la game 2, une section **« Injouables »** s'affiche au-dessus de la grille. Son titre et son contenu sont
**centrés horizontalement**. Elle remplace l'ancienne ligne « G1 : … vs … ». Elle reprend le rangement du modèle
« Series ban » fourni par l'utilisateur, en style Ascend, sans copier l'image. Décisions du 11/12 : « aide ciblée et
situationnelle », « section Injouables sur le modèle Series ban », « Injouables, une seule ligne ».

**Disposition : toujours une seule ligne.**
- **Lanes.** Cinq blocs côte à côte, un par lane (TOP, JUNGLE, MID, ADC, SUPPORT), chacun avec l'icône de sa lane.
- **Games.** Dans chaque bloc, **une colonne par game jouée** :
  - en haut, le champion de **notre** équipe à cette lane ;
  - en bas, celui de l'adversaire ;
  - sous la colonne, un petit repère « G1 », « G2 »… à la couleur du côté joué par notre équipe dans cette game.
- **Nouvelle game.** Elle **ajoute une colonne à droite** dans chaque bloc. La section ne passe jamais sur une
  deuxième ligne.
- **Taille.** Les icônes sont **plus petites** que celles de la grille.
  - En Bo5, il y a 4 colonnes par bloc, soit 40 icônes. La ligne doit tenir à la plus petite des 3 tailles d'écran.
  - Sinon, les icônes rapetissent jusqu'à un minimum lisible fixé par Graphic.
  - Au-delà, la ligne défile horizontalement dans son cadre. Elle ne revient jamais à la ligne.

**« Notre » équipe selon la vue :**
- responsable, membres de A et spectateurs : A en haut, B en bas ;
- capitaine B : B en haut, A en bas.

**Lanes utilisées.** Ce sont celles de la phase de lanes (5.5), qu'elles aient été validées ou gardées à
l'expiration du timer.

**Fearless :**
- En **fearless complet**, toutes les icônes de la section sont grisées : injouables pour les deux équipes.
- En **fearless souple**, chaque champion n'est injouable que pour l'équipe qui l'a joué. La rangée du haut est
  « injouable pour nous », celle du bas « injouable pour l'adversaire ». Une légende courte le rappelle.

**Grille et anciens bans :**
- Dans la grille, un champion injouable reste visible, grisé et barré, avec un petit badge « G1 » ou « G2 ». Aucune
  bulle d'aide n'est nécessaire.
- Les **anciens bans** ne sont pas interdits et n'apparaissent pas dans la section. La section **« Rebannir »** du
  camp dont c'est le tour les propose, et **un clic** les met en survol. Il reste à valider.
  - Elle est **réduite par défaut pendant les phases de pick**.
  - Elle se **rouvre toute seule** au début de chaque phase de ban.
- Les sections « Injouables » et « Rebannir » ont un bouton **Réduire** (5.9).

### 5.7 Choix du côté

- **Qui.** À partir de la game 2, c'est **l'équipe perdante** qui choisit : responsable pour A, capitaine B pour B.
  Il n'y a **pas de limite de temps**, et la draft ne démarre pas sans ce choix.
- **Résultat.** Il vient du `match_id` transmis par la session (champ `win` de la partie).
- **Résultat inconnu** (partie personnalisée que Riot ne renvoie pas, ou game passée par le bouton de secours) : la
  salle demande « Qui a gagné la game N ? ». Un camp répond, l'autre confirme. Le choix du côté suit.

### 5.8 Correction des lanes en fin de Bo

Décision du 11/12, « Drafter, timer des lanes ».

**À l'expiration du timer des lanes :**
- le placement en cours de chaque camp est **gardé tel quel** (préremplissage et déplacements déjà faits) ;
- la game est marquée **« lanes non validées »** pour le camp qui n'a pas cliqué « Lanes validées » ;
- la série continue normalement : rien n'est corrigé pendant le Bo.

**Écran « Vérifier les lanes ».** Il s'ouvre dès que la série est finie (Bo joué ou série close par le responsable).
- Il montre, game par game, les 5 champions de chaque camp sur leurs cases TOP → SUPPORT, avec la même
  manipulation qu'en 5.5 (glisser-déposer et échange, ou deux clics).
- Les games marquées « lanes non validées » sont mises en avant en premier.

**Qui peut corriger :**
- **chaque camp ses propres lanes** : le responsable pour A, le capitaine B pour B ;
- **le responsable peut aussi corriger les lanes de B**, parce que le journal rangé est la copie du groupe A et que le
  capitaine B est souvent déjà parti. Une correction faite par A sur B est notée « corrigé par A » dans l'historique ;
- personne d'autre : ni spectateur, ni membre A non responsable.

**Jusqu'à quand :** **avant l'écriture dans le journal**.
- L'écriture a lieu quand le responsable clique **« Ranger dans le journal »**, ou automatiquement **24 h après la
  dernière game** (à l'expiration des liens) s'il ne l'a pas fait.
- Une fois rangée, la série est figée dans le salon : l'écran affiche « Rangé dans le journal ».
- **Après l'écriture**, une correction reste possible, mais seulement **dans Draft Sim › Journal**, par le **staff** du
  groupe A, avec les droits de modification déjà en place sur `draft_log`. Rien de nouveau n'est à construire pour ce
  cas, et un responsable joueur ne peut plus corriger après le rangement.

**Contrôle serveur :** chaque correction doit être une permutation exacte des 5 picks du camp pour cette game. Elle
est refusée après le rangement.

---

### 5.9 Salle épurée : tour, timer et validation sur les panneaux latéraux

Décision du 11/12, « Salle de draft épurée ». Elle ne touche que l'interface : **le protocole serveur ne change pas**.
Le timer reste décidé par le serveur, et « Valider » envoie le même message que `lock`.

**Éléments supprimés :**
- la barre d'action du bas (« <champion> sera banni… », « Annuler », « Bannir ») ;
- le bandeau central (phase, « X choisit / bannit », gros timer, étape n/20) ;
- la barre de phases (segments colorés en haut).

**Remplacés par la case active**, sur le panneau latéral du camp dont c'est le tour :
- **Tour et phase.**
  - Ils se lisent **seulement à la case de ban ou de pick active**, visible de tous.
  - Son cadre est **cyan lumineux**, avec une **lumière qui tourne autour du cadre**, comme une animation de
    chargement.
  - Il n'y a qu'une case active à la fois.
  - Avec `prefers-reduced-motion`, le cadre reste cyan, sans lumière qui tourne (précision de cette spec).
- **Timer.**
  - Une **barre se consomme dans la case active**.
  - L'échéance reste calculée et appliquée par le serveur (2.4) ; la barre ne fait qu'afficher le temps restant.
  - Sans timer (option « sans »), il n'y a pas de barre.
- **Validation.**
  - Un **unique bouton « Valider »**, pour un ban comme pour un pick, est collé à la case active.
  - Seul le camp dont c'est le tour le voit, et seulement quand il a un survol.
  - Il envoie le même message que `lock`.
  - Quand le temps est écoulé, la validation est automatique (5.1, inchangé).
- **Survol.** Le champion en survol s'affiche dans la case active (5.1, inchangé), sans texte « sera banni ».

**Éléments conservés :**
- **Annulation (5.2).** La barre du bas disparaît. Le bouton « Annuler » passe donc, en petit, sur la case de la
  dernière action validée du camp, tant qu'elle peut être annulée (précision de cette spec).
- **Pénalité (5.3).** Son bandeau reste intégré au côté de la salle de l'équipe lésée.

**Sections repliables**, chacun dans sa propre vue (choix gardé pour la série dans le navigateur, précision de cette
spec) :
- **« Rebannir »** (anciens bans, 5.6).
  - Elle est réduite par défaut pendant les phases de pick.
  - Elle se rouvre toute seule à chaque phase de ban.
  - Une ouverture à la main dure jusqu'à la phase de pick suivante.
- **« Injouables »** (5.6), avec un bouton **Réduire**.
  - En réduit, plus de titre (« Injouables · Fearless · 30 champions »).
  - Il ne reste que les lanes et les champions, sur une hauteur minimale.

### 5.10 Lien Drafter créé avec l'événement (décision du 11/12)

Créer un scrim ou un officiel dans le Planning crée sa série et son lien. Le lien se partage à l'avance et la salle
s'ouvre à l'heure prévue, ou plus tard en cas de retard. Elle marche sans adversaire identifié, sans scouting et sans
préparation (décision du 11/12). Migration `20261218000000_draft_series_autolink.sql`, test
`scripts/test-draft-autolink.mjs`.

**Trigger serveur, pas un appel client.** La série est créée par un trigger sur `calendar_events`, dans la même
transaction que l'événement. Raisons :
- tous les chemins de création sont couverts (`save_match_event` de l'app et du web, tournois, insertions directes) ;
- une app ancienne sans le code n'oublie pas de lien ;
- aucun appel réseau de plus, et pas d'état « événement créé, lien raté » à rattraper.

Le trigger ne fait jamais échouer l'événement : au-delà d'un plafond, l'événement est créé sans lien.

**Ce qui est créé.** Une ligne `draft_series` marquée `auto`, avec son heure prévue `scheduled_at` (= début de l'événement)
et deux jetons, adverse et spectateur. Les jetons sont dans une table à part, `draft_series_links`, lisible seulement par
le responsable, le staff et les éditeurs du Planning du groupe A (décision du 11/12 sur Cyber AL-3). Un joueur ne voit que
« Mon lien » : l'adresse de la salle sans jeton, ouverte avec son compte. Pas de Realtime sur cette table.
- Responsable par défaut : la personne qui crée l'événement (ou qui clique « Créer le lien »), seulement si c'est un membre
  confirmé du groupe. Sinon personne, et le premier membre qui ouvre la salle le devient (Cyber AL-2 : `created_by` est
  choisi par le client, il ne fait pas foi).
- L'adversaire et le Bo ne viennent que du scrim du même groupe (Cyber AL-1).
- Réglages par défaut : ceux du panneau « Lancer la draft » (Bo de l'événement, sinon Bo1 ; fearless complet ; 30 s ;
  pénalités proposées ; côté bleu en game 1).
- Adversaire : le nom de l'adversaire de l'événement, nettoyé comme dans le panneau, sinon « Adversaire ». Il suit les
  changements de l'adversaire et du Bo tant que la salle n'est pas ouverte.
- **La salle Cloudflare n'existe pas encore.** Elle est créée à l'ouverture réelle (plus bas), avec ces jetons.

**Le lien.** `asc3nd.app/d/<série>#<jeton>`, comme aujourd'hui. Il est dans le détail du créneau du Planning (app et web),
avec « Adverse » et « Spectateur » (copier) et « Ouvrir la salle ». La grille du calendrier et ses contrôles ne changent pas.
- À partir de 1280 px, le panneau est haut et étroit : un bloc « Salle de draft » dans l'onglet Match, avec l'heure
  d'ouverture.
- Sous 1280 px, le panneau est large et bas (12 px libres à 1024) : une ligne au bout de la date, dans l'en-tête. L'heure
  d'ouverture est dans l'infobulle.

**Avant l'heure : la salle d'attente.** La page de la salle demande d'abord l'état de la série (RPC
`draft_series_gate`, appelable sans compte avec le jeton du lien) :
- `waiting` : compte à rebours vers l'heure prévue, noms des deux équipes. La page revérifie toute seule (toutes les
  20 s, et à zéro).
- Après l'heure, sans salle ouverte : « La salle s'ouvre dès que <équipe A> arrive ». Elle reste utilisable en cas de
  retard, sans limite.
- `open` : la salle habituelle. `manual` (série lancée à la main) : la salle habituelle, sans attente.
- `unknown` : lien révoqué ou série effacée.

**Ouvrir la salle.** RPC `claim_draft_series`, puis la création habituelle de la salle (`POST /v1/series`).
- À partir de l'heure prévue, **tout membre confirmé du groupe A** peut ouvrir. La page du responsable ouvre seule à
  l'heure. Les autres membres ont un bouton « Ouvrir la salle ».
- **Avant l'heure**, seuls le responsable et le staff du groupe peuvent ouvrir (« Ouvrir maintenant »).
- Celui qui ouvre devient responsable (« celui qui lance fait la draft », décision 10). La transmission reste possible
  dans la salle.
- Le worker crée la salle avec les jetons de la base (RPC `draft_series_room_links`, appelée avec le JWT du responsable)
  au lieu d'en tirer de nouveaux. Le lien partagé à l'avance marche donc tel quel.
- Le capitaine B n'ouvre jamais la salle : il n'a pas de compte, et la liste des champions vient de l'équipe A.

**Heure modifiée, événement supprimé.** Tant que la salle n'est pas ouverte :
- l'heure de l'événement change → `scheduled_at` suit ;
- l'événement devient autre chose qu'un scrim ou un officiel → la série et ses jetons sont effacés ;
- l'événement est supprimé → la série et ses jetons sont effacés, le lien répond `unknown` (révoqué).

Une salle déjà ouverte n'est plus touchée : elle vit sa vie (révocation des liens dans la salle, 8.2).

**Plafonds.** Le plafond de 20 séries par jour du lancement à la main ne compte plus les séries `auto`. Les séries `auto`
ont le leur, sans jamais bloquer l'événement : 20 par groupe et par jour **prévu**, et 200 séries `auto` pas encore
ouvertes par groupe. Au-delà, l'événement est créé sans lien. Le bouton « Lancer la draft » et « Créer le lien »
restent possibles. Le garde-fou de 300 salles par jour du worker compte les salles à leur ouverture réelle.

**Purge.** Une série encore ouverte est effacée 7 jours après **la plus tardive de son heure prévue et de son ouverture
réelle** (création pour une série lancée à la main, comme avant). Un scrim prévu dans 10 jours n'est donc pas purgé avant
J+17. La purge reste éteinte tant que `20261212110400` n'est pas appliquée.

**Rétention de la salle.** La salle Cloudflare n'existe qu'à partir de l'ouverture réelle. Ses 7 jours (2.4) comptent donc
depuis l'ouverture, jamais depuis la création de l'événement.

**Événements récurrents.** Ils n'existent pas : `calendar_events` n'a pas de récurrence. Seules les disponibilités sont
récurrentes. Rien à faire.

**Événements déjà existants.** Rien de rétroactif. Leur détail montre « Créer le lien » (RPC `ensure_event_draft_series`,
membre confirmé du groupe), qui crée la même série `auto`. Le même bouton sert quand un plafond a sauté le lien.

**« Lancer la draft »** reste là pour tous les événements, en secours, ou pour d'autres réglages. Il crée une série
manuelle, comme avant. Les réglages d'une série `auto` ne se modifient pas avant l'ouverture (v1).

**Limites connues (v1) :**
- un lien régénéré dans la salle (8.2) n'est pas reporté dans le détail du créneau, qui garde l'ancien lien ;
- la base garde les jetons en clair (table à part, lecture réservée au responsable, au staff et aux éditeurs du Planning) :
  c'est le prix d'un lien qu'on peut recopier à tout moment.

## 6. Draft Sim › Réponses et Compositions

### 6.1 Ce que le coach saisit

Décisions du 11/12, « Réponses et synergies globales à l'équipe » et « Organisation Préparation / Réponses : option A ». Maquettes de référence : `13d`
(Préparation) et `13e` (Réponses), dans `docs/notes/drafter-11-12/`.
- **Réponses = la bibliothèque de l'équipe.**
  - Elle relie un champion menaçant à ses réponses, et chaque réponse à ses synergies.
  - Elle est écrite une fois par groupe et vaut pour **tous les adversaires** : « Azir → réponses → synergies » sert
    chaque fois qu'Azir est une menace.
  - Le staff l'enrichit au fil du temps, quand le champion pool des joueurs évolue.
- **La liste des menaces d'un adversaire vit dans sa Préparation** (6.8). La ligne « Menaces de <adversaire> » s'y
  affiche en icônes. Les réponses et synergies y sont **reprises automatiquement** de la bibliothèque.

**Sous-onglet Réponses** (`?draftView=answers`, maquette `13e`). Il n'a **pas de sélecteur d'adversaire**. Trois
colonnes :
- **Menaces connues.** Les champions de la bibliothèque, chacun avec son rôle, ses nombres de réponses et de
  synergies, et un repère « N adversaires » : le nombre de préparations dont la liste le contient (calculé).
  - En dessous, « Souvent joués par tes adversaires » propose des champions venus du scouting ; un clic les ajoute.
- **Réponses à <menace>.** Jusqu'à 8 champions, chacun d'un type « contre », « ban » ou « neutralise », avec une note
  et un repère « dans N plans » (calculé à partir des scénarios).
  - En dessous, « Dans le pool de <joueur> » propose les champions du pool de l'équipe qui répondent à la menace
    (lus dans les pools existants).
- **Synergies avec <réponse>.** Jusqu'à 5 champions qui vont avec cette réponse, avec une note et le même repère
  « dans N plans ».
  - En dessous, « Synergies connues » propose les champions du pool de l'équipe.

Les repères et les propositions sont **calculés** à partir de données existantes. Ils n'ajoutent aucune colonne.

### 6.2 Modèle (additif)

**Table `draft_answers`** : une ligne par champion menaçant et par groupe.
- **Colonnes.** `id`, `group_id`, `champion`, `answers` (jsonb), `note`, `updated_by`, `updated_at`.
- **Unicité.** Index unique `(group_id, champion)`. Une menace connue peut n'avoir encore aucune réponse.
- **Forme de `answers`.** `[{champion, kind, note?, synergies:[{champion, note?}]}]`.
- **Pourquoi une ligne par champion** plutôt qu'un gros document :
  - deux coachs qui éditent deux champions différents ne s'écrasent pas ;
  - le Realtime ne renvoie que le champion modifié.

**Les listes de menaces** ne sont pas dans cette table : ce sont la colonne `threats` de `draft_preps` (6.8).

**Règles :**
- **Validation** par une fonction privée :
  - clés Data Dragon ;
  - une réponse n'est pas le champion menaçant lui-même ;
  - pas de doublon, ni dans les réponses d'une menace, ni dans les synergies d'une réponse ;
  - tailles bornées (8 réponses, 5 synergies par réponse), notes de 200 caractères au plus.
- **RLS : lecture par tous les membres du groupe, écriture par le staff** (décision 14).
- **Diffusion** par le `postgres_changes` existant.
- **Pas de purge** (aucune donnée personnelle).

**Reprise des données : aucune.** La table `draft_answer_plans` d'une version précédente de cette spec n'a jamais été
créée : aucune migration et aucun code ne la citent (vérifié le 11/12). Le lot 7 part donc directement de ce modèle.

### 6.3 Suggestions dans la salle (responsable seul, ciblées et situationnelles, en bulles d'aide non bloquantes)

Décision du 11/12, « Drafter, aide en salle ciblée et situationnelle » : l'aide n'affiche que ce qui sert **à
l'instant de la draft**. Il n'y a **aucune section permanente** : ni bandeau latéral « Préparation », ni préparation
Draft Sim en fantôme dans les emplacements vides.

**Quelles menaces comptent.**
- **Source principale.** La liste de menaces de la **préparation retenue** pour la salle (6.8, option A).
- **Sans préparation.** S'il n'y a aucune préparation retenue, il n'y a **pas de menace de préparation** : pas de
  liste générale (précision de cette spec).
- **En plus, pendant les phases de ban :**
  - les menaces possibles des compos (6.5) ;
  - les picks attendus en face du plan actif (6.8).

**Quelles réponses.** Pour une menace pickée, les réponses et synergies viennent de la **bibliothèque du groupe**
(`draft_answers`), que la menace vienne de la préparation, d'une compo ou des picks attendus du plan actif.

Un champion adverse pické qui n'est dans **aucune** de ces sources ne déclenche pas de bulle de réponses, même s'il a
des réponses dans la bibliothèque. Cela évite de noyer l'aide (précision de cette spec).

Le rendu exact vient des maquettes de Graphic.

**Trois règles d'affichage**, recalculées à chaque nouvel état de la draft :

| Élément | Affiché seulement si | Retiré quand |
|---|---|---|
| **Menace** | elle n'est **pas bannie** (dans la game en cours) | elle est bannie, prise par nous, ou brûlée par le fearless pour l'adversaire |
| **Réponse** à une menace | cette menace a été **pickée** (validée) par l'adversaire | la réponse est bannie, prise par l'adversaire ou brûlée pour nous ; elle reste affichée, marquée « prise », si c'est nous qui l'avons pickée |
| **Synergie** d'une réponse | cette réponse a été **pickée** (validée) par nous | la synergie est bannie, prise par l'adversaire ou brûlée pour nous |

**Forme : des bulles d'aide** (décision du 11/12, « Compositions, réglages + forme de l'aide en salle »). Toutes les
aides de la salle (menaces, réponses, synergies, compos) prennent la forme de **bulles d'aide stylisées et modernes**,
qui remplacent les rangées et les repères seuls. Le dessin vient de Graphic ; l'orange est réservé aux compositions.

**Règles des bulles :**
1. **2 bulles au plus en même temps.** Une bulle traite **un sujet** et regroupe plusieurs champions :
   - « Menaces libres : … » ;
   - « Réponses à <menace> : … » ;
   - « Va avec <réponse> : … » ;
   - compo (6.5).

   Aucune bulle n'est affichée par champion.
2. **Elles ne cachent jamais** la grille active (les champions cliquables), le timer, ni l'indicateur du tour en cours.
   - Chaque bulle est ancrée dans une zone libre : la marge de notre colonne de picks, ou à côté du portrait adverse
     qui l'a déclenchée, avec une pointe vers lui.
   - Si la place manque (petite fenêtre), la bulle se replie en une pastille compacte au bord de la zone libre, qui
     se déplie au clic, toujours sans recouvrir ces éléments.
   - Contrôle aux 3 tailles d'écran, sans chevauchement entre bulles ni avec les toasts.
3. **Non bloquantes.**
   - Elles ne prennent pas le focus et n'empêchent aucun clic.
   - Elles n'ont pas besoin d'être fermées : elles disparaissent seules quand leur condition (tableau ci-dessus)
     devient fausse.
   - Un petit « × » masque une bulle pour le reste de la game.
   - Apparition et disparition brèves ; aucune animation si le système demande moins d'animations.
4. **Priorité quand plus de 2 bulles sont candidates :**
   - en phase de pick : compo possible, puis plan de la préparation (6.8), puis réponses à la dernière menace
     validée, puis synergies ;
   - en phase de ban : bans à prioriser des compos (6.5), puis plan de la préparation, puis menaces libres.

   Les bulles en attente sont signalées par un compteur discret « +N aides » dans la même zone libre ; un clic fait
   tourner les bulles affichées.
5. **Dans la grille**, seuls les champions des bulles **affichées** reçoivent un liseré fin, de la couleur de leur
   bulle. Un champion concerné par deux bulles n'a qu'un liseré.

Comportement :
- **Clic dans une bulle** : cliquer un champion dans une bulle le met en **survol**, exactement comme un clic dans la
  grille, donc visible de tous. C'est un clic explicite du responsable, conforme à 4.1, point 4. Survoler la bulle à
  la souris n'envoie rien.
- **Survol seul** (adverse ou nôtre) : il ne déclenche **aucune** bulle ; seule une validation compte.
- **Champions indisponibles** : ils ne figurent jamais dans une bulle. Une bulle dont tous les champions deviennent
  indisponibles disparaît.
- **« Masquer l'aide »** (bouton et raccourci) retire toutes les bulles et tous les liserés.

**Calcul et non-fuite (inchangés).**
- Tout le filtrage (bannie, pickée, disponible) est calculé **dans le navigateur du responsable**, à partir de l'état
  public de la draft, de la préparation et de la bibliothèque lues sous son propre compte.
- Le serveur de draft ne reçoit ni la préparation, ni la bibliothèque, ni le résultat du filtrage. Aucun message du protocole ne change.

### 6.4 Draft Sim › Compositions

Décision du 11/12, « Draft Sim : nouvel onglet Compositions ». C'est un quatrième sous-onglet de Draft Sim
(`?draftView=comps`). Une **composition** appartient au groupe. Elle est **générale** ou **liée à un adversaire** (`opponent_key`).

**Ce que le coach saisit :**
- **les 5 champions de la compo**, un par lane (TOP → SUPPORT) ;
- pour chaque champion, **des alternatives** : jusqu'à 4 champions qui tiennent la même place ;
- pour **chaque pick** de la compo (titulaire ou alternative), son **type** (décision du 11/12, « picks situationnels
  vs passe-partout ») :
  - **passe-partout** : il va avec tout le reste de la compo, y compris les picks situationnels (ex. Ashe, Ezreal).
    Il est **toujours compatible** avec tous les autres picks. C'est la valeur par défaut ;
  - **situationnel** : il dépend d'un autre pick de la compo.

  Ce classement est **propre à chaque compo** : un même champion peut être passe-partout dans l'une et situationnel
  dans l'autre ;
- pour chaque pick situationnel, ses **liens** (décision du 11/12, « Liens des picks situationnels ») :
  - **Choix.** Le coach choisit une ou plusieurs **autres** lanes de la compo. Ce sont les **lanes liées** du pick.
  - **Cases.** L'éditeur montre les champions **situationnels** de ces lanes (titulaires et alternatives), chacun
    avec une case à cocher. Une case cochée veut dire « va avec ». Les passe-partout de ces lanes apparaissent sans
    case, avec la mention « va avec tout ».
  - **Un lien vaut dans les deux sens.** Kai'Sa–Nautilus = Nautilus–Kai'Sa. Le lien s'affiche des deux côtés dans
    l'éditeur.
  - **Un champion sans case cochée est incompatible** avec le pick situationnel. Cette règle ne vaut qu'entre deux
    champions dont au moins un est situationnel **et dont aucun n'est passe-partout**. Il n'y a donc pas de lien
    « à éviter » à saisir : ne pas cocher suffit.

  Exemple : Braum coché avec Jinx ; Alistar coché avec Jinx et Kai'Sa ; Nautilus coché avec Kai'Sa. L'éditeur le
  résume ainsi : « Jinx → Alistar ou Braum ; Kai'Sa → Nautilus ou Alistar ». Ezreal, passe-partout, va avec les trois
  supports sans rien cocher ;
- **les irremplaçables** : 1 à 3 des 5 champions, marqués comme sans alternative possible (décision C1) ;
- **les bans à prioriser** : jusqu'à 5 champions, dans l'ordre ;
- **les menaces possibles** : jusqu'à 6 champions adverses qui gênent la compo, avec une note ;
- une **note** générale et une case **« active »** (seules les compos actives servent en salle, décision C2).

**Modèle (additif, même esprit que `draft_answers`).** Une table `draft_compositions` :
- colonnes `id`, `group_id`, `opponent_key` (null pour une compo générale), `name`, `note`, `active`, `position`
  (ordre choisi par le coach), `updated_by`, `updated_at` ;
- colonne `champions` en jsonb, exactement 5 entrées, une par lane :
  - forme : `[{lane, champion, irreplaceable, kind, links, alternatives:[{champion, kind, links}]}]` ;
  - `kind` vaut `flex` (passe-partout) ou `situational` ;
  - `links` vaut `[champion]` : les champions cochés ;
  - les lanes liées d'un pick se déduisent de ses liens, dans les deux sens ;
- colonnes `priority_bans` et `threats` en jsonb : `[{champion, note?}]`.

Règles :
- validation par une fonction privée, comme pour les Réponses :
  - clés Data Dragon, une entrée par lane ;
  - 1 à 3 irremplaçables ;
  - un champion n'apparaît qu'une fois dans la compo (titulaire ou alternative) ;
  - un irremplaçable n'a pas d'alternative et il est toujours passe-partout, parce qu'il est pris quoi qu'il arrive
    (décision C1) ;
  - un pick passe-partout n'enregistre aucun lien et n'est la cible d'aucun lien ;
  - un pick situationnel a 1 à 8 liens ;
  - chaque lien vise un champion **situationnel** de la compo (titulaire ou alternative) placé sur une **autre**
    lane ;
  - une même paire n'est enregistrée qu'une fois, même si les deux picks sont situationnels : le lien vaut dans les
    deux sens ;
  - tailles bornées, notes de 200 caractères au plus ;
- **RLS : lecture par tous les membres du groupe, écriture par le staff** ;
- diffusion par le `postgres_changes` existant ;
- pas de purge (aucune donnée personnelle).

C'est une table séparée de `draft_answers`, parce que la structure diffère (5 lanes, et non menace → réponse →
synergie). Elle est **créée dans la même migration** et suit les mêmes règles.

**Hors de ce chantier.** Les règles moteur qui tiennent compte de la draft adverse sont un **plan futur** (décision du
11/12). Exemple : un engage fort en face → un support de désengage. Cette spec ne les décrit pas. Les liens ci-dessus ne
regardent que **nos** picks.

### 6.5 Compositions dans la salle (responsable seul, ciblées, en bulles d'aide)

**Mêmes règles que 6.3.** Seul compte ce qui est **validé** (un survol ne déclenche rien). Tout est calculé dans le
navigateur du responsable. Le serveur de draft ne reçoit rien.

**Définitions**, pour la game en cours. Un champion est **disponible pour nous** s'il n'est ni banni, ni pris par
l'adversaire, ni brûlé pour nous par le fearless.

**Picks compatibles** (décisions du 11/12, « picks situationnels vs passe-partout » et « Liens des picks
situationnels »).

**Paire de champions.** Deux champions de la compo, sur deux lanes différentes, sont **incompatibles** dans un seul
cas : **aucun des deux n'est passe-partout**, la lane de l'un fait partie des lanes liées de l'autre, et la paire
n'est pas cochée. Toutes les autres paires sont compatibles. Le lien compte dans les deux sens. Un passe-partout est
donc compatible avec tous les champions de la compo.

**Quels picks comptent.** Seuls **nos picks validés qui font partie de la compo** comptent. Nos autres picks et les
picks adverses ne déclenchent rien (le second point est un plan futur, hors chantier).

**Champion d'une lane encore libre.** Il doit être disponible pour nous, puis :
- **Incompatible** s'il forme une paire incompatible avec l'un de nos picks. Cette règle l'emporte sur toutes les
  autres.
- **Passe-partout** : toujours **compatible**, sans mention.
- **Situationnel** : sinon, il lui faut un partenaire.
  - **Confirmé** si l'un de nos picks est coché avec lui. Il porte la mention « avec <X> ».
  - **Compatible**, sans mention, si l'un de nos picks est un passe-partout placé sur une de ses lanes liées.
  - **En attente** si un partenaire peut encore être pické par nous. Le partenaire est un champion coché avec lui ou
    un passe-partout d'une de ses lanes liées. Il doit être disponible et compatible avec nos picks, et sa lane dans
    la compo ne doit encore avoir aucun champion pické par nous. Le pick en attente porte la mention « si <X> », qui
    ne nomme que les champions cochés.
  - **Incompatible** sinon.

**Exemple** (liens de 6.4) :
- **Jinx pickée** : en SUPPORT, Alistar et Braum portent « avec Jinx ». Nautilus disparaît, car il n'est pas coché
  avec Jinx.
- **Nautilus pické en premier** : en ADC, Kai'Sa porte « avec Nautilus ». Jinx disparaît, car le lien vaut dans les
  deux sens et elle n'est pas cochée. Ezreal reste, car il est passe-partout.
- **Ezreal pické en ADC** : Alistar, Braum et Nautilus restent compatibles, sans mention. Un passe-partout ne rend
  jamais une compo impossible.

Une compo active est :
- **viable** si tous ses irremplaçables sont encore disponibles pour nous ou déjà pris par nous ;
- **possible** si **tous ses irremplaçables sont pickés par nous**, et que chaque autre lane a encore un champion
  **compatible** (titulaire ou alternative) ou un champion déjà pické par nous ;
- **impossible** dans tous les autres cas. Elle n'est alors plus affichée du tout pour cette game.

**Bans à prioriser (phases de ban), en bulle orange « Bans prioritaires » :**
- **1re phase** : les bans à prioriser des compos **viables**, ni bannis ni pris, dans l'ordre de la compo (petit
  chiffre).
- **2e phase** : seulement ceux des compos **possibles** ; s'il n'y en a aucune, ceux des compos encore viables.
- Un ban déjà banni ou pris sort de la bulle. La bulle disparaît quand elle est vide.

**Suggestion de compo, en bulle orange « Composition <nom> possible », dès qu'une compo devient possible :**
- Elle montre les 5 lanes. Pour chaque lane, elle affiche soit le champion déjà pické, soit **seulement les picks
  compatibles** (titulaire et alternatives), dans cet ordre :
  1. ceux marqués « avec <X> » ;
  2. les passe-partout ;
  3. les situationnels en attente (« si <X> »).

  La bulle ne propose donc que les picks compatibles avec ceux déjà faits. Les champions indisponibles ou
  incompatibles sont retirés, pas grisés.
- Les champions **compatibles** encore à prendre reçoivent un liseré orange dans la grille (règle 5 de 6.3).
- Les **menaces possibles** de la compo, ni bannies ni prises, rejoignent la bulle « Menaces libres » pendant la
  2e phase de ban.
- La bulle se met à jour à chaque action. Elle disparaît quand la compo devient impossible, ou quand nos 5 picks sont
  faits.

**Cas limites :**
1. **Plusieurs compos possibles en même temps.** **Une seule bulle de compo**, pour ne prendre qu'une des 2 places de
   6.3. Elle montre **2 compos au plus** (décision C3), l'une sous l'autre, classées par :
   1. le plus de champions de la compo déjà pickés ;
   2. puis le moins de lanes qui ne reposent plus que sur une alternative ;
   3. puis l'ordre choisi par le coach.

   Une ligne « + N autres compos possibles » déplie les suivantes **dans la bulle**, qui défile au lieu de grandir
   au-dessus de la grille.
2. **Un irremplaçable banni, pris par l'adversaire, ou brûlé pour nous en fearless.** La compo devient impossible pour
   cette game ; elle sort de la bulle de compo et de la bulle « Bans prioritaires ».
   - En fearless complet, un irremplaçable joué en G1 rend la compo impossible pour le reste de la série. C'est voulu.
   - En fearless souple, seuls nos propres picks des games précédentes comptent.
3. **Un champion non irremplaçable devient indisponible.** Une alternative disponible **et compatible** prend sa
   place. S'il n'en reste aucune, la compo est impossible.
4. **Un champion de la compo pické sur une autre lane que prévu.** Il compte quand même, **y compris pour ses
   liens** : la lane ne sert qu'à l'affichage, au rangement et à la règle « en attente ». La correction se fait
   dans la phase de lanes.
5. **Un champion à la fois réponse, synergie et membre d'une compo.** Il peut figurer dans deux bulles, mais il n'a
   qu'un seul liseré dans la grille, celui de la bulle la plus prioritaire (règle 4 de 6.3).
6. **Aucune compo active**, ou des compos d'un autre adversaire : aucune bulle de compo. Seules les compos **cochées
   « active »**, générales ou liées à l'adversaire de l'événement, sont prises en compte (décision C2).
7. **Nos picks rendent incompatibles tous les champions d'une lane encore libre.** Exemple : Kai'Sa pickée alors que
   la lane SUPPORT de la compo n'a que Braum. La compo devient impossible pour cette game.
8. **Deux de nos picks donnent des avis opposés.** L'un est coché avec un champion, l'autre est sur une de ses lanes
   liées sans être coché. Le champion est incompatible : une seule paire incompatible suffit.

**Non-fuite (inchangée).** Les compositions sont lues sous le compte du responsable. Le calcul (viable, possible,
classement, choix des bulles) se fait dans son navigateur. Aucun message du protocole ne change. « Masquer l'aide »
retire aussi les bulles de compo.

**Réglages décidés le 11/12** (« Compositions, réglages + forme de l'aide en salle ») :
- C1 : 1 à 3 irremplaçables par compo ;
- C2 : seulement les compos « actives », générales ou liées à l'adversaire ;
- C3 : 2 compos possibles au plus, les autres dépliables ;
- orange pour les compositions.

---

### 6.6 Draft Sim › Stats de draft (lot 9)

Décision du 11/12, « Stats de draft tirées du journal ». Les stats sont calculées à partir de `draft_log`, **avec ou sans
Drafter**. Le journal contient déjà :
- les drafts venues des parties, rangées par `syncDraftsFromGames` (flex, scrim, tournoi) ;
- les drafts saisies à la main ;
- plus tard, les séries du Drafter (lot 6).

Une même game n'y figure qu'une fois (index unique `group_id, match_id`).

**Où (proposition).** Un **cinquième sous-onglet de Draft Sim**, « Stats » (`?draftView=stats`), à côté de Journal,
Réponses et Compositions.
- La source est le journal de Draft Sim.
- Les lecteurs sont les mêmes (tous les membres lisent, comme `draft_log`).
- Le lien vers les menaces des Réponses se fait en un clic.

Stats collectives garde ses stats de jeu. Elle reçoit seulement un lien « Stats de draft → » dans sa barre de filtres.

**Filtres.** Ce sont **les filtres partagés de Stats collectives**, avec le même composant et les mêmes valeurs, pour
que les deux pages se lisent pareil :
- **période** : 7 j, 30 j, split, saison, sur `played_at` ;
- **source** : toutes, flex, scrim, tournoi. `manual` compte dans « toutes » ;
- **min du roster** : 3 par défaut. Il faut savoir combien de joueurs du roster ont joué la game, d'où une colonne
  additive `draft_log.roster_count` (smallint, nullable) :
  - la synchro `syncDraftsFromGames` la remplit, parce qu'elle lit déjà la partie et le roster pour trouver notre
    côté ;
  - `record_draft_series` la remplit quand le `match_id` est connu ;
  - les anciennes lignes sont complétées à la synchro suivante d'un staff, qui ne relit que les lignes nulles ;
  - une ligne sans `roster_count` (saisie à la main, game sans `match_id`, fichier importé) est **gardée** et marquée
    « roster inconnu » dans le détail (**décidé** le 11/12, « Stats de draft et .ascdraft »).

Les autres filtres partagés (joueurs décochés, rôle par joueur) portent sur un joueur, pas sur une draft : ils ne
s'appliquent pas ici. Un filtre propre à l'onglet s'ajoute : **adversaire** (`opponent_key`). Par défaut, il est sur
« tous ».

**Stats.** Toutes sont vues de notre côté. `side` est notre côté.
1. **Champions les plus bannis contre nous.** Comptés dans `their_bans`, en % des games où les bans adverses sont
   connus.
2. **% de ban de nos champions.** Pour chaque champion que nous avons pické au moins 3 fois sur la période : la part
   des games où l'adversaire l'a banni.
3. **Bans par side.** Nos bans et les bans adverses, séparés selon que nous sommes bleus ou rouges. Quand l'ordre est
   connu (tournoi, Drafter), ils sont aussi séparés en 1re phase (bans 1 à 3) et 2e phase (bans 4 et 5).
4. **Picks adverses qui nous font le plus mal.** Pour chaque champion de `their_picks` :
   - notre winrate quand il est en face, le nombre de games, et l'écart avec notre winrate global sous les mêmes
     filtres ;
   - tri par winrate croissant, puis par nombre de games.
5. **Champions les plus pickés contre nous.** Nombre et % des games, avec notre winrate en face quand le seuil est
   atteint.
6. **Et aussi :**
   - notre winrate par side ;
   - nos picks les plus joués avec leur winrate ;
   - nos bans les plus fréquents ;
   - les picks adverses par lane, quand `role` est connu.

**Ce qui ne compte pas :**
- **Bans en flex** (**décidé** le 11/12, « Stats de draft et .ascdraft »). En flex, les bans adverses ne visent pas notre équipe. Les stats 1 à 3 lisent donc seulement
  scrim, tournoi, manuel et Drafter, même avec la source « toutes ». Une mention le dit sous la stat. Les picks et
  winrates, eux, suivent le filtre de source.
- **Résultat inconnu.** Une game sans résultat (`win` null) compte dans les fréquences, pas dans les winrates.
- **Fearless.** Une game en fearless compte comme les autres. Une mention « dont N games en fearless » apparaît quand
  il y en a.

**Seuil d'échantillon.**
- **Moins de 5 games** : aucun winrate. On affiche le nombre (« 2 games ») et un tiret.
- **De 5 à 9 games** : winrate affiché en grisé, marqué « indicatif ».
- **10 games ou plus** : affichage normal.
- **Tri de la stat 4** : seuls les champions d'au moins 5 games y entrent. Les autres sont dans un repli « peu de
  games ».
- **Partout** : chaque pourcentage montre son effectif (« 3 / 7 »).

**Lien avec l'aide en salle.** Une menace connue peut venir de ces stats, mais elle passe toujours par la liste de
menaces d'une Préparation (6.8), pour que l'aide en salle reste ce que le staff a validé (6.3).
- **« Ajouter aux menaces ».** Le « + » de la ligne « Menaces de <adversaire> » de la Préparation propose, quand le
  staff édite, les picks adverses de la stat 4 qui ont au moins 5 games contre cet adversaire.
- **Bibliothèque.** Dans Réponses, la même stat alimente « Souvent joués par tes adversaires ».
- **Pas encore de réponse.** Une menace ajoutée qui n'a pas de réponse dans la bibliothèque le signale, avec un lien
  vers sa fiche dans Réponses.
- **Priorité préremplie.** Elle vaut 3 sous 40 % de winrate, et 2 entre 40 et 50 %.
- **Note préremplie.** Par exemple : « Stats : 3 V / 8 games ».
- **Côté salle.** Rien ne change : la salle ne lit pas les stats. Le serveur de draft ne reçoit toujours rien.

**Calcul et coût.**
- **Calcul local** dans une fonction pure `draftStatsCore.ts`, testée à part, à la manière de `collectiveStatsCore`.
- **Une seule requête** au chargement de l'onglet : `draft_log` du groupe sur la **saison**. Elle lit seulement
  `played_at`, `source`, `side`, `win`, `opponent_key`, `roster_count`, picks et bans, et passe par l'index
  `group_id, played_at` existant.
  - Les autres périodes et tous les filtres se calculent **sans nouvelle requête**.
  - Le résultat est gardé 5 min, comme Stats collectives.
  - Le `postgres_changes` déjà branché sur `draft_log` le rafraîchit.
- **Ordre de grandeur.** Une équipe très active range environ 600 games par saison, à environ 1 Ko par ligne : moins
  d'1 Mo et une ou deux pages de 1 000 lignes. **Coût : 0 €**, dans l'inclus de Supabase Pro.
- **Pas de vue SQL.** Les filtres (période, min du roster, adversaire) changent la base de chaque pourcentage. Une vue
  devrait devenir une RPC à paramètres, en `security invoker` pour garder la RLS, et elle coûterait une requête par
  changement de filtre. À revoir seulement au-delà d'environ 5 000 lignes par groupe et par saison.

### 6.7 Draft Sim › Journal navigable et exports (lot 10)

Décision du 11/12, « Journal de draft navigable + export ».

**Ce que `draft_log` stocke déjà (vérifié).**
- **Côté et résultat.** `side` (le nôtre) et `win`.
- **Picks.** `our_picks` et `their_picks` : 5 champions avec leur rôle, **triés par rôle**, pas dans l'ordre de pick.
- **Bans.**
  - `our_bans` et `their_bans` : 5 noms au plus, **dans l'ordre** quand ils viennent d'une partie (tri par
    `pickTurn` de Riot dans `draftFromMatch`).
  - Un ban vide n'est **pas gardé** : la liste se resserre et la place réelle du ban suivant est perdue.
- **Ordre des picks.** `pick_order` : les 10 picks dans l'ordre B1 R1 R2 B2 B3 R3 R4 B4 B5 R5. Il est **saisi à la
  main** (`PickOrderEditor`). La synchro ne le remplit jamais, parce que Riot ne donne pas l'ordre des picks.
- **Série.** `series_id` et `game_number` (lot 2).
- **Le reste.** Ni l'historique des annulations, ni les actions automatiques, ni les pénalités ne sont structurés :
  le lot 6 les met en notes.

**Conséquence : une colonne additive `draft_log.actions` (jsonb, nullable).**
- **Contenu.** La séquence exacte de la game :
  - `[{step, kind: 'ban'|'pick', team: 'us'|'them', side: 'blue'|'red', champion | null, auto, lane?}]`, 20 entrées ;
  - puis `events: [{after_step, type: 'undo'|'penalty', team, champion?}]`.
- **Qui l'écrit.** `record_draft_series` (lot 6), depuis l'état du DO, pour toutes les games du Drafter.
- **Où elle est créée.** Dans la migration du lot 6, ou dans celle du lot 10 si le lot 6 est déjà livré.
- **Validation.** Une fonction privée, comme pour les autres jsonb : 20 étapes, l'ordre de `DRAFT_SEQUENCE`, des clés
  Data Dragon, 30 événements au plus.
- **À quoi elle sert.** Elle donne l'**ordre exact des picks et des bans** à la visionneuse et aux exports. Elle rend
  aussi exacts les bans par phase du lot 9 pour les games du Drafter. Elle ne sert à aucun rejeu.

**Qualité de l'ordre**, affichée sur chaque game :
- **Ordre exact** : `actions` est présent (Drafter).
- **Ordre reconstitué** : `pick_order` saisi et bans complets. L'ordre se recalcule avec l'ordre pro
  (`DRAFT_SEQUENCE`) et `side` :
  - bans 1 à 3 des deux camps en 1re phase, bans 4 et 5 en 2e phase ;
  - picks placés selon `pick_order`.
- **Ordre des picks inconnu** : sans `pick_order`, les bans sont dans l'ordre. Les picks sont rangés par rôle, avec
  la mention « ordre des picks inconnu ».
- **Bans incomplets** : moins de 5 bans d'un côté. Ils sont posés dans l'ordre connu, avec la mention « place réelle
  incertaine ».

**Visionneuse, simple** (décision du 11/12, « Visionneuse du Journal : simple »). Dans Draft Sim › Journal, un clic
sur une ligne l'ouvre (`?draftView=journal&draft=<id>`, ou `&series=<id>`). Elle montre le **résultat de la draft tel
qu'il apparaît à la fin des picks, avant l'organisation des lanes**.
- **Série.**
  - Avec `series_id` (ou `import_ref`) : des onglets G1, G2… montrent le côté et le résultat, et l'on passe d'une
    game à l'autre.
  - Sans `series_id` : les games contre le même `opponent_key` le même jour sont regroupées en une « journée »,
    marquée comme telle (précision de cette spec).
  - Une game seule s'ouvre seule.
- **Une game.** La même mise en page que la salle épurée (5.9), en lecture seule et **figée** :
  - **bans** de chaque camp dans leur ordre, 1re phase puis 2e phase ;
  - **picks** de chaque camp **dans l'ordre des picks**, pas dans l'ordre des lanes ;
  - section « Injouables » à partir de G2 en fearless ;
  - aucune case active, pas de timer, pas d'aide, pas de bouton.
- **Ce qui n'y est pas.**
  - Pas de rejeu pas à pas, pas de panneau d'action courante.
  - Les lanes finales n'y sont pas : elles restent dans les exports.
  - Le mot « actions » n'apparaît nulle part dans l'interface. On parle d'« ordre de draft ».
- **Détails.** Adversaire, date, patch, durée, badge de qualité de l'ordre, et notes (staff et membres, comme
  aujourd'hui). Une mention discrète signale les annulations ou pénalités d'une game du Drafter, sans les rejouer.
- **Droits.** Ceux de `draft_log` : tous les membres lisent, rien n'est écrit.

**Export PDF de la série.**
- **Méthode.** Celle des fiches matchup (`matchupExportCore`) : du HTML entièrement échappé, imprimé par
  `webContents.printToPDF` dans une fenêtre cachée sans script. Sur le web, c'est l'impression du navigateur sur une
  page dédiée.
- **Contenu.**
  - Une page de garde : adversaire, dates, format, mode fearless, score.
  - Puis une page par game :
    - côté et résultat ;
    - les bans et les picks **dans l'ordre de draft**, en tableau : étape, phase, camp, ban ou pick, champion ;
    - les lanes finales, la qualité de l'ordre et les annulations ou pénalités.
- **Champions.** Ils sont écrits en toutes lettres, sans image chargée, comme pour les fiches matchup.
- **Notes.** Elles sont exclues par défaut, avec une case « inclure les notes ».

**Export CSV, une ligne par action.**
- **Colonnes :** `series`, `game`, `match_id`, `played_at`, `patch`, `opponent`, `our_side`, `win`, `step`,
  `phase`, `action` (ban, pick, lane, undo, penalty), `team` (us, them), `side`, `champion`, `lane`, `auto`,
  `order_quality`.
- **Format.** Les mêmes règles que `matchupExportCore` :
  - UTF-8 avec BOM, CRLF ;
  - séparateur `;` en français et `,` en anglais ;
  - cellules protégées contre l'injection de formule.
- **Lanes.** Les lanes finales ajoutent 5 lignes `lane` par camp.

**Fichier Ascend `.ascdraft`** (sur le principe d'un .rofl).
- **Contenu.** Un JSON versionné :
  - `format: "ascend.draft"`, `version: 1`, `exported_at`, `app_version` ;
  - `series` : nom de l'équipe qui exporte (`us_name`), nom de l'adversaire, format, mode fearless ;
  - `games[]` : numéro, `match_id` s'il est connu, date, patch, notre côté, résultat, `actions`, `events`, lanes,
    qualité de l'ordre ;
  - `sha256` des données, pour détecter une corruption.
- **Exclus.** Il ne contient **ni** identifiant de groupe ou d'utilisateur, **ni** jeton, **ni** donnée de préparation
  (Réponses, Compositions, dossiers). Les notes n'y figurent que si la case « inclure les notes » est cochée.
- **Schéma.** Un schéma zod partagé (`draftFileCore.ts`) sert à l'export et à l'import.
- **Ouverture.** Un bouton « Ouvrir un fichier .ascdraft » dans Journal (app et web) ouvre la visionneuse avec le
  bandeau « Fichier importé ».
  - Par défaut, c'est une **consultation** : rien n'est écrit en base.
  - Un bouton **« Enregistrer dans le journal »** permet de l'ajouter (**décidé** le 11/12, « Stats de draft et .ascdraft »). Voir le chemin
    d'écriture plus bas.
  - L'association du type de fichier au double-clic dans Windows attendra la signature de l'installateur (reportée).

**Import : règles de sécurité (revue Cyber obligatoire).**
1. **Lecture du fichier.**
   - Dans l'app, le fichier est lu par le main process, par un `validatedHandle` zod, avec un chemin venu **seulement**
     de la boîte de dialogue ou du glisser-déposer.
   - Sur le web, il passe par `<input type=file>` et `FileReader`.
2. **Taille.** 256 Ko au plus, vérifiés **avant** l'analyse.
3. **Analyse.** `JSON.parse` seulement, jamais d'eval.
   - Le schéma est **strict** : clé inconnue refusée, clés `__proto__`, `constructor` et `prototype` refusées.
   - Les chaînes et les nombres sont bornés, avec 7 games au plus, 20 actions et 30 événements par game.
4. **Version et intégrité.** Une `version` majeure plus récente que l'app est refusée, avec le message « mets Ascend à
   jour ». Un `sha256` qui ne correspond pas est refusé, avec le message « fichier abîmé ».
5. **Champions.** Ils doivent exister dans la liste Data Dragon de l'app, sinon le fichier est refusé. Les images
   viennent de la table de l'app, **jamais d'une URL du fichier**, et le schéma n'a aucun champ d'URL.
6. **Affichage.** Tout est rendu en texte (React, pas de `dangerouslySetInnerHTML`). Les notes sont tronquées à
   4 000 caractères.
7. **Refus.** Un fichier refusé affiche une raison courte et ne laisse aucune trace.

**« Enregistrer dans le journal » : le chemin d'écriture.**
- **Qui.** Les mêmes droits que pour écrire dans `draft_log` : le **staff du groupe** qui reçoit la draft
  (`is_group_staff`).
  - Le bouton n'apparaît que pour un staff.
  - La RLS existante refuse tous les autres, quoi que fasse le client.
- **Quel groupe.**
  - C'est le groupe actif dans Draft Sim (`GroupSwitcher`).
  - Un staff de plusieurs groupes choisit dans la liste des groupes **dont il est staff**.
  - Le fichier ne contient aucun identifiant de groupe : la cible vient **toujours** du choix de l'utilisateur.
  - Une confirmation nomme le groupe et le nombre de games.
- **Quel camp.** Dans le fichier, « nous » désigne l'équipe qui a exporté. La confirmation demande donc : « Dans ce
  fichier, notre équipe est : <us_name> / <adversaire> ».
  - Par défaut, c'est `us_name`.
  - Le second choix inverse tout : camps, côtés, résultat, et nom de l'adversaire, qui devient `us_name`.
- **Lignes écrites.** Une ligne de `draft_log` par game, par un insert groupé (tout ou rien) sous la RLS de
  l'utilisateur :
  - `source` vaut `manual` ; `played_at`, `patch`, `side`, `win`, `match_id` (s'il est connu) ;
  - `opponent_name`, et `opponent_key` calculé par la normalisation existante ;
  - picks avec lanes, bans non vides, `pick_order` et `actions` tirés de la séquence ;
  - `game_number` ; `series_id` vide ; `roster_count` vide (« roster inconnu ») ;
  - `created_by` vaut l'utilisateur, comme l'impose la policy ;
  - les notes seulement si la case « importer les notes » est cochée (décochée par défaut).
- **Marque « importé ».** Une colonne additive `draft_log.import_ref` (texte, nullable) : le sha256 des données du
  fichier, recalculé par l'app et égal à celui du fichier.
  - Non vide, elle affiche le badge **« Importé »** dans Journal et dans la visionneuse, avec la date et l'auteur
    (`created_at`, `created_by`).
  - Les games d'un même fichier se regroupent par `import_ref`, comme une série.
- **Doublons.** Avant l'écriture, une lecture vérifie les deux clés. Les index uniques garantissent ensuite le
  résultat en cas de course :
  - par **`match_id`** : l'index existant `(group_id, match_id)`. La game est sautée, avec « déjà dans le
    journal » ;
  - par **empreinte** : un nouvel index unique `(group_id, import_ref, game_number)` où `import_ref` n'est pas nul.
    Réimporter le même fichier ne crée rien ;
  - une game sans `match_id` qui a la même date et la même séquence `actions` qu'une ligne du groupe est signalée
    « semble déjà dans le journal ». Elle est décochée par défaut, et le staff peut l'enregistrer quand même ;
  - le compte rendu dit combien de games ont été enregistrées, sautées et signalées.
- **Effet ailleurs.** Les lignes importées arrivent aux membres par le `postgres_changes` existant. Les stats du
  lot 9 les comptent comme `manual`, avec un roster inconnu. Une ligne importée se corrige ou se supprime avec les
  droits actuels du staff.

**Contrôles Cyber de l'écriture**, en plus des 7 règles de l'import :
8. **Revalidation.** Juste avant l'insert, l'app repasse le même schéma zod sur les données en mémoire. La base
   revérifie ensuite avec ses validateurs (`is_pick_list`, `is_champion_list`, validateur de `actions`, formats de
   `match_id` et de `patch`).
9. **Droits.** L'écriture passe **seulement** par la RLS de l'utilisateur : pas de clé de service, pas de fonction
   `SECURITY DEFINER`. Le groupe vient du choix de l'utilisateur parmi ses groupes de staff, jamais du fichier.
10. **Textes.** `us_name`, `opponent_name` et les notes sont bornés aux limites des colonnes (80 et 4 000 caractères),
    et les caractères de contrôle sont retirés.
11. **Date.** `played_at` doit être entre 2009 et le lendemain d'aujourd'hui, sinon la game est refusée.
12. **Plafond.** 50 lignes importées au plus par jour et par groupe. Un trigger le vérifie, sur le modèle des plafonds
    de groupe existants (`group_caps`). Au-delà, le refus est net, avec un message.
13. **Traçabilité.** `created_by` et `import_ref` restent sur la ligne, ce qui permet de retrouver qui a importé quoi.

**Signature** (**décidé** le 11/12, « Stats de draft et .ascdraft »). Une signature faite dans l'app ne prouve rien, parce que la clé serait dans
l'installateur. La v1 se contente donc de la **validation stricte et de l'empreinte**. Une signature par le serveur
(worker, clé secrète) ne s'ajoutera que si ces fichiers doivent un jour servir de preuve, par exemple dans un litige de
tournoi.

**Coût : 0 €.**
- La visionneuse lit les lignes que Journal charge déjà, avec une colonne de plus dans `DRAFT_SELECT`, soit environ
  2 Ko par game.
- Les exports et l'import se font en local.

### 6.8 Draft Sim › Préparation refaite : données et aide en salle (lots 11 et 8)

Décisions du 11/12 : « Draft Sim › Préparation refaite », « Préparations : droits et scénarios », « Organisation Préparation / Réponses : option A ».

**Maquettes de référence** (`docs/notes/drafter-11-12/`, aux 3 tailles) :
- `13d` : une préparation ;
- `13e` : la bibliothèque Réponses (6.1) ;
- `13i` : les plans et le passage d'un plan à l'autre ;
- `13j` : les suggestions de joueurs.

L'option B (`13f`, `13g`) est abandonnée.

**Ce qu'est une Préparation (option A).** C'est **la rencontre** avec un adversaire. Elle réunit :
- **Les plans.** Des onglets Plan A, Plan B…, chacun en mode **Simulation** (ordre précis, tour par tour, bouton
  « ✓ Valider » comme en salle) ou **Draft libre** (sans ordre).
- **Le côté** (« Mon côté » : bleu ou rouge).
- **Le lien avec la salle.** Une carte adversaire et événement, avec un interrupteur **« Actif en salle »**.
- **La ligne « Menaces de <adversaire> ».** Des icônes, avec un « + ».
- **Les réponses et synergies.** Elles ne sont **pas** saisies ici. Elles sont **reprises de la bibliothèque** et
  montrées sous la ligne des menaces : « Réponses d'Azir · reprises de la bibliothèque », puis « Synergies · après ton
  pick ».
- **Le passage d'un plan à l'autre** (`13i`). Exemple : « À son pick 2, selon ce que Karmine choisit : Azir → Plan A,
  Viego → Plan B, autre → Plan C ».
- **La barre du haut.** « Pools de champions » et « Sauvegarder ».

**L'existant et ses limites.**
- Une préparation vit d'abord en local (Prisma `DraftPrep`, par utilisateur).
- Elle est partagée par une publication qui **réécrit** `team_drafts`, et les identifiants changent.
- `team_drafts` ne garde que 5 picks et 5 bans par côté, sans ordre.
- Le lien avec l'adversaire passe par `vs_scouting_id`, une fiche purgée à 1 mois.

Ni un lien stable vers une salle, ni un ordre d'actions ne sont donc possibles avec ce stockage.

**Contraintes de données :**
1. **Partagée et stable.** Une préparation qui compte en salle vit dans Supabase, avec un identifiant stable. Une
   préparation restée en local ne compte jamais.
2. **Droits** (**décidé**, « Préparations : droits et scénarios ») :
   - lecture par tous les membres ;
   - écriture par le staff ;
   - un joueur peut **proposer** : sa proposition est grisée et marquée « suggestion joueur » jusqu'à ce qu'un staff la
     garde ou la refuse ;
   - une suggestion non gardée **n'entre jamais dans l'aide de la salle**.
3. **Clés de rapprochement.** `opponent_key` (`opponentKeyOf`, comme `draft_log` et `scrims`) et `event_id`.
4. **Réponses globales, menaces locales.** Une préparation ne contient **jamais** de réponse ni de synergie : elles
   restent dans `draft_answers`. Elle contient **la** liste des menaces de l'adversaire.
5. **Même format d'ordre que le journal.** Un plan en Simulation suit les étapes de `draft_log.actions` (6.7) et le
   même validateur.

**Modèle (additif).**

**Table `draft_preps`** : écrite par le staff seul.
- **Colonnes.**
  - Identité : `id`, `group_id`, `name`, `note`, `position`.
  - Rapprochement : `opponent_key` (nullable), `event_id` (nullable, `on delete set null`), `active` (« Actif en
    salle », vrai par défaut).
  - Suivi : `updated_by`, `updated_at`.
- **`threats` en jsonb** : la ligne « Menaces de <adversaire> », `[{champion, role?, priority, note?}]`, 10 au plus.
- **`scenarios` en jsonb** : les plans, 8 au plus (**décidé**, « Préparations : droits et scénarios »). Chaque plan a :
  - `id`, `name` (« Plan A », 60 caractères au plus), `note` (200 au plus) ;
  - `side` : `blue`, `red` ou `any` ;
  - `mode` : `simulation` ou `free` ;
  - en simulation : `actions`, les 20 étapes de `DRAFT_SEQUENCE`, au format `{step, kind, team: 'us'|'them',
    champion | null}` ; une étape peut rester vide ;
  - en draft libre : `our_picks` (5 au plus, lane facultative), `their_picks`, `our_bans` et `their_bans` (5 au plus
    chacun).
- **`switch` en jsonb** (nullable) : le passage d'un plan à l'autre (`13i`).
  - Forme : `{at: {team: 'them', kind: 'pick', index: 1..5}, cases: [{champion, scenario_id}], otherwise:
    scenario_id | null}`. Exemple : « à son pick 2 : Azir → Plan A, Viego → Plan B, autre → Plan C ».
  - Un seul point de bascule par préparation (précision de cette spec, d'après `13i`).
- **Validation** par une fonction privée :
  - clés Data Dragon ;
  - un champion une seule fois par plan et une seule fois dans `threats` ;
  - en simulation, l'ordre de `DRAFT_SEQUENCE` pour le côté choisi (`any` : le bleu sert de référence) ;
  - `switch` ne vise que des plans de la préparation ;
  - tailles bornées.
- **RLS.** Lecture par les membres, écriture par le staff, comme `draft_answers`. Diffusion `postgres_changes`. Pas de
  purge.

**Table `draft_prep_suggestions`** : les propositions des joueurs (`13j`).
- **Pourquoi une table à part.** Une suggestion vise une partie d'une préparation (un pick, un plan, une menace).
  Un joueur ne peut pas modifier la ligne du staff. Ainsi :
  - `draft_preps` reste écrite par le staff seul ;
  - la salle ne lit **jamais** cette table : une suggestion ne peut pas entrer dans l'aide.
- **Colonnes.** `id`, `group_id`, `prep_id` (`on delete cascade`), `kind`, `payload` (jsonb), `created_by` (vaut
  `auth.uid()` par défaut), `created_at`. `kind` vaut :
  - `pick` : un champion pour une case d'un plan (`scenario_id`, étape ou case, champion). Il apparaît **grisé**
    dans la case, avec l'étiquette « Suggestion joueur » et les boutons **Garder** / **Refuser** pour le staff ;
  - `scenario` : un plan complet. Il apparaît comme un onglet grisé, « Plan D · suggestion <joueur> » ;
  - `threat` : une menace pour la ligne « Menaces de <adversaire> », grisée.
- **RLS.**
  - Lecture : membres du groupe.
  - Insert : membre du groupe, avec `created_by = auth.uid()`.
  - Delete : l'auteur ou le staff.
  - Pas d'update : pour changer sa proposition, on la retire et on la refait.
- **Trigger de garde.**
  - `group_id` doit être celui de la préparation visée.
  - `payload` est validé comme la partie de `draft_preps` qu'il vise.
  - Plafond de **10 suggestions ouvertes par joueur et par groupe**, sur le modèle de `group_caps`.
- **Garder.** Une RPC `keep_prep_suggestion(id)` en `security invoker` (la RLS du staff s'applique), en une
  transaction :
  - elle reporte la suggestion dans `draft_preps` ;
  - puis elle supprime la suggestion.
  Un joueur qui l'appelle est refusé par la RLS de `draft_preps`.
- **Refuser.** Le staff supprime la suggestion.
- **Compteur.** Le staff voit « N suggestions » dans Draft Sim.

**Reprise de l'existant** (**décidé**, « Préparations : droits et scénarios »). Les lignes de `team_drafts` sont recopiées **une fois** en
préparations :
- un plan « Draft libre » chacune ;
- l'adversaire repris si `vs_scouting_id` pointe encore vers une fiche (nom → `opponent_key`) ;
- `active` à faux, pour qu'aucune ancienne draft n'arrive en salle sans qu'un staff l'active.

`team_drafts`, `DraftPrep` et `team_session_drafts` restent en place ; leur retrait sera une décision à part.

**Mode Simulation dans Draft Sim** (`13d`, `13i`).
- Il suit `DRAFT_SEQUENCE` tour par tour et passe au tour suivant après « ✓ Valider ».
- La logique d'étapes est la fonction pure du lot 1 (`cloudflare/draft-room/src/sequence.ts`), partagée et non
  dupliquée.
- Aucun serveur n'est appelé.

**Rapprochement avec une salle**, calculé dans le navigateur du responsable à l'ouverture de la salle et à chaque
transmission. Seules les préparations **`active`** sont candidates.
1. **Par l'événement** : `event_id` = `draft_series.event_id`.
2. **Par l'adversaire de l'événement** : `opponent_key` = `scrims.opponent_key`, ou pour un tournoi
   `opponentKeyOf` du nom de l'équipe adverse (`tournament_teams`).
3. **Par le nom de l'équipe B** : `opponent_key` = `opponentKeyOf(team_b_name)`.
4. **Sinon, aucune préparation** : ni menaces de préparation, ni bulle de plan.

**Plusieurs préparations au même niveau** (**décidé**, « Préparations : droits et scénarios ») :
- pas de fusion ;
- la **plus récemment modifiée** par défaut, puis le `position` le plus petit ;
- un sélecteur « Préparation : <nom> ▾ », dans la seule vue du responsable, liste les autres ;
- le choix reste **local**, gardé pour la série dans son navigateur, et n'envoie rien au serveur ;
- après une transmission, le nouveau responsable repart du choix par défaut.

**Plans dans l'aide en bulles (lot 8).** Mêmes règles que 6.3 : seul le validé compte, au plus 2 bulles, jamais sur
la grille active, le timer ni le tour en cours.
- **Plan actif.**
  - **Au départ**, le premier plan dont le `side` est notre côté de la game, ou `any`.
  - **Bascule automatique.** Quand l'action désignée par `switch.at` est validée (par exemple « son pick 2 »), le plan
    actif devient celui de `cases` pour ce champion, sinon celui de `otherwise`. La salle bascule seule (`13i`).
  - **Bascule manuelle.** Le responsable peut changer de plan à la main dans sa vue. Ce choix reste jusqu'à la
    bascule automatique suivante, ou jusqu'à la game suivante. Il reste local et n'envoie rien.
- **Une seule bulle « Plan <nom> »**, d'une couleur fixée par Graphic, distincte de l'orange des compos. Elle montre
  ce que le plan actif prévoit pour nous :
  - **en simulation** : l'action prévue à l'étape en cours, si elle est disponible, puis la suivante. Si l'action
    prévue ne l'est plus, la prochaine action prévue encore disponible ;
  - **en draft libre** : nos picks ou bans prévus encore disponibles, selon la phase.
- **Plan écarté.** Il n'y a plus de bulle de plan pour la game s'il ne reste aucun de nos picks prévus disponible pour
  nous.
- **Menaces.** La ligne « Menaces de <adversaire> » de la préparation retenue alimente « Menaces libres » (6.3). Les
  picks attendus en face du plan actif s'y ajoutent pendant les phases de ban.
- **Réponses et synergies.** Elles viennent toujours de la bibliothèque (6.3).
- **Priorité** (règle 4 de 6.3) :
  - en phase de pick : compo possible, plan, réponses, synergies ;
  - en phase de ban : bans prioritaires, plan, menaces libres.
- **Clic et masquage.** Un clic dans la bulle met le champion en survol. « Masquer l'aide » retire aussi cette bulle.

**Non-fuite (règle inchangée, 4.1 et 4.2).**
- Les préparations sont lues **sous le compte du responsable**, groupe A seulement, `active` seulement.
- La table des suggestions n'est jamais lue par la salle.
- Le rapprochement, le plan actif, la bascule et le choix des bulles se calculent dans son navigateur.
- **Aucun message du protocole ne change**. Le serveur de draft ne reçoit ni les préparations, ni le plan actif, ni le
  choix du sélecteur.
- Le capitaine B et les spectateurs n'ont aucune session Supabase de ce groupe.
- Après une transmission, le nouveau responsable recharge tout **depuis son propre compte**.

## 7. Plus tard : deux équipes Ascend

Ce qui est prévu dès maintenant :

1. **Deux camps dans la série.**
   - La ligne de série porte `team_a_group_id` et `team_b_group_id` (null tant que B n'est pas une équipe Ascend),
     plus un responsable par camp : `holder_a_user_id`, et `holder_b_user_id` plus tard.
   - Le DO raisonne en A et B ; le rôle `holderB` est réservé dans le protocole.
2. **Une vue Ascend par camp.** La RPC de vérification répond pour un camp donné : « membre confirmé du groupe lié à
   ce camp ? ». Les deux responsables font chacun la même chose, dans leur navigateur.
3. **Chaque groupe ne lit que sa préparation.** Par RLS, et le DO n'en voit aucune. Il n'y a donc aucun chemin d'un
   groupe à l'autre. La transmission reste limitée au groupe du camp (4.2).
4. **Le journal est rangé pour chaque groupe** par le serveur, du point de vue de ce groupe (`our` et `their` inversés
   pour B), avec les lanes placées par chaque camp.
5. **Le rattachement de B** se fera en ouvrant le lien adverse connecté avec un compte confirmé d'un groupe :
   « Lier cette équipe à mon groupe ». La RPC est prévue, l'écran n'est pas construit en v1.
6. **Événements séparés.** La série garde `team_a_calendar_event_id`, et plus tard `team_b_calendar_event_id`. Le
   signal de fin de game peut venir de l'une ou l'autre session ; le `match_id` évite le doublon.

---

## 8. Lots

**Règles communes :**
- les migrations sont **additives** ;
- **aucun déploiement ni migration en production** sans le feu vert de l'utilisateur, demandé à la fin du lot 4 (premier
  déploiement) et du lot 8 (mise en ligne complète). Les lots 9, 10 et 11 sont des fonctions de Draft Sim : chacun
  demande aussi son feu vert pour sa migration ;
- commits seulement si le Chief le demande.
- **libellés de picks par side** (décision du 11/12) : partout dans le Drafter (salle, journal, préparation, plans,
  bulles, exports PDF et CSV), un pick se note **B1…B5** pour le side bleu et **R1…R5** pour le side rouge, selon le side
  de cette game et l'ordre de pick, jamais « Pick 1…5 » ni « P1…P5 ». Exemple : le 1er pick rouge est R1, même s'il
  est le 2e pick de la draft. Les bans gardent leur notation actuelle. Tous les lots qui affichent des picks la suivent,
  dont les lots 8, 10 et 11 ;

| Lot | Contenu | Migration | Revue Cyber | Critère de fin |
|---|---|---|---|---|
| **1. Serveur de draft** | Voir 8.1, confiable tel quel. | non | **oui** | Voir 8.1. |
| **2. Séries dans Supabase** | Table `draft_series` : groupes A et B, événements, session, options, responsable actuel, statut, `match_id` et résultat par game. Colonnes nullables `series_id` et `game_number` dans `draft_log`. RPC `create_draft_series` (membre confirmé du groupe de l'événement, plafond de 20 séries par jour et par groupe). RPC `draft_member_check(série, camp)` (membre confirmé du groupe de ce camp ?). RPC appelée par le worker pour enregistrer le responsable actuel. | **oui** | **oui** (RLS, RPC `SECURITY DEFINER`, définition de « confirmé ») | Tests RLS : un non-membre et un compte non confirmé ne créent rien et ne passent pas `draft_member_check`. Migration rejouée sur la baseline locale. |
| **3. Salle** | Route publique `/draft/<série>` de la web app : grille, colonnes A et B, survol public, animation à un battement, salle épurée (5.9 : case active au cadre cyan à lumière tournante, barre de timer dans la case, bouton unique « Valider », « Annuler » sur la case), annulation, bandeau de pénalité, choix du côté et « qui a gagné ? », phase de lanes (glisser-déposer et échange, clavier), section « Injouables » par lane sur une seule ligne avec bouton Réduire (5.6), section « Rebannir » réduite pendant les picks et rouverte seule aux bans, bascule automatique et reconnexion, FR et EN avec bouton. wss dans `connect-src`. Lien court `asc3nd.app/d/`. | non | **oui**, légère (CSP, jeton dans le fragment) | Deux navigateurs et un spectateur jouent en local un Bo3 fearless avec une annulation punie et une phase de lanes. Captures aux 3 tailles sans espace mort ni chevauchement ; en Bo5, la section « Injouables » tient sur une ligne. Aucune barre d'action en bas, aucun bandeau central, aucune barre de phases. |
| **4. Lancement et responsable** | Bouton « Lancer la draft » (Planning, app et web) pour tout membre confirmé. Liens, révocation. Vue responsable : pause, game suivante, clôture, transmission et reprise de main. L'`Authorizer` réel du worker remplace la version de test du lot 1 (JWT par `jose` et RPC du lot 2). | non | **oui** (JWT, transmission) | Depuis un scrim de test : lancement par un compte joueur, transmission à un coéquipier, refus vers un compte non confirmé. Puis **feu vert de l'utilisateur pour le premier déploiement** (worker et migration du lot 2). |
| **5. Enchaînement automatique** | Trigger sur `team_session_games` : appel `pg_net` vers `/v1/series/<id>/game-ended` avec secret, le `match_id` et le résultat lu dans le match. | **oui** (trigger additif) | **oui** (secret serveur à serveur, `pg_net` en production) | Une partie personnalisée de test fait basculer la salle sans clic en moins de 2 min. Un rapport en double n'a pas d'effet. Le perdant est proposé au choix du côté. |
| **6. Journal** | Partie serveur non livrée au lot 1 : phases `review` et `recorded`, messages `lanesFix` et `recordSeries` (8.1). Écran « Vérifier les lanes » de fin de série (5.8). Au clic « Ranger dans le journal » du responsable, ou automatiquement 24 h après la dernière game, le worker appelle une RPC `record_draft_series` avec un secret. Elle écrit ou complète `draft_log` du groupe A par `match_id` : lanes **définitives** comme rôles, ordre de pick, bans, séquence exacte des 20 actions et des événements dans la colonne additive `actions` (6.7), annulations, pénalités, « lanes non validées » et « corrigé par A » en notes. **Une seule écriture par série** : la RPC refuse une seconde écriture, et le DO refuse toute correction ensuite. L'écriture est côté serveur parce que le responsable peut être un joueur, sans droit d'écriture sur `draft_log`. Correction après rangement : par le staff dans Draft Sim › Journal (droits existants, rien à construire). | **oui** (RPC, colonne `actions`) | **oui** (chemin d'écriture par secret) | Un Bo3 de test, avec une game aux lanes non validées puis corrigées, apparaît dans Journal avec les lanes corrigées, sans doublon avec la ligne de `syncDraftsFromGames`. Une seconde demande de rangement est refusée. Le rangement automatique à +24 h fonctionne. « Ouvrir dans Préparation » fonctionne. |
| **7. Draft Sim › Réponses et Compositions** | Tables `draft_answers` (bibliothèque par champion menaçant) et `draft_compositions`, dans la même migration, avec validateurs et Realtime. Sous-onglet « Réponses » en bibliothèque pure selon la maquette `13e` (menaces connues, réponses, synergies, repères et propositions calculés), sous-onglet « Compositions » (`10`), app et web, avec le type passe-partout ou situationnel de chaque pick, ses lanes liées et les cases « va avec », chaque lien affiché des deux côtés. | **oui** | **oui** (RLS : lecture membres, écriture staff, pour les deux tables) | Deux coachs éditent le même champion de la bibliothèque ou la même compo, et se voient ; deux champions différents édités en même temps ne s'écrasent pas. Un joueur lit mais n'écrit pas. Le serveur refuse les tailles hors bornes, une réponse identique à sa menace, une compo sans irremplaçable, un doublon de champion, un irremplaçable avec alternatives ou situationnel, un pick situationnel sans lien, un lien enregistré sur un passe-partout ou qui en vise un, une paire enregistrée deux fois, et un lien vers un champion hors compo ou de la même lane. |
| **8. Aide en salle** | Aide ciblée et situationnelle (6.3, 6.5 et 6.8) sous forme de **bulles d'aide** : menaces de la préparation retenue et réponses de la bibliothèque, bulle « Plan » avec bascule automatique et manuelle, sélecteur local de préparation ; 2 au plus en même temps, un sujet par bulle (menaces libres, réponses à une menace pickée, synergies d'une réponse pickée, bans prioritaires, compo possible en orange, 2 compos au plus par bulle), ancrées en zone libre, jamais sur la grille active, le timer ni le tour en cours, non bloquantes, priorité et compteur « +N aides », liseré fin des champions des bulles affichées, « Masquer l'aide ». Calcul dans le navigateur du responsable actuel, seul à voir l'aide. | non | **oui** (contrôles de 4.1 et 4.2) | Tests unitaires du filtrage et du choix des bulles : rapprochement d'une préparation `active` (événement, adversaire de l'événement, nom de l'équipe B ; égalité départagée par la date) ; menaces tirées de la préparation retenue, aucune sans préparation ; réponses tirées de la bibliothèque pour une menace de préparation, de compo ou de plan ; plan actif au départ selon le côté, bascule automatique au point `switch`, branche « autre », bascule manuelle locale, plan écarté ; suggestions jamais lues ; champion hors de toute liste sans bulle ; menace bannie masquée ; réponse seulement après le pick de sa menace ; synergie seulement après le pick de sa réponse ; survol sans effet ; fearless ; compo viable, possible et impossible ; irremplaçable banni ou brûlé ; alternative qui remplace ; picks situationnels (confirmé « avec X », en attente « si X », partenaire devenu impossible, lien pris dans les deux sens, champion non coché incompatible, passe-partout toujours compatible, une paire incompatible qui l'emporte, lane devenue incompatible) ; classement des compos ; jamais plus de 2 bulles ; priorité selon la phase. Captures aux 3 tailles pendant une draft complète : aucune bulle sur la grille active, le timer ou le tour en cours, ni sur une autre bulle. Captures réseau du capitaine B et du spectateur pendant une série avec une transmission et une bascule de plan : aucune donnée de préparation, et aucun message nouveau vers le serveur. Les transmissions interdites de 4.2 sont refusées. **Salle sans adversaire ni préparation** (décision du 11/12) : un Bo3 complet lancé depuis un scrim sans adversaire identifié, sans scouting et sans préparation se joue sans bulle, sans encart vide ni erreur, et la salle reste identique ; « Lancer la draft » ne bloque jamais sur un nom d'équipe B vide (repli « Adversaire »). Revue visuelle avec Graphic. Puis feu vert de l'utilisateur pour la mise en ligne. |
| **9. Stats de draft** | Sous-onglet Draft Sim › Stats (6.6), app et web, avec les filtres partagés de Stats collectives et le filtre adversaire. Colonne `draft_log.roster_count`, remplie par la synchro et par `record_draft_series`, et complétée pour les anciennes lignes. `draftStatsCore.ts` (stats 1 à 6, seuils, bans flex exclus). Bouton « Ajouter aux menaces » dans l'éditeur de Réponses. Lien « Stats de draft → » depuis Stats collectives. | **oui** (colonne additive) | légère (aucune RLS nouvelle, lecture sous la RLS existante) | Tests unitaires : seuils 5 et 10, game sans résultat, bans flex exclus, `roster_count` nul gardé, filtres sans nouvelle requête. Sur un groupe de test, les chiffres correspondent à un comptage SQL fait à la main. Une seule requête réseau à l'ouverture. Captures aux 3 tailles sans espace mort. |
| **10. Journal navigable et exports** | Visionneuse simple de Draft Sim › Journal (6.7) : onglets de games, résultat figé de chaque draft (bans dans leur ordre, picks dans l'ordre des picks, avant les lanes), qualité de l'ordre. Exports PDF, CSV et `.ascdraft` (`draftFileCore.ts`, schéma zod partagé). Ouverture d'un `.ascdraft` en consultation, app et web, et bouton « Enregistrer dans le journal » pour le staff (choix du groupe et du camp, doublons, badge « Importé »). | **oui** : colonne `import_ref`, son index unique et le trigger de plafond, plus la colonne `actions` si le lot 6 n'est pas encore livré | **oui** (import d'un fichier externe : règles 1 à 7 ; écriture : règles 8 à 13 de 6.7 ; exports sans donnée de préparation ni identifiant) | Tests unitaires : reconstitution de l'ordre (exact, reconstitué, picks inconnus, bans incomplets) ; aller-retour export puis import identique ; refus d'un fichier trop gros, d'une clé inconnue, de `__proto__`, d'une version future, d'une empreinte fausse, d'un champion inconnu ; CSV protégé contre les formules. Écriture : un membre non staff est refusé par la RLS ; réimporter le même fichier ne crée rien ; une game au `match_id` déjà présent est sautée ; l'inversion des camps est correcte ; le plafond de 50 lignes par jour est appliqué ; le badge « Importé » s'affiche. Un Bo3 du Drafter s'affiche game par game avec les picks dans l'ordre des picks. Le mot « actions » n'apparaît pas dans l'interface. Le PDF s'ouvre sans image externe. Captures aux 3 tailles. |
| **11. Préparation refaite** | Tables `draft_preps` (`threats`, `scenarios`, `switch`, `active`) et `draft_prep_suggestions` (6.8), validateurs, trigger de garde et plafond, RPC `keep_prep_suggestion`, Realtime, reprise unique de `team_drafts` (inactives). Draft Sim › Préparation selon les maquettes `13d`, `13i` et `13j` : onglets de plans, Simulation (`sequence.ts` partagé) et Draft libre, côté, carte adversaire « Actif en salle », ligne « Menaces de <adversaire> » avec réponses et synergies reprises de la bibliothèque, « Passer d'un plan à l'autre », suggestions grisées avec Garder et Refuser. | **oui** | **oui** (RLS : lecture membres, écriture staff sur `draft_preps` ; insert joueur sur `draft_prep_suggestions` seulement ; trigger de garde ; plafond ; RPC en `security invoker`) | Tests unitaires : validateur (étapes hors ordre, doublon, `switch` vers un plan absent, tailles) ; Simulation sur les deux côtés. Tests RLS : un joueur ne peut pas écrire `draft_preps` ; il crée une suggestion dans son groupe mais pas dans un autre ; il ne peut ni garder ni supprimer celle d'un autre ; `keep_prep_suggestion` appelée par un joueur est refusée ; le staff garde (la préparation change et la suggestion disparaît) et refuse ; le plafond de 10 est appliqué ; les anciennes drafts reprises arrivent inactives. Captures aux 3 tailles conformes à `13d`, `13i` et `13j`. |

Ordre : 1 → 2 → 3 → 4 → 5 → 6 pour la salle et le journal. Puis 7 → 11 → 8 pour l'aide : le lot 8 lit la bibliothèque du lot 7 et les préparations du lot 11, et le lot 11 réutilise `sequence.ts` du lot 1. Les lots 7 et 11 peuvent démarrer dès maintenant. Le lot 9 peut démarrer tout de suite ; son « + » de menaces attend la Préparation du lot 11. Le lot 10 peut démarrer tout de suite sur le journal existant (ordre reconstitué) ; l'« ordre exact » arrive avec le lot 6.

**État des lots (11/12, vérifié dans le dépôt).** Rien n'est commité. En production, seules les migrations du lot 2 et du contexte sont appliquées (voir ligne 2) ; le worker n'est pas déployé.

| Lot | État | Ce qui existe / ce qui manque |
|---|---|---|
| 1 | **codé** | `cloudflare/draft-room/` et ses tests `tests/unit/draftRoom*.test.ts`. Les phases `review` et `recorded` et les messages `lanesFix` et `recordSeries` (8.1) **ne sont pas livrés** : ils passent au lot 6. |
| 2 | **codé, en production** | Migrations `20261212110000` (séries), `20261212110100` (purge éteinte) et `20261212110300` (contexte) **appliquées en production le 11/12**, avec le feu vert de l'utilisateur. `20261212110400` (allumage de la purge) **non appliquée** : elle attend un second feu vert. |
| 3 | **codé** | `web/src/draft/` (salle épurée, Injouables repliables). |
| 4 | **codé** | Lancement (`LaunchDraftDialog`, `draftLaunchCore`), Edge Function `draft-holder`. Liste du premier déploiement prête (`DRAFTER_DEPLOIEMENT_LOT4.md`), en attente du feu vert de l'utilisateur. |
| 5 | **codé** | Route `/v1/series/:id/game-ended` du worker. Trigger `pg_net` sur `team_session_games` (insert, puis mise à jour de `match_json` pour le résultat) : migrations `20261212130000` et `130100` (interrupteur), **non appliquées**. La salle prend le résultat d'une game déjà close quand il arrive en retard. Tests : `scripts/test-draft-record.mjs`, `lot6-local.mjs`. |
| 6 | **serveur codé** | Phases `review` et `recorded`, messages `lanesFix` et `recordSeries`, rangement automatique à +24 h, RPC `record_draft_series`, colonne `actions` (migration `20261212130200`, **non appliquée**), Edge Function `draft-record` (**non déployée**). Reste l'écran « Vérifier les lanes » (front). Liste : `DRAFTER_DEPLOIEMENT_LOT6.md`. |
| 7 | **codé, migration validée par Cyber (L7-1 appliqué), non appliquée** | Migration `20261216000000_draft_answers.sql` (+ rollback) : `draft_answers` (une ligne par menace et par groupe) et `draft_compositions`, validateurs `private.draft_answers_problem` et `private.draft_composition_problem` (refus nommés `DRAFT_ANSWERS_*` et `DRAFT_COMP_*`), plafonds de 300 menaces et 40 compos par groupe, `updated_at` et `updated_by` posés par le serveur, RLS lecture membres et écriture staff, colonnes `group_id` et `champion` non modifiables, Realtime ; test PGlite `scripts/test-draft-answers.mjs` (84/84 : tous les refus du critère de fin, joueur qui lit sans écrire, deux coachs sur le même champion, deux champions édités en même temps). Core pur `src/lib/draftLibraryCore.ts` (types ; pour le lot 8 : `answersOf`, `synergiesOf`, `roomCompositions`, `compPicks`, `partnersOf`, `linkedLanesOf`, `pairIncompatible` ; mêmes refus que le serveur ; édition des liens stockés d'un seul côté ; `loadDraftLibrary` et écritures avec contrôle `updated_at`), 15 tests `tests/unit/draftLibraryCore.test.ts`. App : `electron/main/cloud/draftLibrary.ts`, `ipc/draftLibrary.ipc.ts` (zod) ; web : `web/src/draftLibraryWeb.ts`. Realtime : jeu de canaux `group-draftlib:<gid>` dans `realtimeCore.ts`, pour qu'une app livrée avant la migration ne perde que ces deux tables. Écrans `DraftAnswersSection.tsx` (`?draftView=answers`, maquette `13e`) et `DraftCompositionsSection.tsx` (`?draftView=comps`, maquette `10`), app et web, FR et EN. Captures aux 3 tailles : `.harness/_draftlib1612.mjs` (66/66, vue joueur comprise). Repères « N adversaires » et « dans N plans » non affichés : ils viendront des préparations du lot 11 (`threatListCounts` prêt). Reste : feu vert de l'utilisateur pour la migration (Cyber : migration et canal `draftlib` validés). |
| 8 | **codé, données réelles branchées ; revue Cyber et revue visuelle Graphic à faire** | Core pur `web/src/draft/draftHelpCore.ts` (rapprochement, plan actif et bascule, compos viable/possible/impossible, picks situationnels, choix et priorité des bulles, liseré) et ses 74 tests `tests/unit/draftHelpCore.test.ts`. Hook `useHelp.ts` (état local : Masquer, ×, +N aides, choix de préparation et de plan), lecture des lignes `helpData.ts` sous le compte du responsable (`listPreps` du lot 11 et `loadDraftLibrary` du lot 7, jamais la table des suggestions), composant `HelpBubbles.tsx` et `helpBubbles.css` (bulles dans la marge libre de la colonne, repli en pastille, bouton « Aide » avec raccourci H). Captures aux 3 tailles et captures réseau (capitaine B, spectateur) : `.harness/_salleHelp1212.mjs` et `_salleHelpNet1212.mjs`, données de test dans `_helpFixture1212.mjs`. Vérifié en lecture seule sur la base de production (migrations 16, 17 et 18/12 appliquées) : la RLS de `draft_series` (membre confirmé du groupe A ou B) et le droit SELECT de `authenticated` sur `team_a_group_id` et `event_id` laissent le responsable lire ; `anon` n'a aucun droit sur ces colonnes ; `draft_preps`, `draft_answers` et `draft_compositions` sont lisibles par les seuls membres du groupe. Reporté : la capture réseau avec un vrai compte responsable (aucun compte réel utilisé) ; les couleurs hors orange sont des propositions pour Graphic. |
| 9 | **à coder** | — |
| 10 | **à coder** | — |
| 11 | **codé, migration validée par Cyber (correctifs L11-1 à L11-4 appliqués), non appliquée** | Migration `20261217000000_draft_preps.sql` (+ rollback) : `draft_preps` et `draft_prep_suggestions`, validateurs, trigger de garde et plafond de 10, RPC `keep_prep_suggestion` en `security invoker`, Realtime, reprise unique de `team_drafts` en préparations inactives ; test PGlite `scripts/test-draft-preps.mjs` (86/86, dont une préparation rapide sans plan, événement ni scouting). Types et contrat `src/lib/draftPrep.ts`, lectures et écritures `src/lib/draftPrepData.ts` (app : `electron/main/cloud/draftPrep.ts` et `ipc/draftPrep.ipc.ts` avec zod ; web : `web/src/draftPrepWeb.ts`), core pur `src/lib/draftPrepCore.ts` (étapes de `sequence.ts` du lot 1, côté et mode sans perte, contrôles miroirs des validateurs ; pour le lot 8 : `matchPrepForRoom`, `initialPlan`, `planAfterAction`, `plannedForUs`, `planDropped`, `expectedTheirPicks`), 27 tests `tests/unit/draftPrepCore.test.ts` (préparation toujours optionnelle : « aucune préparation » sans erreur). Écran `src/components/analyst/DraftPrepSection.tsx` et `DraftPrepBoard.tsx` (app et web) : onglets de plans, Simulation et Draft libre, côté, carte adversaire « Actif en salle », « Menaces de <adversaire> » avec réponses et synergies lues dans la bibliothèque du lot 7 (`draftLibraryLoad`), « Passer d'un plan à l'autre », suggestions grisées Garder / Refuser, « Ouvrir dans Préparation » du Journal crée une préparation inactive. Captures aux 3 tailles : `.harness/_prepa1712.mjs` (54/54) et vue joueur `_prepaplayer.mjs`. Reste : feu vert de l'utilisateur pour la migration ; l'abonnement Realtime côté app (liste `REALTIME_TABLES`) est à ajouter avec la mise en production de la migration, l'écran se recharge d'ici là sur le sujet `team` et à l'ouverture. |
| 5.10 | **codé, non appliqué** | Lien créé avec l'événement : migration `20261218000000` et rollback, test `scripts/test-draft-autolink.mjs` (100/100), Cyber AL-1 à AL-3 corrigés, worker (`loadRoomLinks`, non déployé), salle d'attente `web/src/draft/Entry.tsx`, lien dans le détail du créneau (`DraftLinkBlock`), captures `.harness/_autolink1812.mjs` (132/132). Cyber OK le 11/12. Mise en ligne dans cet ordre : migration, puis worker (il refuse de créer une salle si la RPC manque), puis release. |

### 8.1 Lot 1 : brief pour une session de code

> **État (11/12).** Le lot 1 est livré sans les phases `review` et `recorded` ni les messages `lanesFix` et
> `recordSeries`. Ils restent décrits ci-dessous et passent au lot 6.

**But.** Le serveur de draft complet, testé, **en local seulement**. Pas de Supabase, pas de déploiement, pas de page.

**Périmètre.** Ne toucher qu'à `cloudflare/draft-room/` (nouveau) et à `tests/unit/draftRoom*.test.ts` (nouveaux).
Ne modifier **aucun** fichier de `src/`, `web/`, `electron/`, `supabase/` ni des autres workers. Pas de commit sans
demande du Chief. Ne lancer aucun `wrangler deploy`.

**Modèle à copier.** `cloudflare/riot-proxy` :
- `package.json` avec `jose`, `wrangler` et `@cloudflare/workers-types` ;
- `wrangler.toml` avec une classe SQLite déclarée dans `[[migrations]] new_sqlite_classes` ;
- des modules purs testés depuis `tests/unit` par vitest, comme `tests/unit/riotProxyRouting.test.ts`.

Wrangler : réutiliser celui de `cloudflare/riot-proxy/node_modules` (ne pas faire `npx wrangler`, qui le
téléchargerait), ou installer les dépendances dans le nouveau dossier.

**Fichiers attendus :**
- `wrangler.toml` : nom `ascend-draft` ; classes `DraftRoom` et `DraftBudget` (SQLite) ; variables non secrètes ;
  secrets attendus `GAME_EVENT_SECRET` et `SUPABASE_JWT_SECRET` ou `SUPABASE_URL` (pour les JWKS), lus mais non
  fournis en lot 1.
- `src/sequence.ts` : les 20 étapes, recopiées de `DRAFT_SEQUENCE` (`src/pages/Team/DraftTab.tsx`, l. 111-132),
  **sans modifier ce fichier**. L'ordre exact, en côté, type et rang :
  - **bans, 1re phase :** B ban1, R ban1, B ban2, R ban2, B ban3, R ban3 ;
  - **picks, 1re phase :** B pick1, R pick1, R pick2, B pick2, B pick3, R pick3 ;
  - **bans, 2e phase :** R ban4, B ban4, R ban5, B ban5 ;
  - **picks, 2e phase :** R pick4, B pick4, B pick5, R pick5.
- `src/machine.ts` : **machine d'état pure**, sans I/O ni horloge interne. Elle prend `(état, événement, maintenant,
  aléa)` et rend `(nouvel état, effets)`. Les effets sont : diffuser l'état, envoyer « validé », programmer l'alarme à
  T, proposer une pénalité au camp X, écrire le responsable.
- `src/protocol.ts` : validation stricte des messages entrants (listes fermées ci-dessous, tailles, clés champion au
  format `^[A-Za-z0-9]{1,32}$` et présentes dans la liste de la série).
- `src/room.ts` : classe `DraftRoom`. WebSocket **en hibernation** (`acceptWebSocket`, rôle attaché à chaque socket),
  état persisté en SQLite à chaque changement, alarme unique sur la prochaine échéance (timer d'étape, grâce, lanes,
  expiration des liens à +24 h, effacement à +7 jours), limites de débit.
- `src/budget.ts` : `DraftBudget`, un compteur de séries par jour UTC, qui refuse au-delà de 300.
- `src/auth.ts` : interface `Authorizer`.
  - Méthodes : `verifyJwt(jwt) → uid | null` et `isConfirmedMember(uid, série, camp) → booléen`.
  - Une implémentation de test configurable. L'implémentation réelle (JWT par `jose` comme le riot-proxy, RPC
    Supabase) vient au lot 4. Le lot 1 laisse un emplacement clairement marqué.
- `src/index.ts` : les routes.
  - `POST /v1/series` : création. En lot 1, protégée par l'`Authorizer` de test. Elle reçoit les options et la liste
    des champions, et renvoie l'id de série et les deux jetons, qui ne sont plus jamais renvoyés ensuite.
  - `GET /v1/series/:id/ws` : WebSocket.
  - `POST /v1/series/:id/game-ended` : en-tête `x-draft-secret`, comparaison à temps constant.
  - Tout le reste répond 404 JSON.

**Options de création :**
- `format` : bo1, bo3, bo5 ou libre (1 à 7) ;
- `fearless` : complet, souple ou aucun ;
- `timerSec` : 20 à 60, ou null ;
- `penaltiesProposed` : booléen ;
- `sideAGame1` : blue ou red ;
- `teamAName`, `teamBName` : 1 à 40 caractères, texte simple ;
- `holderUid` ;
- `champions` : 150 à 250 clés uniques ;
- `ddragonVersion`.

**Messages entrants (liste fermée) :**
- `hello` : jeton **ou** JWT, plus la dernière version connue ;
- `ready`, avec `acceptPenalties` à la game 1 ;
- `hover {champion}` ;
- `lock` ;
- `undo` ;
- `penaltyAnswer {faitId, punir}` ;
- `chooseSide {blue|red}` ;
- `declareWinner {A|B}`, puis `confirmWinner` ;
- `lanes {ordre de 5 champions}` ;
- `lanesDone` ;
- `pause`, `resume`, `nextGame`, `closeSeries`, `revokeLink {adverse|spectateur}` (responsable seul) ;
- `lanesFix {game, camp, ordre de 5 champions}` (phase `review` : son propre camp, ou A et B pour le responsable) ;
- `recordSeries` (responsable seul, phase `review`) : produit l'effet « ranger », qui sera branché sur la RPC au lot 6 ;
- `transferRequest {uid}`, `transferAnswer {accepter}`, `takeOver` (5.4).

Tout autre message est refusé avec un code d'erreur, sans fermer la connexion, sauf en cas d'abus de débit.

**Messages sortants :**
- `state` : l'instantané complet, avec un numéro de version, filtré par rôle (seuls changent `tonRôle`, les actions
  permises et les propositions de pénalité et de transmission qui concernent ce rôle) ;
- `locked {étape}` : déclenche l'animation à un battement ;
- `error {code}`.

L'instantané contient : noms d'équipes, options, game en cours, côtés, étape, survol de chaque camp, échéance, picks
et bans de chaque game, lanes, historique (validations, automatiques, annulations), pénalités, injouables par camp,
anciens bans par camp, score, état des pénalités.

**Phases d'une game :** `side` (à partir de la game 2, éventuellement précédé de « qui a gagné ? ») → `ready` →
`draft` (pause possible) → `grace` (10 s) → `lanes` (30 s, ou sans limite si la série est sans timer) → `playing` →
game suivante ou fin de série. **Après la dernière game :** `review` (correction des lanes, 5.8) → `recorded`
(rangé, figé), au clic du responsable ou à +24 h.

Les règles 5.1 à 5.7 s'appliquent telles qu'écrites. Pour la pause : l'échéance est gelée, et le temps restant est
rendu à la reprise.

**Tests vitest attendus** (`tests/unit/draftRoom*.test.ts`, sur `machine.ts` et `protocol.ts`) :
1. Les 20 étapes dans l'ordre ci-dessus ; une action hors tour, d'un spectateur ou d'un membre A non responsable est
   refusée.
2. Champion inconnu, déjà pris ou banni, ou brûlé : refus.
   - Fearless complet sur un Bo5 : les picks de G1 à G4 sont interdits aux deux camps en G5.
   - Fearless souple : interdits seulement au camp qui les a joués.
   - Les anciens bans restent autorisés.
3. Fin du timer : survol validé ; sinon ban vide ou pick au hasard parmi les disponibles (aléa injecté, donc test
   déterministe).
4. Annulation : seulement la dernière action et seulement par son camp ; timer plein ensuite ; refus au-delà de 3 ;
   possible pendant la fenêtre de grâce, refusée ensuite.
5. Pénalités :
   - inactives si un seul camp accepte ;
   - si actives, une annulation crée une proposition pour l'autre camp seulement ;
   - « Punir » retire le dernier ban de l'équipe punie à la game suivante, quel que soit son côté ;
   - cumul ;
   - sans effet après la dernière game.
6. Lanes : préremplissage accepté ; une permutation invalide est refusée ; à l'échéance, le placement en cours est
   gardé et la game est marquée « lanes non validées » pour le camp qui n'a pas validé. En phase `review` :
   - B corrige ses lanes mais pas celles de A ;
   - le responsable corrige les deux camps (marque « corrigé par A ») ;
   - un spectateur ou un membre A est refusé ;
   - après `recordSeries` ou le rangement automatique à +24 h, toute correction est refusée ;
   - un second `recordSeries` est sans effet.
7. Choix du côté : seulement par le perdant, sans délai ; la draft ne démarre pas avant ; « qui a gagné ? » demande la
   confirmation de l'autre camp.
8. Transmission :
   - refusée vers un `uid` non membre ou non confirmé (`Authorizer` de test) ;
   - après acceptation, l'ancien responsable ne peut plus agir ;
   - « Prendre la main » seulement après 2 min de déconnexion.
9. `game-ended` : un mauvais secret est refusé ; un doublon de `match_id` est sans effet ; le passage à la game
   suivante se fait seul ; fin de série au bon nombre de games.
10. Liens : un jeton révoqué ou expiré (+24 h) est refusé ; l'effacement est programmé à +7 jours.
11. Protocole : un message de plus de 2 Ko, un type inconnu ou un champ en trop est refusé.

**Critère de fin du lot 1 :**
- `npm test` est vert, nouveaux tests compris ;
- `npm run typecheck` est vert (si le dossier du worker n'est pas couvert par les trois configurations, ajouter un
  `tsconfig.json` local et le vérifier avec `tsc --noEmit -p cloudflare/draft-room`) ;
- dans `cloudflare/draft-room`, `wrangler dev` démarre ;
- un court script de démonstration (dans le dossier du worker) ouvre 3 WebSocket (responsable de test, capitaine B,
  spectateur), joue une game complète avec une annulation et une phase de lanes, et affiche les instantanés ;
- aucun autre fichier du dépôt n'est modifié ;
- rapport au Chief en 5 lignes, puis revue Cyber du dossier.

### 8.2 Changements du protocole après le lot 1 (lots 1 bis, 2 et 4, partie serveur)

> Les lots 5 et 6 ajoutent ensuite la section 8.3 (phases `review` et `recorded`).

À lire par la session front. Tout le reste de 8.1 reste vrai.

**HTTP**
- `POST /v1/series` ne reçoit plus les options. Le corps est `{seriesId, champions, ddragonVersion}` (rien d'autre), avec
  `Authorization: Bearer <JWT du créateur>`. L'app appelle d'abord la RPC `create_draft_series` (même JWT), qui renvoie
  l'id de série ; le worker relit la ligne `draft_series` **avec ce JWT** (la RLS ne la montre qu'à un membre confirmé du
  groupe A) et en tire les options. Réponses : `201 {id, adverseToken, spectatorToken}` (les deux jetons ne sont
  renvoyés qu'une fois), `401` sans JWT valide, `403` pour une série inconnue, d'un autre groupe, terminée, dont on n'est
  pas le responsable, ou pour un compte non confirmé (même réponse), `409` si la salle existe déjà, `429` au-delà de 300
  séries par jour, `400` pour un corps ou une liste de champions hors bornes.
- `GET /v1/series/:id/ws` et `POST /v1/series/:id/game-ended` : inchangés.

**Messages entrants modifiés**
- `takeOver {jwt}` : le champ `jwt` est **obligatoire**. C'est un JWT Supabase frais (celui du `hello` expire au bout d'une
  heure) : la page le relit depuis sa session au moment du clic.
- `transferAnswer {accepter, jwt?}` : `jwt` est **obligatoire quand `accepter` vaut `true`**, frais lui aussi, et c'est
  celui de la personne qui répond.
- Dans les deux cas, le serveur refuse avec `transfer_not_verified` si le JWT manque, est expiré, appartient à un autre
  compte ou à un compte qui n'est pas membre confirmé du groupe A.

**Messages sortants ajoutés**
- `linkRegenerated {link: 'adverse'|'spectateur', token}` : envoyé **au seul socket du responsable** qui a envoyé
  `revokeLink`. L'ancien lien est invalidé et ses connexions sont fermées. C'est la seule façon de revoir un jeton.
- `state` gagne `connectedMembers: string[]` (responsable seul) : les `uid` des membres de l'équipe A connectés à la salle,
  responsable exclu, pour la liste « Transmettre ». Le serveur renvoie un `state` au responsable quand quelqu'un de
  l'équipe A arrive ou part (le numéro `v` ne change pas dans ce cas). Les noms Ascend se lisent côté page.

- `state` gagne `context: {event, teamA}` pour tous les rôles : `event` = `{kind, startsAt, title?}` (ou `null`), `title` seulement
  pour l'équipe A (responsable et membres), et `teamA` = les joueurs de l'équipe A `{name, lane, status}` (titulaires puis
  remplaçants, dans l'ordre des lanes, ni Riot ID ni tag). Lu une fois à l'ouverture de la salle par la RPC
  `draft_series_context` avec le JWT du responsable. **Aucun joueur adverse** : le serveur n'en garde pas (1.2). Le
  responsable lit le roster adverse dans son navigateur, comme l'aide (4.1).

**Connexions**
- Un socket qui n'envoie pas de `hello` valide est fermé au bout de 10 s (code 1008). Un `hello` refusé ferme le socket
  (1008) après un message `error {forbidden}`.
- La salle accepte jusqu'à 30 sockets non identifiés ou spectateurs, plus 6 places réservées à l'équipe A et 4 au capitaine
  B. Si les 30 sont pleins, une nouvelle connexion prend la place du plus ancien socket non identifié (puis du plus ancien
  spectateur), fermé avec le code 1013. Un `hello` d'une équipe A ou d'un capitaine B dont les places sont prises reçoit
  `error {room_full}` et est fermé (1013).
- Codes d'erreur ajoutés : `transfer_not_verified`, `room_full` (déjà utilisé), `takeover_too_early`.

**Messages qui existaient déjà et que le front peut utiliser sans changement :** `pause`, `resume`, `nextGame`,
`closeSeries`, `revokeLink`, `transferRequest`, `transferAnswer`, `takeOver` (responsable ou membre, voir 4 et 5.4).

### 8.3 Fin de série et rangement dans le journal (lots 5 et 6, partie serveur)

À lire par la session front. **Rupture :** la phase `ended` n'existe plus.

**Phases.** Après la dernière game, ou après `closeSeries` : `review` (correction des lanes), puis `recorded` (rangé, figé).
Le front qui testait `phase === 'ended'` teste désormais `review` ou `recorded`.

**Messages entrants ajoutés**
- `lanesFix {game, camp: 'A'|'B', ordre}` : `game` de 1 au numéro de la dernière game, `ordre` = les 5 champions du camp dans l'ordre
  TOP, JUNGLE, MID, ADC, SUPPORT. Permutation exacte des picks de ce camp dans cette game (sinon `bad_lanes`). Le capitaine B
  corrige B, le responsable corrige A et B (B est alors noté « corrigé par A »), personne d'autre (`forbidden`). Une correction
  retire la marque « lanes non validées » du camp. Refusée avec `bad_phase` pendant que le rangement est en cours et avec
  `already_recorded` après.
- `recordSeries` : responsable seul. Sans effet s'il est déjà demandé ou fait. Si l'appel au journal échoue, le responsable reçoit
  `error {record_failed}` et la salle reste en `review`.
- En `review`, restent aussi permis : `transferRequest`, `transferAnswer`, `takeOver`. Tout le reste répond `series_ended`.

**Instantané.** `state` gagne `record: {status: 'none'|'pending'|'done', autoAt}` (`autoAt` : l'heure du rangement automatique, 24 h après
la dernière game, tant qu'il n'est pas fait). Chaque game de `games[]` gagne `lanesUnvalidated {A,B}`, `fixedByA {A,B}`, `events[]` et
`endedAt`. `allowed` liste `lanesFix`, `recordSeries` et `transferRequest` (responsable), `lanesFix` (capitaine B), et rien après `recorded`.

**Résultat de la base (Cyber L5-1, L5-2).** Un rapport arrivé moins de 2 minutes après la fin des lanes est ignoré. Un résultat qui terminerait un Bo3 ou un Bo5 n'est pas appliqué : la game se clôt sans gagnant et l'instantané porte `winnerProposal: {winner}`. Le responsable de A le confirme d'un clic, avec le message existant `confirmWinner` (rien de nouveau côté protocole) ; les deux camps peuvent aussi répondre eux-mêmes à « Qui a gagné ? », ce qui écarte la proposition.

**Résultat tardif.** Le rapport `game-ended` d'un `match_id` déjà vu est sans effet, sauf pour une game close sans résultat : tant
que la salle attend le gagnant (`needWinner`) ou que la série est en `review` sans rangement demandé, le résultat arrivé après est pris.
S'il fait gagner un Bo3 ou un Bo5, la série se termine sans la game suivante. La confirmation du gagnant par les deux camps fait de même.

**Serveur.**
- Trigger `pg_net` sur `team_session_games` : à l'insertion, puis quand `match_json` se remplit. Corps `{matchId, winnerSide?}`, en-tête
  `x-draft-secret`. Interrupteur `private.draft_game_ended_enabled()`, éteint tant que `20261212130100` n'est pas appliquée.
- Rangement : le worker appelle l'Edge Function `draft-record` (secret dédié `DRAFT_RECORD_SECRET`), qui appelle la RPC
  `record_draft_series` (service role seul). Une seule écriture par série : la RPC la refuse ensuite (`ALREADY_RECORDED`) et la série
  passe `ended`. Tout ou rien. Une game déjà dans le journal par `match_id` (celle de `syncDraftsFromGames`) est **complétée** : lanes
  définitives comme rôles, bans, ordre des picks, `actions`, `series_id`, `game_number`. Son résultat, sa source et ses notes d'origine
  restent. Une game sans `match_id`, ou dont le `match_id` appartient à une ligne de l'autre côté, devient une nouvelle ligne.
- Seules les games dont la draft est allée jusqu'aux lanes sont rangées.
- Si le rangement échoue tout seul (24 h), il est retenté 5 fois à 10 minutes d'intervalle, puis la salle reste en `review` jusqu'à son effacement à +7 jours.

---

## 9. Décisions appliquées

| # | Décision (11/12) | Où elle est appliquée |
|---|---|---|
| 1 | Durable Objects Cloudflare | 2 |
| 2 | `app.asc3nd.app/draft/…` et lien court `asc3nd.app/d/…` | 2.1 |
| 3 | Fearless complet par défaut, souple en option ; récap des injouables par game | 3, 5.6 |
| 4 | Timer de 30 s, réglable de 20 à 60 s ou sans ; « prêt » des deux équipes | 3, 8.1 |
| 5 | Fin du timer : survol validé, sinon ban vide ou pick au hasard | 5.1 |
| 6 | Survol visible de tous ; animation à un battement | 5.1, 4.1 (point 4) |
| 7 | Le perdant choisit le côté, sans limite de temps | 5.7 |
| 8 | Enchaînement automatique, la page bascule seule | 3 (point 7), lot 5 |
| 9 | Compte confirmé = e-mail confirmé, tout rôle | Vocabulaire, 4.1 |
| 10 | Tout membre confirmé ou tout staff lance la draft ; transmission possible | 3, 5.4, 4.2 |
| 11 | Liens valables 24 h après la dernière game, révocables ; effacement à 7 jours | 2.4 |
| 12 | Annulation ; pénalités optionnelles (accord au « prêt », un ban en moins) | 5.2, 5.3 |
| 13 | Chaque équipe place ses lanes en environ 30 s par glisser-déposer | 5.5 |
| — | Onglet Compositions et suggestion « Composition … possible » en salle (décision distincte du 11/12) ; C1 à C3 tranchées et aides en bulles (« Compositions, réglages + forme de l'aide en salle ») | 6.3, 6.4, 6.5, lots 7 et 8 |
| — | Timer des lanes : placement gardé à l'expiration, correction possible à la fin du Bo (décision distincte du 11/12) | 5.5, 5.8, lot 6 |
| 14 | Réponses lisibles par les joueurs, modifiées par le staff ; aide en salle au responsable seul | 6.2, 4 |
| — | Aide ciblée et situationnelle, sans section permanente ; récap des injouables centré (décision distincte du 11/12) | 6.3, 5.6, lot 8 |
| — | Salle de draft épurée : plus de barre d'action en bas, de bandeau central ni de barre de phases ; case active au cadre cyan, timer en barre dans la case, bouton unique « Valider » ; « Rebannir » et « Injouables » repliables ; protocole inchangé (décision distincte du 11/12) | 5.1, 5.6, 5.9, lot 3 |
| — | Journal de draft navigable, exports PDF, CSV et `.ascdraft` (décision distincte du 11/12), puis visionneuse simple sans rejeu (« Visionneuse du Journal : simple ») | 6.7, lots 6 et 10 |
| — | Draft Sim › Préparation refaite : modes Simulation et Draft libre, préparations liées aux salles, scénarios dans l'aide (décision distincte du 11/12 ; organisation des onglets en attente de Graphic) | 4.1, 6.3, 6.8, lot 11 |
| — | Réponses et synergies globales à l'équipe : bibliothèque par champion menaçant, listes de menaces par adversaire ou par préparation (décision distincte du 11/12) | 4.1, 6.1, 6.2, 6.3, 6.6, 6.8, lots 7, 8 et 11 |
| — | Libellés de picks B1…B5 (bleu) et R1…R5 (rouge) partout dans le Drafter (décision distincte du 11/12) | 8, règles communes |
| — | Organisation Préparation / Réponses : option A. Réponses = bibliothèque pure ; Préparation = la rencontre (plans, mode, côté, « Menaces de l'adversaire », réponses reprises). Maquettes `13d`, `13e`, `13i`, `13j` ; option B abandonnée (décision distincte du 11/12) | 6.1, 6.2, 6.3, 6.6, 6.8, lots 7, 8 et 11 |
| — | Préparations : droits et scénarios. Écriture staff, suggestions de joueurs grisées jusqu'à confirmation et jamais dans l'aide ; la plus récente par défaut, avec un sélecteur ; plusieurs scénarios (8) par préparation ; recopie unique des anciennes drafts (décision distincte du 11/12) | 6.8, lot 11 |
| — | Stats de draft et .ascdraft : bans flex exclus des stats de bans ; lignes au roster inconnu gardées ; pas de signature en v1 (validation stricte et empreinte) ; ouverture en consultation, avec « Enregistrer dans le journal » pour le staff (décision distincte du 11/12) | 6.6, 6.7, lots 9 et 10 |
| — | Stats de draft tirées du journal, avec ou sans Drafter (décision distincte du 11/12) | 6.6, lot 9 |
| — | Section « Injouables » par lane, sur une seule ligne, une colonne par game (notre champion en haut, l'adversaire en bas) (décisions distinctes du 11/12) | 5.6, lot 3 |
| — | Compositions : picks passe-partout ou situationnels, liens cochés valables dans les deux sens, champion non coché incompatible sauf si l'un des deux est passe-partout, toujours compatible (décision « Liens des picks situationnels » et arbitrage du Chief), bulle limitée aux picks compatibles. Les règles moteur selon la draft adverse sont un plan futur, hors chantier (décision distincte du 11/12). | 6.4, 6.5, lots 7 et 8 |
| 15 | FR et EN selon le navigateur, avec un bouton | lot 3 |
| 16 | Draft sans événement : plus tard | hors lots |
| 17 | Lien adverse : capitaine sans aide ; lien spectateur : lecture seule | 2.4, 4 |

**Précisions prises par cette spec** (non demandées explicitement ; modifiables sans toucher à l'architecture) :
- fenêtre de grâce de 10 s ;
- 3 annulations au plus par camp et par game ;
- timer plein après une annulation ;
- la pénalité retire le dernier ban encore disponible ;
- accord sur les pénalités une seule fois, au « prêt » de la game 1 ;
- délai de 60 s pour accepter une transmission ;
- « Prendre la main » après 2 min d'absence du responsable ;
- confirmation croisée « qui a gagné ? » ;
- correction des lanes : chaque camp les siennes, le responsable les deux, jusqu'au rangement (clic ou +24 h), ensuite par le staff dans Journal ;
- plafonds de 300 séries par jour et de 20 séries par groupe et par jour.
