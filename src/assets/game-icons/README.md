# Icônes de jeu (03/12/2026)

Icônes officielles de League of Legends, récupérées une seule fois sur CommunityDragon (miroir des fichiers du jeu) et
embarquées ici : aucune requête réseau, aucun changement de CSP. Propriété de Riot Games, utilisées selon la politique
« Legal Jibber Jabber » de Riot.

- `minimap/` : `raw.communitydragon.org/latest/game/assets/ux/minimap/icons/` (64×64, en couleur : baron, dragons par
  élément, elder, grubs, herald, Atakhan v/r, tour, inhibiteur, nexus).
- `scoreboard/` : `raw.communitydragon.org/latest/plugins/rcp-fe-lol-match-history/global/default/` (style tableau des
  scores : `-100` = équipe bleue, `-200` = équipe rouge, 144×144 ; tours 36×36 ; `kills`, `icon_gold`, `icon_minions`).
  `neutral-*.png` (80×80, gris) sont découpées dans la planche `right_icons_grub.png` : tour, inhibiteur, dragon,
  baron, herald, grubs, Atakhan.

Pour mettre à jour après un patch : retélécharger les mêmes noms, vérifier que ce sont des PNG, remplacer.

Ajout du 03/12 (lecture des wards et des waves sur la minimap) : `minimap/minimap_ward_*.png` (32×32 : jaune pleine,
jaune faible, jaune ennemie, pink alliée, pink ennemie, bleue) et `minimap/minionmapcircle.png` (8×8, point de sbire),
même dossier CommunityDragon `minimap/icons/`.
