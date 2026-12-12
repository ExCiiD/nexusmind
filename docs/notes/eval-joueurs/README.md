# Évaluation des joueurs du roster et grille d'équipe personnalisable (conception, 12/12)

Demande de l'utilisateur (12/12, `docs/DECISIONS.md`) : évaluer les titulaires dans Coaching › Joueurs, sous-onglet
« Évaluation », avec les mêmes critères que les essais, sur une grille entièrement personnalisable, et choisir si le joueur
voit ses évaluations. Ces grilles portent sur le **jeu en équipe**. Les tags d'erreurs, les reviews, les bilans et les
fondamentaux restent les bases individuelles : rien n'est mélangé, et la vue joueur le rappelle en une ligne.

**État (12/12) : validé par l'utilisateur et codé (app et web, FR/EN). Migration en attente du go de l'utilisateur après la revue Cyber. Rien en production, aucun commit.**

Décisions de l'utilisateur (12/12) :
- les titulaires **et** les subs sont évalués ;
- la visibilité se règle par évaluation ;
- le joueur voit les notes et le mot du staff, signés « le staff » : la base ne lui donne pas l'auteur (fonction `my_team_evaluations`, pas de lecture directe des tables) ;
- la grille est modifiable par l'**owner et le head coach** seulement ;
- l'historique est mensuel ;
- un membre du staff qui n'est pas l'auteur ne change que la visibilité ;
- la comparaison des essais montre la moyenne des subs et du titulaire quand ils ont des évaluations.

## Code

| Rôle | Fichier |
|---|---|
| Logique pure (grille par défaut et grille du groupe, moyennes, historique, à travailler) | `src/lib/teamEval.ts` (`tests/unit/teamEval.test.ts`) |
| Appels Supabase partagés desktop / web | `src/lib/teamEvalCore.ts` |
| Desktop | `electron/main/cloud/teamEval.ts`, `electron/main/ipc/teamEval.ipc.ts`, preload |
| Web | `web/src/teamEvalWeb.ts` |
| Écrans | `src/components/TeamEval/` : `PlayerEvalTab` (Coaching › Joueurs › Évaluation), `EvalRoundForm`, `TeamGridEditor`, `MyEvalTab` (Coaching › Mon évaluation), `EvalGridTable` |
| Essais sur la grille du groupe | `useTeamGrid`, `EvaluationGrid`, `CandidateDetail`, `CompareView`, `trialCompare.ts` |
| Captures réelles (harness) | `code/` : staff, éditeur, formulaire, joueur aux 3 tailles, comparaison avec sub évalué |

Écart avec la maquette : la grille se réordonne avec des flèches ↑↓ (pas de glisser-déposer), ce qui est plus simple au clavier.

## Images (cadre = captures réelles du harness, 1024×768, 1440×900, 1920×1080)

| Fichier | Ce qu'il montre |
|---|---|
| `staff-<taille>.png` | Coaching › Joueurs › **Évaluation** (Nyra) : la grille avec Oct / Nov / Actuel / écart, la liste des évaluations et leur visibilité, « À travailler ». À 1024 : un sélecteur « Grille / Évaluations ». |
| `editor-<taille>.png` | **Grille d'équipe** (« Personnaliser la grille d'équipe › ») : catégories et critères, libellé commun et libellé par lane, lanes concernées, réordonner ⋮⋮, retirer ✕, « + Catégorie », « + Critère ». |
| `editor-retires-1440.png` | « Retirés (2) » : les critères retirés, avec « Rétablir ». |
| `player-<taille>.png` | Côté joueur : Coaching › **Mon évaluation** (nouvel onglet après Ressources). Les 3 critères les plus bas, avec le mot du staff, puis sa grille et sa progression. |

Mesuré aux trois tailles : aucun scroll de page, aucun texte tronqué à 1440 et 1920. À 1024, le tableau défile de
30 px à l'intérieur de son panneau. Les données sont inventées.

## Conception

**1. Une seule grille d'équipe par groupe, partagée par Essais et Joueurs.**
- Tant que le staff n'a rien changé, la grille est celle d'aujourd'hui (4 familles, 14 critères, des libellés par lane),
  sans aucune ligne en base.
- « Personnaliser » la copie dans le groupe avec **les mêmes clés** (`technical.mechanics`…). Le staff peut ensuite :
  - ajouter, renommer et réordonner les catégories ;
  - ajouter, renommer, réordonner et déplacer les critères ;
  - pour chaque critère, donner un libellé propre à une lane et choisir les lanes concernées (« Toutes » par défaut).
- **Clés stables.** Un critère garde sa clé à vie, même renommé ou déplacé. Un nouveau critère reçoit une clé
  `<catégorie>.<slug>`.
- **Retirer = archiver.** Un critère n'est jamais supprimé : il quitte la grille, mais ses notes restent dans
  l'historique, avec leur libellé. « Rétablir » le remet.
- Les notes d'essai existantes (`trial_evaluations.criterion`) gardent leurs clés : aucune migration de données.

**2. Évaluations des joueurs.**
- Une évaluation = un membre du staff note un joueur à une date (1 à 5 par critère, avec une note facultative).
  Seul son auteur modifie ses notes.
- **Actuel** = la dernière note de chaque membre du staff, puis leur moyenne : le même calcul que les essais.
- **Historique** = la moyenne par mois (Oct, Nov), puis l'écart avec le mois précédent, repéré à partir de 0,5 point.
  Pas de courbe.
- « À travailler » = les 3 critères les plus bas.

**3. Visibilité, réglée par évaluation.**
- Chaque évaluation est « Visible par le joueur » ou « Staff seulement ». Une nouvelle évaluation part en
  « Staff seulement ».
- Le joueur ne voit que ses évaluations visibles, et ses moyennes sont calculées sur celles-là seulement. Il voit aussi
  les notes que le staff a écrites sur les critères.
- Il ne voit plus rien s'il quitte le groupe. Le staff garde l'historique.

## Base : `supabase/migrations/20261220100000_team_eval_grid_player_evals.sql` (additive)

| Table | Contenu | Lecture | Écriture |
|---|---|---|---|
| `team_eval_families` | catégories du groupe (clé, libellé, ordre, archivage) | tout membre du groupe | gestion des essais : propriétaire, manager, head coach, assistant coach. **Pas de suppression.** |
| `team_eval_criteria` | critères (clé, catégorie, libellé commun, `lane_labels`, `lanes`, ordre, archivage) | tout membre du groupe | idem |
| `player_eval_rounds` | une évaluation : joueur, lane, `visible_to_player`, note, auteur, date | le staff (analyste compris) ; le joueur, seulement les siennes marquées visibles, tant qu'il est membre | création par la gestion des essais. L'auteur est forcé à l'appelant. Note et lane : l'auteur seulement. La visibilité : l'auteur ou un gestionnaire du roster, qui sont aussi les seuls à supprimer. |
| `player_eval_scores` | notes 1 à 5 par clé de critère, note facultative | comme l'évaluation | **l'auteur seulement**, tant qu'il gère les essais |

Garde-fous :
- clés immuables ;
- plafonds sous verrou : 12 catégories et 60 critères par groupe, 2 000 évaluations par groupe, 80 notes par évaluation ;
- le joueur évalué doit être membre du groupe (`NOT_A_MEMBER`). Un appelant sans droit reçoit `FORBIDDEN` avant toute vérification, pour ne rien révéler ;
- pas de TRUNCATE, REFERENCES ni TRIGGER pour `authenticated` ;
- groupe, joueur et auteur ne changent jamais ;
- formats vérifiés : clés, lanes, libellés de 80 caractères au plus, notes de 500 et 1 000 caractères au plus ;
- Realtime sur les 4 tables.

- Rollback : `supabase/rollback/20261220100000_rollback.sql`.
- Test PGlite : `node scripts/test-team-eval.mjs <dossier pglite 0.3.16>` → **55 PASS, 0 FAIL** (rollback, puis migration
  appliquée à nouveau compris) → **70 PASS, 0 FAIL** après les corrections de la revue Cyber et les décisions du 12/12.
- Revue Cyber (12/12, `docs/AUDIT_SECURITE.md`) : go après TE-1. TE-1, TE-2 et TE-3 sont corrigés, et un gestionnaire autre que l'auteur ne change plus que la visibilité. Reste le go de l'utilisateur.

## Questions ouvertes

1. **Qui est évalué** : les titulaires seulement, ou aussi les subs ? La migration accepte tout membre du groupe, l'écran
   montre le roster entier de l'onglet Joueurs.
2. **Visibilité** : par évaluation, comme dans la maquette, ou un seul réglage par joueur (« ses évaluations sont
   visibles ») ?
3. **Noms du staff** : le joueur voit-il qui l'a noté, ou seulement « le staff » ? La maquette ne montre que « le staff ».
4. **Qui modifie la grille** : les mêmes que pour les essais (propriétaire, manager, head coach, assistant coach), ou
   seulement propriétaire et head coach ?
5. **Période de l'historique** : par mois (maquette) ou par évaluation ?
6. **Notes du staff** : le joueur voit-il la note écrite sur un critère d'une évaluation visible ? La maquette dit oui.
