# Icônes Riot partout (03/12)

Captures à 1440 × 900, avant / après : `before-*.png` / `after-*.png` (fiche de stats d'une partie, lecteur de replay,
fiche joueur › Objectifs, Analyste › Objectifs). Scroll identique avant et après (313 / 57 / 0 / 656 px : pages longues
déjà défilantes, inchangées).

Preuve : `node .harness/_iconaudit.mjs` liste chaque icône lucide qui pourrait figurer un objet du jeu, chaque nom
d'objectif rendu en texte et chaque marqueur dessiné. Tout ce qui reste est dans les exceptions ci-dessous.

## Remplacé par GameIcon (PNG Riot, src/assets/game-icons)

- Stats d'une partie (DetailedStatsPage) : en-têtes Laning (sbires), Économie (or), Combat et KDA (kills), Objectifs
  (Nashor) ; lignes plaques, inhibiteurs, première tour, dégâts aux structures (tour), dégâts aux monstres épiques (drake).
- Moyennes et progression (StatsLandingPage) : mêmes lignes, icône devant le libellé.
- Lane phase (LanePhasePage) : tuiles CS (sbires), Gold, Solo K/D et KP (kills), Plates et dégâts aux objectifs (tour) ;
  marqueurs de la frise : kill (kills), plaque prise / perdue (tour rouge / bleue). Mort : crâne de l'app.
- Lecteur de replay : marqueurs de la barre (« Dr », « He », « To », « Na », « × » → icônes), puces de filtre (icône,
  nom en infobulle), glyphes kill (kills) et plaque (tour).
- Fiche joueur : puce de filtre d'objectif, événements (drake de son élément, tour de l'équipe), « Aucun pris : » + icônes,
  exemples de crossmap (icône rouge « cédé »), ressources du crossmap (tours, plaques, kills).
- Stats collectives : lignes « Préparation des … », plaques, first blood.
- Analyste › Objectifs : first blood (kills, anneau or / rouge) à la place de l'étoile dessinée et de la goutte.
- Synergie (fiche joueur d'équipe) : KDA (kills), CS (sbires), Gold (or).
- MicroReview MiniMap : tours (bleues / rouges) et fosses (Nashor, drake) en images au lieu de carrés et ronds
  (composant non monté aujourd'hui, mis à jour quand même).

## Exceptions justifiées (restent telles quelles)

- Morts (crâne) et assists (poignée de main) : Riot n'a pas d'icône pour eux dans le jeu d'icônes.
- Swords / Shield / Crown / Building2 / Bug de navigation et d'états vides : session, draft, match « vs », espace
  d'équipe, organisation, badges de gamification, priorité de draft, signalement de bug. Ce ne sont pas des objets du jeu.
- Dégâts (épée rose), dégâts subis (bouclier), XP (étoile), dégâts (flamme), vision (œil) : aucune icône Riot.
- Légendes (Analyste › Objectifs « Drake, Elder… », « Drakes par type ») : le mot reste, c'est une légende.
- Colonnes K / D / A / CS / KP / VS du tableau de Stats collectives : abréviations de colonnes standard ; remplacer K
  seul par une icône rendrait D et A incohérents.
- Repli texte quand un type n'a pas d'icône (first blood dans les timings, objectif inconnu).
- Placeholder d'exemple de TimelineNoteInput (« … avant le timer du Drake ») : texte d'exemple, pas une icône.

## Zéro scroll (03/12, suite)

`fit-*.png` (1440 × 900) : 0 px de scroll à 1024, 1440 et 1920 sur chaque vue.
- Stats d'une partie : une ligne d'en-tête, 3 onglets de deux cartes (`?tab=laning|combat|vision`).
- Replay : la vidéo laisse la place à la rangée « Clips / Partager » ; la liste des clips et le partage s'ouvrent par-dessus.
- Analyste › Objectifs : 6 tuiles sur une ligne dès 1024, sous-onglets Écart d'or / Frise / Timings, frise paginée à la
  hauteur de la fenêtre (une ligne par partie).
- Progression › Comparer deux bilans : libellés traduits (`statsAvg.rows.*`).

## À signaler

- StatsLandingPage, tableau de progression : libellés écrits en anglais en dur (« Turret Plates @15 », « Inhibitors »…),
  hors i18n. Les icônes y sont ; la traduction est une tâche à part.
