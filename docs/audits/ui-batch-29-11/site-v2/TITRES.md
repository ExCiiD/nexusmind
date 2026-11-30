# Titre du site : 3 variantes (30/11)

Ces variantes suivent la décision du 30/11 (positionnement). Ascend sert à simplifier le travail post-game des tryharders : enregistrer, noter sa review et suivre sa progression au même endroit, au lieu de passer par plusieurs outils. Il donne aussi un cadre aux joueurs qui n'ont jamais fait de review. « Les trois moments » reste une feature, présentée plus bas dans la page (section « Une partie revue »).

**Le H1 du site n'est pas changé tant que l'utilisateur n'a pas choisi.** La phrase sous le titre et le reste de la page suivent déjà la nouvelle promesse.

Écrit avec le skill `copywriting`. Chaque ligne passe trois tests : on peut se la représenter, elle est vérifiable, et un concurrent ne pourrait pas l'écrire telle quelle. Aucune ligne n'affirme ce que l'app ne fait pas : enregistrement automatique, notes et tags dans la review, objectif de session coché après chaque partie, Mon plan, Statistiques, Labo d'erreurs.

## A. Le tout-en-un concret

- **Titre** : « Ta VOD, tes notes et ton suivi au même endroit. »
- **Sous-titre** : « Ascend enregistre chaque partie, te laisse annoter la vidéo et tient ton suivi de progression. Plus besoin d'un logiciel d'enregistrement, d'un bloc-notes et d'un tableur séparés. »
- EN : "Your VOD, your notes and your tracking in one place." / "Ascend records every game, lets you annotate the video and keeps your progress tracking. You no longer need separate recording software, a notepad and a spreadsheet."
- **Pour** : on voit tout de suite les trois outils remplacés, c'est le plus concret.
- **Contre** : le titre ne dit rien des novices ; c'est le sous-titre qui doit le porter. Il est aussi un peu long pour Big Shoulders (3 lignes à 375 px).

## B. Le post-game (recommandée)

- **Titre** : « Tout ton post-game, dans un seul outil. »
- **Sous-titre** : « Ascend enregistre tes parties, te guide dans ta review et tient ton suivi de progression. Si tu n'as jamais reviewé, il te donne un cadre : un objectif par session et les mêmes étapes après chaque partie. »
- EN : "Your whole post-game, in one tool." / "Ascend records your games, guides your review and keeps your progress tracking. If you have never reviewed, it gives you a framework: one objective per session and the same steps after every game."
- **Pour** :
  - « post-game » est le mot des tryharders pour ce travail, et c'est le mot de l'utilisateur ;
  - le titre est court (2 lignes à toutes les largeurs) ;
  - le sous-titre couvre les deux publics, le joueur qui fait déjà sa review et celui qui débute.
- **Contre** : le titre ne nomme pas les outils remplacés ; c'est le sous-titre qui le fait.

## C. Le cadre

- **Titre** : « Chaque game revue. Chaque objectif suivi. »
- **Sous-titre** : « Ascend enregistre, te guide dans ta review et tient ton suivi de progression au même endroit. Même sans jamais avoir fait de review, tu sais quoi travailler à la prochaine game. »
- EN : "Every game reviewed. Every objective tracked." / "Ascend records, guides your review and keeps your progress tracking in one place. Even if you have never reviewed, you know what to work on next game."
- **Pour** : c'est le plus « tryhard », il parle de discipline.
- **Contre** :
  - la structure en deux fragments parallèles se lit vite comme un slogan générique ;
  - « un seul outil », le cœur de la promesse, n'apparaît que dans le sous-titre.

## Recommandation

**B.** C'est la seule des trois variantes dont le titre porte le cœur de la décision du 30/11 : un seul outil pour tout le post-game. Elle reprend les mots de l'utilisateur. Le sous-titre ajoute le cadre pour les novices sans alourdir le titre.

Une fois le choix fait, quatre endroits changent : `hero.title` et `meta.ogTitle` dans `site/src/copy/fr.mjs` et `en.mjs`, puis l'image de partage, à refaire avec `npm run site:og`.

Le sous-titre en ligne aujourd'hui est une version neutre de B. Il convient aussi à A et à C.

**Choix de l'utilisateur (30/11) : B**, appliqué au H1, au sous-titre et au titre de partage en FR et en EN ; les images de partage sont refaites.
