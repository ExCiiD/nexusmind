# Tournois v2 : demande de l'utilisateur (05/12/2026)

Suite du Lot 26 (`DEMANDE_TOURNOIS_04-12.md`, `RAPPORT_TOURNOIS_04-12.md`). Captures : pop-up « Nouveau créneau » (Tournoi → Régulier / One-shot / « + Nouveau tournoi régulier ») et dialogue « Nouveau tournoi régulier ».

## Ce que l'utilisateur demande (ses mots, regroupés)

1. « si aucun tournoi régulier n'a été enregistré, le bouton "créer un nouveau tournoi régulier" ne devrait pas apparaître »
2. « pourquoi il n'y a pas de pop-up pour one-shot ? » — cause : dans `TournamentFields.tsx`, « One-shot » n'ouvre le dialogue que si un nom est déjà tapé (`draft.typed.trim()`). Sans nom, rien ne s'ouvre.
3. « cliquer sur "tournoi" s'il n'y en a jamais eu, ou s'il n'y en a aucun d'actif, doit ouvrir le paramétrage de tournoi » : type (régulier ou one-shot, puis poules ou élimination directe, etc.), nombre d'équipes, nombre de games…
4. « il devrait donc y avoir que "nouveau tournoi" ou "match de tournoi en cours" et non pas régulier ou one-shot » : le choix régulier / one-shot quitte le pop-up du créneau et passe dans le paramétrage.
5. **Tournoi régulier créé sans date de match** : seulement la durée (du / au). Le reste est complété plus tard. Il est sauvegardé, et le staff modifie ensuite le tournoi en cours (OP.GG, format des games, etc.).
6. **Nombre d'équipes impair** possible.
7. **Plusieurs formats de games dans un même tournoi** : poules en BO1, play-offs en BO3, finale en BO5, etc.
8. **Lire les brackets de sites externes** (Toornament, « ouat », etc.) pour que le staff n'ait pas à les saisir à la main.
9. **Nouvel onglet « Tournois »** dans la page Management :
   - liste des tournois actifs ;
   - « créer un nouveau tournoi » (dans le Planning) ;
   - accès aux poules et aux brackets de chaque tournoi.

## Ce que ça change (lecture du Chief)

- **Pop-up du créneau, type « Tournoi » :**
  - s'il n'y a aucun tournoi actif, le clic ouvre directement le paramétrage ;
  - sinon, deux choix : chaque « match du tournoi en cours » (un par tournoi actif), ou « Nouveau tournoi », qui ouvre le paramétrage.
  - Plus de boutons Régulier / One-shot, ni de « + Nouveau tournoi régulier ».
- **Paramétrage, un seul dialogue :**
  - champs requis : nom, durée (du / au), type (régulier ou one-shot) ;
  - le reste est facultatif, « à compléter plus tard » : format, nombre d'équipes, BO par phase, rappel, OP.GG.
- **Données :**
  - un tournoi à l'état brouillon : `format` peut rester null ; un régulier n'exige plus le rappel ni les games par semaine ;
  - un BO par phase (poules, bracket, demi-finales, finale…) au lieu d'un seul `default_bo` ;
  - un nombre d'équipes réel (impair possible), en plus de la taille du bracket : les byes sont calculés.
- **Import de bracket :**
  - Toornament a une API de lecture publique (viewer v2, clé `X-Api-Key` à créer sur developer.toornament.com) ;
  - « ouat » reste à identifier : question posée à l'utilisateur ;
  - l'import doit être en lecture seule, passer par un proxy, et ne jamais embarquer la clé dans l'app.
- **Onglet Management › Tournois :**
  - liste des tournois actifs, puis des tournois passés ;
  - ouvrir un tournoi : la fenêtre existante (`TournamentWindow`), avec les poules et le bracket ;
  - modifier un tournoi en cours ;
  - « Nouveau tournoi ».
