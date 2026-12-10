# Replays .rofl d'équipe : faisabilité, coût, choix (10/12/2026)

Décision du 10/12 « Replays .rofl d'équipe » (`docs/DECISIONS.md`). Code : `electron/main/teamRofl.ts` (I/O),
`electron/main/teamRoflCore.ts` (règles pures), `src/components/TeamSession/SessionReplays.tsx` (fiche de session),
migration `supabase/migrations/20261210234500_team_session_rofls.sql` (écrite, **non appliquée**).

## 1. Faisabilité

| Question | Réponse | Source / preuve |
|---|---|---|
| Le client télécharge-t-il un .rofl tout seul ? | **Oui** : `POST /lol-replays/v1/rofls/{gameId}/download`, puis `GET /lol-replays/v1/metadata/{gameId}` passe à `watch` quand le fichier est là. | Rapport du 03/12 (`RAPPORT_REPLAYS_COACH_03-12.md`, piste 2) ; même famille d'appels que le « Lancer le replay » déjà livré. **À tester sur un vrai client** (l'état exact renvoyé pendant le téléchargement). |
| Et pour une custom ? | **Oui pour une partie jouée par le compte du client** : les .rofl de scrims customs sont déjà sur ce PC (`EUW1-8061794095.rofl`, etc.). Pour une partie **que le compte n'a pas jouée**, rien n'est garanti (une custom n'apparaît pas toujours dans l'historique d'un autre). D'où le choix : c'est le **responsable désigné** de la session qui télécharge (en général un joueur de la partie). | Fichiers du dossier Replays de ce PC. |
| Politique de Riot | Depuis le **patch 26.21**, les téléchargements de replays sont **limités à 10 par heure** et par compte ; on peut toujours télécharger ses parties et celles des autres (Riot a renoncé aux replays privés annoncés pour 26.20). Un guide parle de **50 par jour depuis 26.23** (source unique, non vérifiée). Ascend reste à **8 par heure et 40 par jour**. Riot ne publie aucune règle sur le **partage** d'un .rofl dans une équipe : ni autorisé ni interdit noir sur blanc. Le LCU reste « non officiellement supporté » pour les apps tierces : on déclare l'usage sur le portail (bloc C de `RIOT_PORTAL_LCU_ENDPOINTS.md`). | [Patch 26.21 notes](https://www.leagueoflegends.com/en-us/news/game-updates/league-of-legends-patch-26-21-notes/), [Sheep Esports](https://www.sheepesports.com/en/articles/lol-replay-downloads-will-be-capped-at-10-per-hour-starting-during-patch-26-21/en), [Senseos](https://senseos.gg/guides/league-of-legends/how-replays-work/), [developer.riotgames.com](https://developer.riotgames.com/replay-apis.html) |
| Les puuid bruts | **Le fichier part tel quel, jamais modifié** (Cyber RF2, 10/12) : modifier un fichier du jeu est contraire aux conditions de Riot, et le client pourrait refuser un fichier changé. Les puuid des 10 joueurs sont déjà dans `team_session_games.match_json`, lisible par le groupe ; le fichier n'est lisible que par le staff et les responsables de la session (M1 visait un stockage hors du groupe). Mesure du 10/12 gardée pour mémoire : dans un .rofl, les puuid ne sont que dans le bloc de métadonnées. | Revue Cyber du 10/12 (`docs/AUDIT_SECURITE.md`). |

## 2. Le patch

Un .rofl ne se lit que sur le patch de sa partie (major.minor). Ascend :
- affiche le patch de chaque replay dans la fiche (pastille « 16.24 ») ;
- barre et grise un replay d'un patch plus ancien que le client : « ne se lit plus » ;
- le **supprime** (fichier par l'API Storage, puis la ligne) dès qu'une app autorisée (son téléverseur, un responsable de session du groupe) voit un client d'un patch plus récent, et dans tous les cas après **30 jours** ;
- un client resté sur l'ancien patch ne supprime jamais un replay plus récent.

## 3. Stockage et coût

| | Valeur |
|---|---|
| Taille | 9,9 à 24,3 Mo par partie (7 fichiers mesurés), ~0,65 Mo/min, **~20 Mo** en moyenne |
| Par équipe et par mois | 20 parties/semaine → ~1,7 Go téléversés par mois, **~0,8 Go stockés au plus** (purge au patch suivant, ~2 semaines) ; sortie : ~1,7 Go par membre du staff qui télécharge tout |
| Plafonds serveur | 60 Mo par fichier, **40 replays par groupe** (2,4 Go au pire) |
| Plan Supabase (Pro, inclus) | 100 Go stockés, 250 Go de sortie par mois |
| Coût réel | **0 €** : il faudrait ~40 groupes au pire cas (ou ~100 équipes au rythme ci-dessus) pour sortir du stockage inclus, et ~70 équipes pour la sortie. On reste très loin du plafond de 2 €. |

**Choix : Supabase Storage + purge au changement de patch** (bucket privé `team-rofls`).
La livraison pair à pair a été écartée : il faut que le responsable et le coach soient en ligne en même temps, il faut
traverser les NAT (un relais coûterait plus cher que le stockage), et le code serait bien plus gros. Le stockage ne
coûte rien dans le plan actuel.

**À régler dans le tableau de bord Supabase avant d'appliquer :** la limite globale de taille de fichier doit être ≥ 60 Mo
(elle est déjà à ≥ 200 Mo pour les sauvegardes d'après la migration 20261129230000 : à vérifier).

## 4. Droits (pour la revue Cyber)

- Table `team_session_rofls` : lecture par les membres du groupe (la fiche montre qu'un replay existe) ; insertion par
  un responsable de la session ou un responsable de session du groupe, pour un match de la session, 40 par groupe ;
  aucune mise à jour ; suppression par le téléverseur ou un responsable de session.
- Bucket `team-rofls` : écriture du seul chemin `<groupe>/<partie>.rofl` d'une ligne du téléverseur (jamais écrasé) ;
  lecture par les responsables de session, les coachs assistants, les responsables de cette session et le téléverseur ;
  suppression (orphelins compris) par les responsables de session ou le téléverseur. Test PGlite : 42/42.
- Côté coach : le fichier téléchargé est vérifié (taille, SHA-256 enregistré par le téléverseur, en-tête, version,
  10 champions et durée du match stocké) avant que `replayWatch.launchReplay` le copie sous le nom recalculé
  (`COPYFILE_EXCL`), le revérifie et l'ouvre. La copie privée dans `userData/team-rofls` est effacée ensuite.

## 5. Ce qui reste à vérifier sur un vrai client

1. `POST …/download` sur une partie de la session (classée, puis custom) : le fichier arrive dans le dossier Replays, `metadata` passe à `watch`.
2. (Plus d'objet : le fichier n'est plus modifié.)
3. L'enregistrement de la review en plein écran (pastille REC visible et absente de la vidéo, « Micro seul » sans les voix Discord) (WGC sur l'écran choisi) avec le replay en fenêtré, un alt-tab et Epic Pen par-dessus ; pause puis reprise.

## 6. Corrections après la revue Cyber (10/12)

- **RF1** : un ancien membre ne lit plus et n'envoie plus rien (branches responsable, coach assistant et téléverseur sous `group_role`). Cas PGlite ajoutés.
- **RF2** : plus aucune réécriture ; `checkRoflForUpload` vérifie seulement le fichier (taille, en-tête, métadonnées) et lit sa version.
- **RF3** : téléchargement automatique **désactivé par défaut** ; l'activer ouvre une confirmation qui dit ce qui part (le fichier tel quel, les noms en jeu des 10 joueurs) et qui le voit.
- **RF4** : purge serveur quotidienne, `20261210234600_team_rofl_purge.sql` (OFF) + `20261210234700_team_rofl_purge_on.sql` : pg_cron → pg_net → Edge Function `team-rofl-purge` (API Storage) ; 30 jours, patch passé (Data Dragon), fichiers orphelins (partie, session ou groupe supprimés), lignes sans fichier. Prérequis avant le « on » : pg_net, secrets Vault `project_url` et `team_rofl_purge_secret`, secret `TEAM_ROFL_PURGE_SECRET` de la fonction, déployée avec `verify_jwt = false`.
- **RF5** : plafond de 40 atomique (trigger + `pg_advisory_xact_lock`). **RF6** : chemin vérifié par regex stricte, sans bloc d'exception.
- **Enregistrement** : pastille « ● REC 03:12 » toujours au premier plan sur l'écran filmé, sans clic ni focus, exclue de la capture (`setContentProtection`) ; « Ne pas déranger » rappelé avant de lancer ; **le son du PC était toujours capté** par l'enregistreur WGC (les voix d'un appel Discord comprises) : la review propose « Micro seul » (par défaut) ou « Micro + son du PC », avec l'avertissement.
- **Politique de confidentialité** : une ligne en § 5, § 6 et § 7 (FR et EN), version inchangée.
