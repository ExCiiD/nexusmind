# Brouillon : politique de confidentialité, Labo d'équipe et détection par les coéquipiers (11/12/2026)

À valider par l'utilisateur et la revue Cyber avant de toucher `src/legal/privacy.fr.md` / `privacy.en.md` et les pages du site (`site/src/legal/confidentialite.html`) : version 0.6 → 0.7, à annoncer dans l'app (changement important). Ce n'est pas un avis juridique.

Décision : DECISIONS 10/12 « Labo d'équipe : tout le roster ». Migration : `supabase/migrations/20261211120000_team_lab_peer_detection.sql` (écrite, non appliquée).

## Constat

La politique 0.6 ne parle pas encore du Labo d'équipe (05/12), ni de ce qui part de l'app pour lui. La détection par les coéquipiers est nouvelle : **l'app d'un joueur traite des données d'un autre joueur** (ses erreurs détectées dans une partie jouée ensemble) et les envoie au groupe. Ce joueur a un compte Ascend (les invités sans compte ne sont jamais concernés), est membre du roster, partage ses reviews avec le groupe, et peut refuser.

Base légale proposée pour la détection par les coéquipiers : l'intérêt légitime de l'équipe à travailler ses erreurs collectives (article 6.1.f), avec un droit d'opposition simple et immédiat (article 21 : l'interrupteur dans Paramètres, qui efface tout). Le reste du Labo (vos propres erreurs, envoyées par votre app) relève de l'exécution du service (6.1.b), comme les autres données de coaching.

## Texte proposé (§ 3, liste « Ce que nous traitons », après « Sessions d'équipe »)

- **Labo d'équipe : vos erreurs dans les parties jouées à au moins 5 joueurs du roster (type d'erreur, minute, gravité, coût en gold estimé), votre champion, votre rôle et le résultat** — quand : Si vous êtes titulaire ou remplaçant d'une équipe et que vous partagez vos reviews avec elle — pourquoi : Travailler les erreurs collectives de l'équipe. Ces lignes viennent de votre app Ascend, ou de l'app d'un coéquipier qui a joué la partie avec vous : son app détecte alors vos erreurs **automatiques** à partir des données de la partie que fournit Riot Games (jamais vos notes, jamais de vidéo), et chacune est marquée dans le Labo comme détectée par un coéquipier. Vous les voyez dans le Labo, vous pouvez corriger leur gravité ou les retirer, et vous pouvez refuser cette détection dans Paramètres › Confidentialité : tout ce qui avait été détecté pour vous est alors effacé. Si votre propre app envoie la partie, c'est sa version qui compte.

## Texte proposé (§ 3, après « Base légale »)

Pour les erreurs que l'app d'un coéquipier détecte pour vous dans le Labo d'équipe, la base légale est l'intérêt légitime de l'équipe à travailler ses erreurs collectives (article 6.1.f du RGPD). Vous pouvez vous y opposer à tout moment, sans justification, par l'interrupteur « Mes coéquipiers peuvent détecter mes erreurs » (Paramètres › Confidentialité) : l'effet est immédiat et efface ces détections.

## Correction demandée par Cyber (§ 5, ligne « Vos coéquipiers »)

La ligne actuelle dit « jamais vos reviews personnelles », ce qui ne tient plus pour le Labo d'équipe. Texte proposé à la place :

- **Vos coéquipiers** voient les données d'équipe (planning, scrims, drafts, pools de champions publiés, présence aux réunions, retours de session, récompenses de la semaine). Ils ne voient pas vos reviews personnelles (notes, réponses de micro-review), **sauf dans le Labo d'équipe** : vos erreurs des parties jouées à au moins 5 joueurs du roster, sans notes, tant que vous partagez vos reviews avec le groupe (voir la ligne suivante).

EN: **Your teammates** see the team data (schedule, scrims, drafts, published champion pools, meeting attendance, session feedback, weekly awards). They do not see your personal reviews (notes, micro-review answers), **except in the Team lab**: your mistakes in games played by at least 5 roster players, without notes, while you share your reviews with the group (see the next line).

## Texte proposé (§ 5, « Qui voit quoi », après « Vos coéquipiers »)

- **Le Labo d'équipe** (vos erreurs dans les parties jouées ensemble, qu'elles viennent de votre app ou de celle d'un coéquipier) est vu par les titulaires et remplaçants de l'équipe et par son staff (propriétaire, coach, analyste, manager), seulement tant que vous partagez vos reviews avec ce groupe. Les joueurs à l'essai et les autres membres ne le voient pas. Seul vous pouvez corriger ou retirer ce qu'un coéquipier a détecté pour vous.

## Texte proposé (§ 7, « Durées de conservation »)

- Labo d'équipe : 120 jours après la partie. Supprimé aussi quand vous coupez le partage de vos reviews avec le groupe ou que vous le quittez ; les erreurs détectées pour vous par vos coéquipiers sont supprimées dès que vous refusez cette détection. Quand un joueur quitte le groupe, les erreurs que son app avait détectées pour les autres sont supprimées.

## Version anglaise (à reprendre dans `privacy.en.md`)

- § 3: **Team lab: your mistakes in games played by at least 5 roster players (kind of mistake, minute, severity, estimated gold cost), your champion, role and result** — when: If you are a starter or sub of a team and share your reviews with it — why: Working on the team's collective mistakes. These lines come from your Ascend app, or from the app of a teammate who played the game with you: their app then detects your **automatic** mistakes from the game data Riot Games provides (never your notes, never video), and each one is marked in the Lab as detected by a teammate. You see them in the Lab, can correct their severity or remove them, and can refuse this detection in Settings › Privacy: everything detected for you is then deleted. When your own app sends the game, its version counts.
- § 3, legal basis: For the mistakes a teammate's app detects for you in the Team lab, the legal basis is the team's legitimate interest in working on its collective mistakes (GDPR Article 6(1)(f)). You can object at any time, without giving a reason, with the “My teammates can detect my mistakes” switch (Settings › Privacy): it takes effect at once and deletes those detections.
- § 5: **The Team lab** (your mistakes in games played together, from your app or a teammate's) is seen by the team's starters and subs and its staff (owner, coach, analyst, manager), only while you share your reviews with that group. Trial players and other members do not see it. Only you can correct or remove what a teammate detected for you.
- § 7: Team lab: 120 days after the game. Also deleted when you stop sharing your reviews with the group or leave it; the mistakes your teammates detected for you are deleted as soon as you refuse this detection. When a player leaves the group, the mistakes their app had detected for others are deleted.

## Revue Cyber du 11/12 (docs/AUDIT_SECURITE.md) : ce qui a été fait

- TL1 : une copie de coéquipier n'accepte que les 16 slugs des détecteurs ; le libellé et la catégorie viennent de `private.team_lab_detector_tags` (côté serveur), jamais de l'expéditeur. Le test `tests/unit/teamLabDetectorTags.test.ts` garde la table alignée sur les détecteurs et le catalogue.
- TL2 : `pg_advisory_xact_lock` sur la cible, dans l'envoi (avant le contrôle de la cible) et dans le refus.
- TL4 : 300 envois de coéquipier par heure et par expéditeur (`RATE_LIMITED`) ; refus de la cible : un seul code, `TARGET_NOT_ALLOWED`.
- Confidentialité : chaque erreur détectée par un coéquipier est marquée « Détectée par un coéquipier (nom) » dans le Labo ; correction du § 5 ci-dessus.

## Points pour la revue Cyber (avant la revue du 11/12)

1. **Copie fausse d'un coéquipier** : entre coéquipiers, la première copie reste (pas de « dernier qui écrit gagne »). Un coéquipier malveillant qui a joué la partie peut envoyer de fausses erreurs pour un autre ; borné aux lignes auto-détectées, aux joueurs du roster présents dans la partie, à 15 000 lignes par expéditeur, et le joueur les retire (ses verdicts survivent aux renvois). Alternative possible : garder une copie par expéditeur et lire la majorité, comme pour le résultat (LB2).
2. **`detect` dans `team_lab_roster`** : chaque membre du groupe peut savoir si un coéquipier a refusé la détection (un booléen). Nécessaire pour que les apps n'essaient pas ; à valider.
3. **Consentement de l'expéditeur** : son propre partage des reviews doit être actif pour qu'il envoie pour les autres (sinon `NO_CONSENT`).
