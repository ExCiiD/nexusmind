# XP du staff : barème action par action (06/12/2026, version codée, XP sur le serveur)

Décisions du 06/12 (« XP du staff : toutes les actions », puis « XP du staff sur le serveur », `docs/DECISIONS.md`) : toutes les actions faisables par un coach, un manager, un analyste ou l'owner rapportent de l'XP ; l'action la plus fréquente rapporte le moins, la plus rare le plus, et plus elle prend de temps sur le papier, plus elle rapporte. Ce fichier remplace la 1re proposition (20 actions, refusée : « trop peu d'actions »).

Source unique : `src/lib/staffXpCore.ts` (`STAFF_XP_ACTIONS`) ; la table serveur `public.staff_xp_actions` en est la copie (vérifiée par `tests/unit/staffXpServerSync.test.ts`). S'ils divergent, le code fait foi.

## Repères

- Joueur (inchangé) : partie jouée en session 25 XP, review 50, micro-review complète 30, évaluation 100. Une session de 3 parties avec 2 reviews ≈ 175 XP ; une semaine active ≈ 600-1 000 XP.
- Staff : **98 actions**, de **1 à 50 XP** : **87 payées par le serveur** (actions du groupe, bureau et web) et **11 payées sur le PC** (ce qui n'existe que là : équipes locales, drafts, imports, .rofl, affiche LFT, « À revoir » d'une partie solo). Semaine type d'un coach-manager (6 événements, 3 scrims planifiés avec prépa et bilan, 40 corrections de micro-review, 1 plan de développement et 3 points, 2 objectifs, 1 séance VOD, 1 séance de suivi avec 4 points, 2 sessions d'équipe complètes avec review, 1 essai évalué, le rapport hebdo…) : **836 XP**, vérifié par `tests/unit/staffXpCore.test.ts`.

## Règles (toutes codées et testées)

- **Pour qui fait l'action**, joueur compris (un capitaine qui organise gagne aussi) ; le serveur vérifie déjà les droits, donc une action acceptée est une action permise.
- **XP seulement après succès, décidée par le serveur** : pour les actions du groupe, c'est un déclencheur Postgres sur la table que l'action écrit qui paie l'auteur (`auth.uid()`), dans la même transaction : une action refusée (RLS) ou annulée ne paie rien, et **aucune RPC ne permet de demander de l'XP** (le grand livre n'est écrit que par du code `security definer`). Les tâches planifiées (cron, service) ne paient personne. Pour les actions locales, le processus principal paie après une réponse sans erreur, sans `{ ok: false }` / `{ canceled: true }`, et un import qui a ajouté au moins une partie. Le paiement ne fait jamais échouer l'action.
- **Une fois par objet** (événement, tâche, candidat, match, correction…) : la même action sur le même objet ne paie jamais deux fois, même supprimé.
- **Supprimer dans les 24 h reprend l'XP** (créer, supprimer, recréer ne paie qu'une fois) ; la ligne reste dans l'historique, barrée « repris ».
- **Seulement dans un groupe d'au moins 2 membres** au moment de l'action (décision du 06/12, « Oui, 2 membres min. », revue Cyber SX2) : un groupe d'une personne ne rapporte rien, ce qui ferme le « farming » en solo (créer, agir, garder plus de 24 h). « Groupe créé » est payé au fondateur quand le 2e membre arrive. Les actions locales (sur le PC) ne sont pas concernées.
- **Plafond par action et par jour** (colonne « Plafond ») et **plafond global : 300 XP de staff par jour** (jour de Paris côté serveur, verrou par utilisateur) ; une action reprise compte quand même dans le plafond du jour.
- **Toast « +N XP · action »** à chaque gain, sur le bureau et sur le web ; **ligne « Historique d'XP »** dans Profil › Chemin d'ascension (bureau) et dans Compte (web), un clic ouvre l'historique (serveur + local, reprises comprises). Invisible tant qu'on n'a rien gagné en staff.
- **Un seul niveau** : XP locale (parties, reviews, micro-reviews, évaluation, actions locales ; calculée sur le PC et publiée par lui, `set_my_local_xp`) + XP de staff du serveur (`my_xp`). Le bureau affiche son XP locale à jour + le dernier total serveur lu (gardé hors ligne) ; le web affiche le dernier XP local publié (au plus une minute de retard) + le total serveur.

## Barème

Colonne « Où » : l'écran et le canal du bureau. Pour les 87 actions serveur, ce qui paie est le déclencheur de la table écrite (`staff_xp` sur `tasks`, `calendar_events`, `scrims`, `trial_candidates`…, liste dans la migration § 5) ; le canal sert seulement au bureau à relire son XP. « Candidat invité » est payé par ses deux écritures (membre ajouté + candidat créé) ; les réglages d'un tournoi (logo, rappel, semaine sautée) comptent comme « Tournoi modifié ».

| Action | Où (canal IPC) | XP | Plafond | Pourquoi ce montant |
|---|---|---|---|---|
| Événement créé | Management › Planning (`calendar:create-event`) | 8 | 6/j | fréquent, une minute |
| Scrim ou match planifié | Management › Planning (`calendar:save-match-event`) | 12 | 4/j | adversaire, horaire, rosters à saisir |
| Événement modifié | Management › Planning (`calendar:update-event`) | 2 | 5/j | retouche rapide |
| Prépa de scrim remplie | Management › Planning (`calendar:update-match-detail`) | 20 | 3/j | plan de draft, objectifs, checklist : le plus long avant un scrim |
| Bilan de scrim saisi | Management › Planning (`calendar:update-match-detail`) | 15 | 3/j | bilan écrit après le scrim |
| Demande d’événement envoyée | Management › Planning (`calendar:create-request`) | 3 | 3/j | un clic |
| Demande d’événement planifiée | Management › Planning (`calendar:schedule-request`) | 6 | 4/j | trouver un créneau |
| Demande d’événement traitée | Management › Planning (`calendar:set-request-status`, `calendar:decline-request`) | 2 | 5/j | un clic |
| Relance des réponses | Management › Planning (`organisation:remind`) | 3 | 3/j | un clic |
| Agenda ICS créé | Management › Planning (`calendar:create-subscription`) | 10 | 1/j | une fois par groupe |
| Annonce publiée | Management › Planning (`announcements:create`) | 8 | 3/j | rédiger un message au groupe |
| Annonce épinglée | Management › Planning (`announcements:set-pinned`) | 1 | 3/j | un clic |
| Message de discussion | Management › Planning (`discussion:add`) | 2 | 10/j | message court, fréquent |
| Seuil de charge réglé | Management › Planning (`wellbeing:set-load-threshold`) | 5 | 1/j | réglage ponctuel |
| Tâche créée | Management › Tâches (`tasks:create`) | 4 | 10/j | très fréquent, rapide |
| Tâche terminée | Management › Tâches (`tasks:set-status`) | 3 | 10/j | fréquent |
| POV demandé | Management › Tâches (`tasks:request-pov`) | 6 | 5/j | choisir partie et joueur |
| Review demandée | Management › Tâches (`tasks:request-review`) | 5 | 3/j | demande écrite |
| Candidat ajouté aux essais | Management › Essais (`trials:create`) | 15 | 5/j | fiche candidat |
| Fiche candidat complétée | Management › Essais (`trials:update`) | 3 | 5/j | retouche |
| Étape d’essai avancée | Management › Essais (`trials:set-status`) | 5 | 5/j | étape intermédiaire |
| Verdict d’essai rendu | Management › Essais (`trials:set-status`) | 25 | 3/j | décision rare et lourde |
| Évaluation d’essai | Management › Essais (`trials:add-evaluation`) | 30 | 4/j | grille complète après les parties : long, rare |
| Groupe créé | Management › Groupe et membres (`collab:create-group`) | 50 | 1/j | une fois dans la vie du groupe (payé quand le 2e membre rejoint) |
| Logo du groupe | Management › Groupe et membres (`collab:set-group-logo`) | 5 | 1/j | ponctuel |
| Invitation créée | Management › Groupe et membres (`collab:create-invite`) | 5 | 3/j | rapide |
| Rôles d’un membre | Management › Groupe et membres (`collab:set-member-role`, `collab:set-member-staff-roles`, `collab:set-member-coach-level`, `collab:set-captain`, `collab:set-referent-manager`, `roster:set-roles`) | 3 | 6/j | rapide |
| Membre retiré | Management › Groupe et membres (`collab:remove-member`) | 2 | 3/j | rare mais rapide |
| Membre ajouté | Management › Groupe et membres (`guests:add`) | 8 | 5/j | saisie d’un membre |
| Membre modifié | Management › Groupe et membres (`guests:update`) | 2 | 5/j | retouche |
| Fiche de membre fusionnée | Management › Groupe et membres (`guests:confirm-merge`) | 5 | 5/j | vérification d’identité |
| Line-up réglé | Management › Groupe et membres (`roster:set-lineup`) | 5 | 2/j | composer le roster |
| Sélection des stats | Management › Groupe et membres (`stats-selection:set`) | 2 | 1/j | réglage |
| Annonce LFT exportée | Management › Groupe et membres (`lft:export-png`) | 20 | 1/j | affiche LFT complète : long |
| Rapport hebdo partagé | Management › Groupe et membres (`report:create-share`) | 30 | 1/j | une fois par semaine, relu avant envoi |
| Tournoi créé | Management › Tournois (`tournaments:save`) | 30 | 2/j | paramétrage complet, rare |
| Tournoi modifié | Management › Tournois (`tournaments:save`) | 3 | 3/j | retouche |
| Série de tournois créée | Management › Tournois (`tournaments:save-series`) | 15 | 2/j | série régulière, rare |
| Équipe de tournoi ajoutée | Management › Tournois (`tournaments:save-team`) | 4 | 10/j | une saisie par équipe |
| Match de tournoi ajouté | Management › Tournois (`tournaments:save-match`) | 5 | 8/j | une saisie par match |
| Résultat d’un autre match | Management › Tournois (`tournaments:save-other-match`) | 2 | 15/j | résultats des autres, très nombreux |
| Résultat de tournoi saisi | Management › Tournois (`tournaments:set-result`) | 12 | 4/j | score de notre match |
| Tournoi clôturé | Management › Tournois (`tournaments:finish`) | 30 | 1/j | clôture et classement, une fois |
| Commentaire sur une partie | Coaching › Joueurs (`collab:add-comment`) | 5 | 10/j | commentaire écrit sur une partie |
| Commentaire résolu | Coaching › Joueurs (`collab:resolve-comment`) | 1 | 10/j | un clic |
| Objectif assigné | Coaching › Joueurs (`collab:assign-objective`) | 15 | 5/j | choisir et cadrer un objectif |
| Objectif clos | Coaching › Joueurs (`collab:set-assignment-status`) | 3 | 5/j | un clic |
| Plan de développement créé | Coaching › Joueurs (`devplan:create`) | 40 | 2/j | plan sur plusieurs semaines : le plus long du coaching |
| Axe de plan ajouté | Coaching › Joueurs (`devplan:add-axis`) | 5 | 5/j | un axe de plus |
| Axe de plan mis à jour | Coaching › Joueurs (`devplan:set-axis-status`) | 3 | 5/j | un clic |
| Point de suivi du plan | Coaching › Joueurs (`devplan:add-checkin`) | 10 | 5/j | point écrit sur le plan |
| Avancée du plan | Coaching › Joueurs (`devplan:set-progress`) | 3 | 3/j | avancée notée (joueur ou staff) |
| Micro-review corrigée | Coaching › Joueurs (`microreview-cloud:set-verdict`) | 4 | 25/j | très fréquent, quelques secondes chacune (25 par jour max) |
| Règle du codex d’équipe | Coaching › Joueurs (`team-codex:add`) | 10 | 3/j | règle d’équipe réfléchie |
| Note de staff | Coaching › Joueurs (`staffnotes:add`) | 5 | 6/j | note écrite sur un joueur |
| Séance VOD créée | Coaching › Joueurs (`vodreview:create-session`) | 25 | 2/j | préparer une séance VOD |
| VOD annotée | Coaching › Joueurs (`vodreview:add-comment`) | 10 | 3/j | annoter la vidéo (une fois par séance) |
| Action de VOD ajoutée | Coaching › Joueurs (`vodreview:add-action-item`) | 3 | 6/j | action courte |
| Extrait de VOD assigné | Coaching › Joueurs (`vodreview:set-assignment`) | 5 | 5/j | découper et assigner un extrait |
| Extrait de VOD traité | Coaching › Joueurs (`vodreview:set-assignment-status`) | 3 | 5/j | un clic |
| Ordre du jour de suivi | Coaching › Suivi d’équipe (`followup:agenda-save`) | 30 | 2/j | ordre du jour d’une séance de suivi : long |
| Ordre du jour publié | Coaching › Suivi d’équipe (`followup:agenda-set-visible`) | 2 | 2/j | un clic |
| Point de suivi ajouté | Coaching › Suivi d’équipe (`followup:point-create`) | 4 | 8/j | point court |
| Note de suivi | Coaching › Suivi d’équipe (`followup:note-create`) | 8 | 5/j | note écrite |
| KPI de suivi ajouté | Coaching › Suivi d’équipe (`followup:kpi-add`) | 8 | 3/j | choisir un indicateur |
| Ressource ajoutée | Coaching › Suivi d’équipe (`followup:resource-add`) | 8 | 3/j | trouver et partager une ressource |
| Bilan de la semaine | Coaching › Suivi d’équipe (`followup:week-set-coach`) | 25 | 1/j | bilan de la semaine, une fois par semaine |
| Session d’équipe lancée | Sessions d’équipe (`team-session:start`) | 15 | 2/j | organiser et lancer la session |
| Session d’équipe terminée | Sessions d’équipe (`team-session:end`) | 10 | 2/j | clôturer |
| Présences notées | Sessions d’équipe (`team-session:set-attendance`) | 2 | 2/j | appel rapide |
| Objectifs de session fixés | Sessions d’équipe (`team-session:set-objectives`) | 8 | 2/j | choisir les objectifs |
| Infos d’une partie d’équipe | Sessions d’équipe (`team-session:set-our-team-id`, `team-session:set-enemy-team-name`) | 2 | 6/j | détail d’une partie |
| Objectif de session évalué | Sessions d’équipe (`team-session-history:set-objective-result`) | 3 | 6/j | évaluer un objectif |
| Review de session d’équipe | Sessions d’équipe (`team-session-review:create`) | 30 | 3/j | review de session : comme la review d’une partie |
| Retour de session envoyé | Sessions d’équipe (`team-session-review:feedback-submit`) | 10 | 2/j | retour écrit (joueur ou staff) |
| Fondamental d’équipe ajouté | Sessions d’équipe (`group-fundamentals:add`) | 8 | 2/j | fondamental d’équipe rédigé |
| Message de prépa | Sessions d’équipe (`session-prep:set-message`) | 5 | 2/j | message de prépa |
| Objectifs d’un joueur fixés | Sessions d’équipe (`session-prep:set-player-objectives`) | 4 | 10/j | objectifs d’un joueur |
| Draft ajoutée à la prépa | Sessions d’équipe (`session-prep:attach-draft`, `session-prep:attach-local-draft`, `session-prep:attach-shared-draft`) | 6 | 4/j | draft préparée |
| Prépa réorganisée | Sessions d’équipe (`session-prep:reorder-drafts`) | 1 | 2/j | quasi instantané |
| Draft notée au journal | Analyste (`analyst:draft-log-create`) | 6 | 6/j | draft notée au journal |
| Journal de draft modifié | Analyste (`analyst:draft-log-update`) | 1 | 6/j | retouche |
| Dossier adverse rédigé | Analyste (`analyst:dossier-save`) | 15 | 3/j | dossier adverse rédigé : long |
| Dossier adverse publié | Analyste (`analyst:dossier-publish`) | 20 | 2/j | dossier rendu au groupe, rare |
| Dossier adverse actualisé | Analyste (`analyst:dossier-refresh`) | 3 | 3/j | un clic |
| Équipe créée | Équipes, imports (`team:create`) | 15 | 2/j | équipe locale complète |
| Joueur ajouté à une équipe | Équipes, imports (`team:add-member`) | 3 | 10/j | saisie d’un joueur |
| Champion pool modifié | Équipes, imports (`team:pool-upsert`) | 2 | 10/j | un champion du pool |
| Équipe publiée au groupe | Équipes, imports (`team:publish-to-group`) | 15 | 1/j | une fois |
| Joueur relié au roster | Équipes, imports (`team:link-roster-member`) | 3 | 5/j | relier un joueur |
| Équipe scoutée | Équipes, imports (`team:scout-team`) | 5 | 3/j | lancer un scouting |
| Draft préparée | Équipes, imports (`draft:create`) | 5 | 4/j | préparer une draft |
| Partie importée | Équipes, imports (`session:import-games`) | 3 | 10/j | une partie importée à la main |
| Replay .rofl importé | Équipes, imports (`replay:import-rofl`) | 8 | 5/j | chercher et importer un .rofl |
| Replays externes importés | Équipes, imports (`external:import`, `external:import-paths`) | 10 | 3/j | série de replays externes |
| Customs importées | Équipes, imports (`team:import-custom-game-csv`) | 10 | 2/j | customs depuis un CSV |
| Faux moment retiré | Revue › À revoir (`review-dismissals:dismiss`, `microreview:dismiss-moment`) | 3 | 10/j | vérifier un moment et l’écarter |
| Faux moment retiré (partie solo) | Revue › À revoir, local (`microreview:dismiss-moment`) | 3 | 10/j | vérifier un moment de sa propre partie |

## Hors barème (et pourquoi)

- **Lectures, navigation, exports de lecture** (listes, fiches, CSV/PDF d'une série externe, statistiques) : rien n'est produit.
- **Réglages personnels** (look de carte, partage, consentements, disponibilités, réponse à un événement, check-in bien-être) : ce sont des gestes de membre, pas de staff ; le bien-être en particulier ne doit pas devenir une source d'XP.
- **Tâches automatiques** (synchro du Labo d'équipe, cartes de récompense, rappels Discord, détection des parties d'essai) : personne ne les fait.
- **Liaison du serveur Discord** : elle se fait dans Discord (code du bot), pas dans l'app ; la déliaison ne rapporte rien (destructive).
- **Accès bêta (`access:*`)** : réservé à l'administrateur de l'app, pas au staff d'une équipe.
- **XP du joueur** (session, review, micro-review, évaluation) : inchangée.
- **Une suppression faite par quelqu'un d'autre** reprend l'XP de l'auteur (l'objet n'existe plus) ; une évaluation d'essai n'est reprise que quand sa dernière ligne (critère) disparaît.

## Technique

- Barème : `src/lib/staffXpCore.ts` (`where: 'server' | 'local'`), tests `tests/unit/staffXpCore.test.ts` et `tests/unit/staffXpServerSync.test.ts` (table serveur = barème, mêmes garde-fous, chaque action serveur a son déclencheur, chaque canal existe dans le main).
- **Serveur** : migration `supabase/migrations/20261206180000_staff_xp_server.sql` (**non appliquée**, revue Cyber d'abord), rollback `supabase/rollback/20261206180000_rollback.sql`, test PGlite `node scripts/test-staff-xp-server.mjs <dossier pglite>` (50/50 : paiement unique, groupe de 2 membres minimum, reprise 24 h, plafonds, refus, aucun écrit client, cron sans XP, import unique et borné, reprise à l'auteur même si un autre supprime, cascade sans reprise ni sous-transaction, rollback rejouable). Tables : `staff_xp_actions` (barème), `staff_xp_ledger` (une ligne par action payée, lecture de ses seules lignes), `user_xp_totals` (XP locale publiée). RPC : `my_xp`, `set_my_local_xp`, `import_local_staff_xp`. Dépend de `20261205235000_team_review_dismissals` et `20261206000000_tournaments_v2` (tables portant un déclencheur).
- **Bureau** : `electron/main/staffXp.ts` enveloppe `ipcMain.handle` (aucun fichier d'IPC modifié) : actions locales → grand livre Prisma `StaffXpEntry` (migration locale `20261206160000_staff_xp_ledger`, dans la sauvegarde) ; actions serveur → relecture groupée 600 ms après (nouvelles lignes pour les toasts, `my_xp`, publication de l'XP locale). Le total serveur est gardé dans `userData/staff-xp.json`, ajouté par `user:get` / `profile:get-stats`. Tests `tests/unit/staffXpIpc.test.ts`.
- **Web** : `web/src/staffXpWeb.ts` (totaux, historique ; après chaque écriture de `window.api`, une lecture des lignes nouvelles pour le toast), carte de niveau sur la page Compte, toasts montés dans `WebLayout`.
- **Import unique** : au premier passage connecté, les lignes du grand livre local qui sont des actions serveur (seulement les versions de dev du 06/12) partent au serveur par `import_local_staff_xp` : une fois par compte, jusqu'au 31/12/2026, dates entre le 06/12 et maintenant, barème et plafonds rejoués jour par jour, 500 XP au plus ; l'XP acceptée est retirée de l'XP locale et les lignes locales supprimées.

## Points pour la revue Cyber

- `set_my_local_xp` est **déclaratif** : l'XP de jeu est calculée sur le PC (comme aujourd'hui en local), le serveur ne peut que la borner (0 à 10 000 000) et la limiter à sa propre ligne. Un joueur peut donc gonfler son niveau affiché ; ce niveau ne débloque que des fonds et cadres cosmétiques, comme avant. L'XP de staff, elle, n'est jamais déclarée par le client.
- `import_local_staff_xp` est la seule entrée « déclarée » de l'XP de staff : une fois, bornée à 500 XP, fermée au 31/12/2026.
- Nouvelle donnée personnelle : le journal des actions payées (action, objet, date) de chacun, lisible par lui seul, supprimé avec le compte (cascade). À mentionner dans la politique de confidentialité si on la détaille.
- Chaque déclencheur attrape ses erreurs (avertissement) : un bug de barème ne bloque aucune action, mais ne paie rien ; le test PGlite le couvre.
