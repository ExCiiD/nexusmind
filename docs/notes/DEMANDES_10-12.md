# Demandes de l'utilisateur du 10/12/2026 (avant la mise en production de la v2.0)

Texte d'origine, tel quel :

- ajouter "mes dispos" pour staffs egalement (coachs et manager).

- ajouter compresseur audio / reducteur de bruit aux micro des users lorsqu'ils enregistre (quelqu'un a dit qu'il s'entendait respirer quand il enregistrait sur ascend, mais pas sur medal)

- permettre modification de sessions dans l'historique (mettre une session soloauto en session d'équipe (pas organisé dans le planning, 4 joueurs de l'équipe ensemble en custom mais ascend a compté ça comme une session solo.auto), quand on la passe en session d'équipe il faut qu'elle apparaisse dans la liste session d'équipe et soit considéré comme tel (recuperer les stats etc..))

- demander fin de session si c'est une session d'equipe quand au moins 3 personne de l'équipe jouent ensemble pendant une session (détecter les teammates, si au moins 2 teammate fait partie du groupe ascend dans les game, demander au joueur lors de la session lancé automatiquement "vous jouez avec x coequipiers de votre equipe, est ce une session d'équipe non planifié ?", ensuite compter les sessions d'équipe non planifié dans les stats mais ajoute un filtre "compter les sessions d'équipe non planifie" car il y'a un possible manque de serieux car pas tout le monde present donc stats possiblement faussé si on melange avec les autres sessions sans filtre)

- montrer plus de stats collectives dans page stats collectives, on ne voit quasiment que des stats individuelles et pas assez des stats de l'équipe generales et moins détaillé (ex :le winrate par side, objectif le plus joué, endroit de la map où il y'a le plus d'activité en early game (heatmap),moyenne courbe de gold equipe etc..)
ajouter un nouvel onglet dedié aux stats de team pour toutes les games joué en team (flex,scrim,tournois), fusionner avec "fiches de sessions" (inclure les stats présenté dans fiche de session et supprimé onglet fiches de session)
il faut montrer les stats collective enregistré et calculé par ascend qui montre toutes les stats presenté dans une fiche de session vue d'équipe mais pour toutes les game joué ensemble (possible pour les flex/games de il y'a longtemps avant que user utilise ascend ou uniquement possible sur celles enregistré sur ascend ?, si non, faire 2 onglet a par)
[le probleme principal ici est que dans "objectifs" et "fiches de session" il n'y a que les stats des scrim/session consideré comme session d'équipe, et donc les flex joué avant installation de ascend ne nompte pas. pourtant il y'a un filtre "flex". les stats d'équipe sont contenu dans ces 2 onglets et dans onglet "stats", premier onglet qui apparait dans "stats collectives" il n'y a quasiment que des stats individuelles. ce qui donne la sensation du manque de stats collective, il faut donc non seulement ajouter "min du roster" et "joueurs" filtres dans tous les onglets de stats collective (si modifié dans un onglet modifie pour tous, donc dans fiche joueur, ça devrait montrer les stats du joueur qui a joué seulement dans les games filtré, pareil pour les ontre onglet) mais aussi ajouter la proposition de la premiere phrase (ajouts stats collective generale) dans l'onglet "stats" qui devrait etre renommé stats generales ou recap (trouve un nom d'onglet plus adapté)]

- courbe ecart d'or moyen (nous-eux) > renomme Ecart de gold, met là dans onglet stats generales et enleve la de objectifs.
à la place met :
winrate des games quand : 1er drake obtenu vs 1er drake concedé; soul obtenu vs soul concedé, héraut obtenu vs héraut concedé; grubs obtenu vs grubs concedé (winrate a 1, 2 et 3 grubs).
moyenne de gold obtenu après un nash; moyenne de gold obtenu après un ancestral
moyenne de gold obtenu après un echange nash vs ancestral et inversement.

- gérer les cas où un joueur joue plusieurs role dans l'équipe [generalement subs mais titulaires peuvent occasionnelement le faire] (exciid a joué top et supp, pouvoir choisir le role [role detecté joué en equipe uniquement, pas tous les roles] dans les stats a afficher [exciid supp : les stats sont filtré avec exciid supp, exciid top : les stats sont filtré avec exciid top, pas de filtre montre toutes les stats avec exciid aux 2 roles (ne change rien pour les autres joueurs, mais fausse les stats de exciid d'où la necessité du filtre)])

- rendre frise des parties interactives (cliquer sur un evenement de la frise devrait mener à un moment dans un enregistrement (pov youtube ou record ascend), et cliquer sur une partie doit mener à la fiche de la partie)

- problemes de chargement infini qui force à quitter l'app pour l'arreter (arrivé sur click bouton actualiser qui prend trop de temps à cancel)

- styliser les statistique (que des tableaux avec lignes de texte, c'est pas grave mais c'est partout pareil, il faut diversifié un peu)

- update page "aide" et la rendre plus visuelle (trop de texte uniquement,il faut un peu d'imges/interactions.), faire un tutoriel guidé sur l'app pour les premieres utilisations

- generateur de lien d'équipe (7 codes,crée et met automatiquement les 7 nouveau user dans un groupe, generateur est le owner du groupe pour garder un oeil sur les data en beta (donc 8 personnes dans le groupe), il pourra donner les droits owner à un membre du groupe pour qu'il puisse gérer le groupe.)

- bot discord annonce image carte : la carte doit faire toute l'image, là ça a donne un fond noir avec la carte qui fait moitié hauteur et moitié largeur de fond centré en haut au milieu. la carte doit prendre tout le fond(il ne doit pas y avoir de fond il faut juste la carte)

- ne pas afficher les invitations revoqué et les supprimer dans parametres.

## Répartition (Chief)

| Lot | Session |
|---|---|
| Stats collectives refondues (onglets, filtres partagés, rôle par joueur, stats d'équipe générales, objectifs, écart de gold, frise interactive, visuels variés) | « Stats collectives v2 » |
| Sessions d'équipe non planifiées (modifier une session de l'historique, détection des coéquipiers, filtre) | « Sessions d'équipe non planifiées » |
| Mes dispos staff, invitations révoquées, générateur de lien d'équipe | « Accès : dispos staff, invitations, lien d'équipe » |
| Micro : compresseur et réducteur de bruit ; chargement infini « Actualiser » | « Enregistreur audio et chargement infini » |
| Aide visuelle + tutoriel guidé | « Aide et tutoriel » |
| Bot Discord : carte plein cadre | « Tournois v2 » (session existante) |

- (ajout 10/12) ajouter option pour envoyer review externe au coach (peut etre lié à une tache, soit user complete la taches, soit il l'envoie directement à son coach et le coach peut voir la review directement sur ascend). peut faire la meme chose review de games perso mais remplacer enregistrement par url youtube et lecteur integré ytb dans la vue coach
