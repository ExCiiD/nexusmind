# Lot 26 · Tournois et salle des trophées (demande utilisateur, 04/12/2026)

Source unique pour Back, Graphic, Front et Cyber. Exemple de bracket fourni par l'utilisateur :
[lot26-bracket-exemple.webp](lot26-bracket-exemple.webp) (double élimination : bracket supérieur quarts → demi → finale,
bracket inférieur tour 1 → quarts → demi → finale, grande finale).

## 1. Planning : « Officiel » devient « Tournoi »

Formulaire d'un tournoi :
- **Nom du tournoi**, avec « le sauvegarder ou pas » ; un nom sauvegardé est proposé aux prochaines échéances.
- **Type de tournoi : régulier ou one-shot.**

### 1.1 Tournoi régulier

- Un match par semaine en BO3 ou BO5 (« 1 games bo3 ou bo5 »). Il peut y avoir **plusieurs** tournois réguliers.
- Bouton **« Nouveau tournoi régulier »** : durée du tournoi (de [date] à [date]) et nombre de games par semaine, pour les
  rappels.
- **Rappel hebdomadaire au manager référent** : « Match de [nom du tournoi] cette semaine ? ». Oui → ouvre le formulaire de
  l'événement ; non → rien n'est ajouté cette semaine. Le manager référent choisit et modifie le **jour du rappel**. Si
  l'événement du tournoi est déjà dans le Planning cette semaine, pas de rappel.
- **Type de match** (menu) : phase de poule, 64e, 32e, 16e, 8e, quarts, demi, finale ; **winner ou loser bracket** pour tous
  sauf la phase de poule.
- **Résultat calculé** à partir des games gagnées du BO1 / BO3 / BO5. S'il ne peut pas être déterminé : demander « La game de
  tournoi a-t-elle été gagnée ? » au responsable de la session (à la fin de la session ou le lendemain), puis au manager si
  le responsable n'a pas répondu.
- **Progression pré-remplie** à partir de la fin des poules, quand le manager choisit 64e … finale :
  - victoire en quarts du loser bracket → demi du loser bracket ; … victoire en finale du loser bracket → finale du tournoi ;
  - même chose dans le winner bracket ; une défaite dans le winner bracket fait descendre dans le loser bracket (ex. défaite
    en demi du winner bracket → quarts du loser bracket) ;
  - d'autres formats de bracket existent : **demander le type de bracket au manager** ;
  - le manager peut toujours modifier lui-même ; le pré-remplissage ne sert qu'à éviter les erreurs.

### 1.2 Tournoi one-shot (un jour, ou moins d'une semaine)

- Nom du tournoi.
- Type : **élimination directe** ou **phase de poule + bracket** (type de bracket).
- **OP.GG de toutes les équipes du tournoi** avec le rôle de chaque joueur, par équipe : carrousel avec flèches gauche / droite
  dans la boîte « Équipe adverse ».
- **Horaires de jeu** (sur plusieurs jours d'une semaine, ou un seul gros bloc) et **personnes concernées**.
- Bouton **« L'organisation des games plus tard »** : organiser ensuite le tournoi plus précisément (quand jouer, à quelle heure,
  contre qui).

## 2. Salle des trophées

- Nouvel onglet **« Salle des trophées »** dans le Lobby d'équipe (demande explicite : exception à la décision du 04/12
  « Le Lobby ne change pas »). Résultats des tournois de l'équipe : logo / image du tournoi, son nom dessous, et dessous le
  classement :
  - **top 1** : trophée (un asset pour le régulier, un pour le one-shot), avec un **filtre de couleur** qui prend la nuance du
    logo / de l'image du tournoi ;
  - **top 2 et top 3** : médailles (régulier et one-shot) ;
  - au-delà : tag **« Top [x] »**.
- Les joueurs qui ont joué au moins une game d'un tournoi gardent la récompense dans leur **palmarès personnel**. Ceux qui n'ont
  pas joué toutes les games la gardent avec une **opacité plus forte** (plus ou moins transparente selon le nombre de games
  jouées) : ils ont joué en sub.
- Onglet **« Salle des trophées perso »** dans le profil.
- Au dos des cartes du Lobby : bouton **« Palmarès »** qui ouvre une grande fenêtre avec tous les trophées, médailles et
  classements du joueur.

## 3. Règles qui s'appliquent

Maquette Graphic validée par l'utilisateur avant Front ; rapport Back avant code ; Cyber relit migration, RLS et RPC ; rien en
prod ni commit sans go. Pas de vide, pas de scroll de page (1024 / 1440 / 1920), pas de courbe décorative, « tu », jargon LoL
en anglais. Assets trophées / médailles dessinés par Graphic (aucun téléchargement).
