# Record player : refonte en direction A (29/11)

Décision du 29/11 : « modernise le recordplayer en gardant ses features ». La maquette est faite dans Penpot, sur la page « Refonte — direction », à la ligne y = 6800.

| PNG | Contenu |
|---|---|
| `record-player-1-lecture.png` | La page en lecture, avec la vidéo, le panneau à droite et la barre. |
| `record-player-2-chargement-progressif.png` | « Replay instantané » : la vidéo joue tout de suite, et les marqueurs arrivent au fur et à mesure qu'ils se chargent. |
| `record-player-3-modes-etats.png` | Le mode clip, la validation du clip, les pop-overs Erreur, Note et Repère, les raccourcis, la vitesse, le panneau, le clip en lecture, et tous les états. |

## Inventaire des fonctions actuelles, et où chacune se trouve dans la maquette

Sources lues : `src/pages/Record/RecordPlayerPage.tsx`, `src/components/Recording/VideoReviewPlayer.tsx`, `PlayerBarV2.tsx`, `PlayerFilterChips.tsx`, `NotePopover.tsx`, `ClipSaveDialog.tsx`, `RecordingMediaPanel.tsx`, `GameRecordingPanel.tsx`, `src/lib/playerLayers.ts`.

Les numéros 1, 2 et 3 désignent les PNG ci-dessus.

### Barre d'infos de la partie

- [x] Retour au Record Hub, ou à la page d'avant (1)
- [x] Champion, adversaire direct, victoire ou défaite, K/D/A, durée, date, file, source de l'enregistrement (1)
- [x] Nombre d'événements et bouton « Actualiser », avec le nombre de frames au survol (1, 3)
- [x] « Aucun marqueur · Actualiser », avec la raison de l'échec au survol (3)
- [x] Laning phase, qui ouvre le comparateur (1)
- [x] « Erreurs (n) », qui lance la détection auto des erreurs sans créer de doublon (1, 3)
- [x] Délier l'enregistrement de la partie (1)
- [x] Lien YouTube, quand la vidéo en a un (3, onglet Partager)
- [x] Review, en bouton principal (1)
- [x] « Lier à une partie » pour un enregistrement sans partie (3)

### Barre de lecture

- [x] Moment précédent et moment suivant (1)
- [x] −10 s et +10 s (1)
- [x] Lecture et pause (1, 2)
- [x] Temps courant sur durée totale (1)
- [x] Volume et coupure du son (1)
- [x] Vitesse de 0,25× à 2× (1, 3)
- [x] Clip (C), Erreur (E), Note (N) (1)
- [x] Masquer la barre (H) (1)
- [x] Position du panneau, à droite, à gauche ou masqué (1, 3)
- [x] Plein écran (1)

### Timeline

- [x] Rangée « Toi » : notes, micro-review, erreurs avec leur gravité en glyphes `?!` `?` `??`, morts (1)
- [x] Rangée « Partie » : kills, drakes, héraut, Nashor, larves, tours, inhibiteurs (1)
- [x] Les marqueurs à moins de 26 px fusionnent en une pastille de 2 glyphes au plus, avec un compteur (1)
- [x] Fenêtre de micro-review en surbrillance ; hors de la fenêtre, les marqueurs passent à 32 % (1)
- [x] Clic sur un marqueur pour aller à ce moment ; temps et détail au survol (comportement inchangé)
- [x] Zoom de la timeline 1×, 2×, 5×, 10× avec + et − (3)
- [x] Filtres : périmètre Les miens, Tous ou Objectifs ; une pastille par type d'événement avec son nombre ; Notes, Micro-review, Auto. Le choix est gardé pour toutes les parties (1)
- [x] Regroupement des événements proches, sur 25 s (comportement inchangé)

### Panneau latéral

- [x] Sections Notes, Erreurs et Repères avec leur nombre ; on choisit les sections affichées (1, 3)
- [x] Liste des erreurs avec le temps, le glyphe de gravité, le tag, et l'origine auto ou toi ; clic pour y aller (1)
- [x] Modifier une note au clic, supprimer une note, une erreur ou un repère (comportement inchangé, sur la ligne)
- [x] Masquer ou afficher les erreurs détectées auto (1, pastille Auto)

### Saisie

- [x] Taguer une erreur (E ou X) : recherche de tag, gravité moyenne `?!`, grave `?` ou fatale `??` (vocabulaire unique : DIRECTION.md § V1 ; valeurs stockées 1, 2, 3 inchangées), note facultative (3)
- [x] Prise de note (N) : texte, tag, Entrée pour enregistrer, Maj+Entrée pour une nouvelle ligne, Échap pour fermer (3)
- [x] Repère libre (B), même sans partie liée, avec un libellé facultatif (3)

### Clips et partage

- [x] Mode clip : poignées Début et Fin, durée affichée, aperçu en boucle, Entrée pour valider, Échap ou C pour annuler (3)
- [x] Validation du clip : titre, Sauvegarder dans Mes clips, Discord, lien temporaire, YouTube avec l'avertissement sur les 15 min (3)
- [x] Onglet Clips : liste des clips, lecture, suppression, « + Nouveau clip » (1)
- [x] Clip en lecture : bandeau avec « Partie complète », sans événements, erreurs ni repères (3)
- [x] Onglet Partager : envoi sur YouTube en non répertorié, progression, copier et ouvrir le lien (3)

### Raccourcis (inchangés, 3)

- [x] Espace et K : lecture et pause
- [x] ← et → : ±5 s
- [x] J et L : ±10 s
- [x] [ et ] : ±1 s
- [x] , et . : vitesse moins et plus
- [x] + et − : zoom de la timeline
- [x] M : son
- [x] F : plein écran
- [x] E et X : erreur
- [x] N : note
- [x] B : repère
- [x] C : clip
- [x] H : masquer la barre
- [x] P : afficher / masquer le panneau ; Maj+P : changer de côté (DECISIONS 29/11, revue R-1)

### États (3)

- [x] Chargement de l'enregistrement
- [x] Enregistrement introuvable
- [x] Aucun fichier vidéo : chercher l'enregistrement, lier un fichier local, ajouter un lien YouTube
- [x] Lien YouTube seulement : la vidéo YouTube s'affiche à la place du lecteur
- [x] Fichier vidéo introuvable
- [x] Finalisation de la vidéo en cours
- [x] Panneau Enregistrement de la Review : Délier, Supprimer la vidéo avec confirmation, Supprimer la review

### Sans interface visible, gardés tels quels

- [x] Lien depuis Laning phase vers un temps de jeu précis
- [x] Temps de lecture compté pour la review partielle (60 s)
- [x] Plein écran sans masquage automatique (DECISIONS 21/11) : la barre reste sous la vidéo, H la masque, une flèche la ramène quand la souris bouge. Lecteur épuré : H + P (barre et panneau masqués), listé dans la fiche des raccourcis

## Chargement progressif (2)

La vidéo joue tout de suite. Les marqueurs arrivent dans cet ordre :

1. Notes et micro-review, qui sont locales.
2. Événements de la partie.
3. Erreurs détectées.

Une ligne d'état au-dessus de la timeline dit ce qui est prêt : « Vidéo prête · notes et micro-review ✓ · 214 événements ✓ · erreurs en cours… ». Pendant ce temps :

- la rangée « Toi » affiche « Erreurs détectées : analyse en cours… » ;
- le panneau montre des lignes vides ;
- la pastille Auto et le bouton Erreurs affichent « … ».

L'ordre d'arrivée est une hypothèse. Il faut l'aligner sur le lot back-replay-instant, qui n'a pas encore de contrat dans `docs/contracts/`.

## Vérification du code (Front, 29/11)

Codé dans `RecordPlayerPage.tsx`, `VideoReviewPlayer.tsx`, `PlayerBarV2.tsx`, `PlayerFilterChips.tsx`, `RecordSidePanel.tsx` (nouveau), `annotation.ts` (nouveau), `NotePopover.tsx`, `ClipSaveDialog.tsx`, `GameRecordingPanel.tsx`. Textes FR et EN sous `recordPlayer.*`. Rien n'est commité.

Chaque ligne a été vérifiée dans le harnais (`#/record/rec-kaisa`, mocks `.harness/recordPlayerMock.ts`), par le script `.harness/recordplayercheck.mjs` : **86 vérifications sur 86 passent**. Captures FR et EN : `docs/audits/ui-batch-29-11/record-player/` (script `.harness/recordplayershot.mjs`). L'app Electron elle-même n'a pas été lancée.

| Partie de l'inventaire | État dans le code |
|---|---|
| Barre d'infos (10 lignes) | ✓ Toutes. « Erreurs… » pendant l'analyse ; « Aucun marqueur · Actualiser » en rouge avec la raison au survol ; « Lier à une partie » sur un enregistrement sans partie ; YouTube dans l'en-tête quand la vidéo a un lien. |
| Barre de lecture (10 lignes) | ✓ Toutes. −10 / +10 en texte, vitesse en menu (0,25× à 2×), « Barre » et « Panneau ▸ / ◂ Panneau / Panneau » en boutons texte. |
| Timeline (8 lignes) | ✓ Toutes. Rangée Toi : glyphes `?!` `?` `??` (gravité max de la pastille), crayon pour les notes, cible pour la micro-review, crâne pour les morts. Rangée Partie : `×` pour les kills, Dr / He / Na (Ba en EN) / La (Gr en EN) / To / In. **Le zoom marche maintenant sur ce lecteur** (+ et −, et les boutons « Zoom 1× »), il ne faisait rien avant dans la barre v2. |
| Panneau latéral (4 lignes) | ✓ Avec une différence : les sections sont des **onglets** (un à la fois, comme la maquette 1) au lieu de sections empilées ; l'onglet choisi est gardé. Le pop-over ouvert (E, B, N) affiche son onglet. |
| Saisie (3 lignes) | ✓ Toutes. **Le repère (B) marche à nouveau sur ce lecteur** : son pop-over n'était pas affiché dans la barre v2. |
| Clips et partage (5 lignes) | ✓ Toutes. Bouton « ↻ Aperçu » ajouté au mode clip (relance la boucle depuis le début). La boîte « Valider le clip » garde son déroulé en deux temps (Sauvegarder, puis Partager : Discord, lien temporaire, YouTube). |
| Raccourcis (14 lignes) | ✓ Tous, plus une fiche des raccourcis (bouton clavier en bas à droite). **P marche à nouveau** sur ce lecteur (droite → gauche → masqué). |
| États (7 lignes) | ✓ Tous. Le chargement, l'introuvable, l'absence de vidéo (3 actions), YouTube seul, le fichier introuvable, la finalisation et le panneau Enregistrement de la Review (Délier, Supprimer la vidéo avec confirmation, Supprimer la review). |
| Sans interface visible (3 lignes) | ✓ Inchangés : lien depuis Laning phase, temps de lecture de la review partielle. Plein écran : pas de masquage automatique, règle du 21/11 confirmée par le Chief le 29/11. |
| Chargement progressif | ✓ Ligne d'état, « Erreurs détectées : analyse en cours… », lignes vides dans le panneau, pastille Auto et bouton Erreurs à « … ». Les données sont rechargées à `game:updated` et `game:analysis-ready` (stade `mistakes`). L'attente s'affiche pendant les 6 min après la fin de la partie, comme la micro-review. La page suit aussi la finalisation (`recording:is-finalizing`, `recording:ready`). Même état progressif dans le lecteur de la Review. |

**Pas fait ici** (hors de ce lot) : la police Sofia Sans et les thèmes Noir / Marine / Forêt. Ils ne sont pas encore dans l'app : les tokens et les fichiers de police sont un lot global (Graphic + Front). Le lecteur utilise déjà les tokens du thème, il suivra donc ce lot sans changement.

### Interactions demandées par le Chief (29/11)

Script `.harness/recordplayerinteractions.mjs` : **61 sur 61 OK** dans le harnais (Edge, 1440×900). Couvert : plein écran (F, la barre reste et la vidéo se redimensionne, flèche au mouvement, Échap et F quittent), lecteur épuré (H + P), panneau (P droite / gauche / masqué, gardé après rechargement), clip (poignées, aperçu, Entrée, Échap ou C, Mes clips, Partager, avertissement des 15 min), pop-overs (position, pause, focus, Échap, pas de raccourci pendant la saisie), vitesse et volume gardés (clip, rechargement), pas de saut de mise en page à l'arrivée des erreurs.

Corrigé pendant ce passage :
- Enregistrer un clip rechargeait toute la page, ce qui démontait le lecteur et fermait l'étape Partager. Discord, le lien temporaire et YouTube étaient donc inatteignables depuis cette page.
- Le panneau latéral poussait la barre vers le bas quand ses lignes arrivaient.
- Échap ne fermait pas les pop-overs Erreur et Repère.
- Les raccourcis se déclenchaient dans les boîtes de dialogue.
- Vitesse, volume et position du panneau n'étaient pas gardés.

### Revue UI/UX du 29/11 (R-1 à R-12, sauf R-9)

Corrigés, et vérifiés par `.harness/recordplayerinteractions.mjs` (85/85), par `.harness/recordplayercheck.mjs` (87/87) et par le script de la revue `docs/audits/ui-review-29-11/_scripts/player-review.mjs` relancé.
- **R-1** : P masque ou réaffiche le panneau (du dernier côté utilisé), Maj+P change de côté. Le bouton « Panneau » réaffiche, puis change de côté. H + P donne la vidéo seule.
- **R-2** : les onglets seuls sont dans les tablists, avec `aria-controls` et `aria-labelledby`, ← → et un seul arrêt de Tab. Un clic de souris ne leur laisse pas le focus, donc ← → reculent et avancent toujours.
- **R-3** : erreurs auto visibles par défaut (`DEFAULT_LAYERS` et `DEFAULT_PLAYER_FILTERS`). Un réglage déjà enregistré n'est pas touché.
- **R-4** : sous 1440 px, Événements, Laning phase et Délier passent dans « ⋯ ». Les filtres tiennent sur une ligne qui défile, et le panneau fait 248 px. En 1280×800, la vidéo fait 716×403 avec le panneau (bornée par la largeur en 16:9) et 976×448 sans.
- **R-5** : la fiche des raccourcis se ferme avec Échap et rend le focus. Elle liste aussi I / O, Entrée / Échap du clip, Maj+P et Maj+Entrée.
- **R-6** : pas de bulle « Session lancée » sur le lecteur.
- **R-7** : en mode clip, la barre garde sa hauteur. Les drapeaux prennent la zone des marqueurs, et le bloc du clip prend la place des filtres.
- **R-8** : ← → déplacent la poignée qui a le focus de 1 s, Maj+← → de 5 s.
- **R-10** : les raccourcis marchent avec Verr. Maj et Maj.
- **R-11** : × de 24 px, « Aucun tag trouvé », exemple dans le titre du clip, une seule mention « en cours ».
- **R-12** : la barre revient à la sortie du plein écran.
- **Mouvement** : la flèche passe à 200 / 150 ms, l'agrandissement des marqueurs n'a lieu qu'avec un vrai survol, la progression YouTube anime sa largeur et non `all`, et Clip / Erreur / Note ont un retour à la pression.
- **R-9** attend le thème Noir.
