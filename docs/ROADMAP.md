# Roadmap de l'utilisateur (12/12/2026, appelée à évoluer)

> Reçue le 12/12 dans la session Chief. Reprise fidèlement, en résumé structuré. Coûts et capacité :
> `prod/BILAN_CAPACITE_COUTS_12-12.md`.

**Objectif :** un écosystème complet autour de l'esport amateur sur League of Legends.

**Paiement :** il faut un système de paiement qui couvre les coûts du backend des nouvelles fonctions. Les structures et les
utilisateurs concernés paient, pour garder un serveur fluide, avec une marge minimale. L'utilisateur le fait par passion :
- au minimum **500 € par mois dans sa poche** ;
- **2 000 € par mois en comptant taxes et impôts** si ça marche très bien ;
- des prix **très abordables**, pour que le maximum de joueurs y ait accès, infrastructure comprise.

## 1. Plateforme web complète LoL

- **Coaching coach-élève.** Constat : beaucoup de coachs n'ont pas de cadre et travaillent sur Google Docs.
  - Groupes spéciaux coach-élèves, sans lien direct avec les fonctions d'équipe.
  - Le coach suit la progression de l'élève en temps réel : planning, plan de développement, stats, reviews de l'élève, notes et
    reviews du coach.
  - **Objectifs mesurables** attribués dans l'app, par exemple 8 CS/min. Le coach suit l'évolution partie par partie ou semaine
    par semaine (semaine 1 : 6,8, semaine 2 : 7,3…), avec les notes de l'élève sur cet objectif (« j'ai trop fight, j'ai raté
    trop de last hits… »).
- **Annonces de coaching et recherche de coach.**
  - La carte d'annonce propose le paiement sur la plateforme. Après paiement, le coach invite l'élève, ou l'élève rejoint le
    groupe du coach.
  - Paliers : individuel 1:1 (premium, plus cher) ; groupé (standard, moins cher, avec un 1:1 limité, du live coaching ou un 1:1
    court pendant les sessions de groupe).
  - La plateforme prend une part du paiement, à déterminer.
- **1.2 Structures.** Constat : beaucoup de structures n'ont ni site ni outil, et passent seulement par Discord.
  - Ascend devient une plateforme de management de structure : plusieurs groupes sous une structure.
  - Interactions entre groupes : recherche de scrims, inhouses et tournois internes.
- **1.3 Interactions entre toutes les structures et tous les groupes de la plateforme.**
  - Tournois entre structures ; inhouses ouverts à tous ou à certaines structures.
  - **Réglages d'accès** : réservé à certaines structures, à un rang moyen de groupe ou de joueur, ouvert à tous, limite d'entrées.
- **Mercato, fonction phare.**
  - Fiche joueur publique si la structure ou le joueur l'ouvre : bannière avec cadre, stats individuelles et d'équipe qui mettent
    le joueur en valeur.
  - Le joueur change de groupe en gardant l'**historique** de ses stats et performances par groupe, avec une moyenne globale.
  - Une « blueprint » précise de ce qui est montré sur la fiche publique.
  - Le joueur passe sa fiche en « locked » ou « LFT ». La page mercato met en avant les meilleures fiches publiques, avec un
    filtre LFT.
  - Classement des joueurs les plus efficaces en équipe : palmarès (tournois, inhouses) et stats (KDA, CS/min, KP%, part de
    dégâts, part de dégâts encaissés, écarts de gold et d'xp à 15 min…).
- **1.4** Bot Discord mis à niveau pour suivre ces fonctions.
- **1.5** **Vouchs** pour le mercato : anciens coéquipiers, staff, coachs et propriétaires d'équipe. La fiche montre qui a vouch
  et combien. Les plus vouchés sont mis en avant.
- **1.6** **Matchmaking de scrims** par jour et par heure.
- **1.7** Tournois et inhouses avec **salle des trophées et palmarès**. Les créateurs posent des trophées, médailles ou tags
  (top X à top X, participant).
- **1.8** **Récompenses automatiques** des tournois organisés dans Ascend :
  - carte **MVP stats** : finaliste au minimum, meilleures stats sur toutes les games du tournoi ;
  - carte **MVP vote** : finaliste au minimum, le plus de votes des participants ;
  - carte **vainqueur** : équipe et joueurs ;
  - carte **« pépite du tournoi »** : vote, sans condition de place.

*(build en bêta)*

**Web app** : rendre la majorité des fonctions du desktop disponible sur la web app. Le desktop complète quand une fonction est
trop lourde pour le web.

## 2. Bot Discord : récap hebdomadaire

Un message par semaine :
- **MVP** : carte du lobby avec cadre et résumé des stats (KDA, KP, part de dégâts, part de dégâts encaissés et/ou part des
  soins, efficacité dégâts/gold) ;
- **Grinder** : carte, nombre de SoloQ, LP gagnés ;
- **Addicted** : carte, nombre de SoloQ ;
- carte spéciale si un joueur cumule 2 ou 3 catégories ;
- **résultats des sessions** : nombre de sessions, victoires et défaites, % d'objectifs atteints ;
- message de l'owner, du coach ou du manager, avec leur accord avant publication.

## 3. Transcription audio

Rapide et précise, plusieurs voix, robuste à la musique. Résumé simple et précis (axes principaux, conclusion) **sans IA, sans
consommation de tokens**.

## 4. Annonces LFT publiques

Sur le site, sans connexion, avec des liens op.gg une fois la clé de production obtenue. Design à peaufiner.

## 5. Tempo calculator

- **Mesures**, en moyenne sur plusieurs games : temps passé dans la river, dans la jungle ennemie, hors de sa lane, sur une autre
  lane que la sienne.
- **Dead tempo** : temps où le joueur ne fait rien activement, sans prendre d'xp ni de gold et sans combattre.
- **Silent tempo** : temps où il ne prend pas de ressource mais prépare un événement (flank, vision, retour en lane). Le moteur
  doit le distinguer du dead tempo.
- Une fois le dead tempo défini mathématiquement dans le moteur, un **dead tempo calculator** dans les stats :
  - il compte le temps total sans rien faire, activement ou passivement (par exemple immobile alors qu'une ward est posée, ou
    caché dans un bush alors que des camps sont disponibles) ;
  - il vérifie si ce temps a été suivi d'une récompense peu après : objectif, kill, assist, plate, ward posée ou détruite.

## 6. Import de .rofl extérieurs

- Fiche de session pour des games qui ne sont pas celles d'utilisateurs (pros, tournois amateurs).
- Exports CSV et PDF.
- Ordre G1, G2, G3 en cas d'import multiple.
- Fonction indépendante des groupes.

## 7. Extension navigateur

Naviguer dans les vidéos YouTube des POV des coéquipiers depuis l'app. Par exemple, le bouton « revoir » d'une fiche qui
n'appartient pas au joueur ouvre YouTube au timestamp précis.
