# Inbox

A scratch list for anything you want remembered across a session gap —
half-formed ideas, "don't forget X", attachments you're about to send. Chat
messages can get lost across a long session's auto-compactions; this file
can't, since it's read fresh at the start of every session.

Add an entry whenever you think of something, in whatever shape it's in.
Claude checks this file at the start of each session and will ask about any
`pending` item instead of silently skipping it.

## Pending

- [ ] (2026-12-12) **SEO déployé** (4 pages FR/EN, H1, champions Lee Sin / Leona / Swain, beta.4 sur ExCiiD/ascend). Google Search Console : propriété Domaine, sitemap, demandes d'indexation et import Bing faits par l'utilisateur le 12/12 (confirmation Google en attente). Suivi du classement dans quelques semaines (notes/SEO_SITE.md).

- [ ] (2026-12-12) **Beta.3 publiée** (GitHub v2.0.0-beta.3, worker draft, web et site déployés, politique 0.8 en ligne, purge Drafter allumée). Suite : redéployer le bot Discord puis appliquer `20261211160000_drop_announcements` ; non bloquants de `audits/AUDIT_BETA3.md` (espace vide matchup / Demandes d'accès / Rapport hebdo, 4 winrates avec remakes, note V/D Historique) ; annonce in-app d'une nouvelle politique.
- [ ] (2026-12-12) **Protection contre la copie** (demande de l'utilisateur, pour ouvrir la bêta fermée à plus de monde) : le dépôt GitHub ExCiiD/nexusmind est PUBLIC et sans licence. Pistes : dépôt privé avec installeurs hébergés ailleurs, licence tous droits réservés et clause des conditions, moteur côté serveur, app inutilisable sans accès validé, obscurcissement.
- [ ] (2026-12-12) **Scouting trop lent** (question de l'utilisateur) : aucune source tierce légale ; leviers = clé de production Riot (dossier `prod/DEMANDE_CLE_PROD.md`, à déposer par l'utilisateur), cache partagé des matchs, scouting progressif.

- [ ] (2026-12-11) **Plan futur : règles moteur pour la draft** (demande de l'utilisateur) : suggestions nuancées selon la draft adverse (ex. hard engage en face → support de désengage, Alistar ou Braum, choisir entre les deux selon les picks adverses). À confier à une session Engine quand le Drafter (lots 1-8) sera livré.
- [ ] (2026-12-11) **Politique de confidentialité 0.8 à préparer** (une seule nouvelle version, avec l'accord de l'utilisateur) : retirer les annonces ; comptes du lien d'équipe refusés faute de place, texte validé par Cyber : « … votre compte est créé sans rejoindre l'équipe, puis supprimé automatiquement environ 24 heures après la confirmation, sauf si vous avez entre-temps rejoint un groupe ou obtenu un autre accès à la bêta. » ; structures, directeurs et nouveaux rôles staff (lot 6) ; Drafter (salle publique ; la salle garde une série 7 jours ; en base, séries restées ouvertes purgées à 7 jours, séries terminées gardées comme historique d'équipe, avis Cyber 11/12) ; pseudos en jeu de l'équipe visibles par tous ceux qui ont un lien de la salle (décision 11/12).
- [ ] (2026-12-11) **Suppression des annonces** : migration `20261211160000_drop_announcements` (rollback prêt) à appliquer seulement APRÈS la release sans annonces et le redéploiement du bot Discord ; retirer aussi les mentions des annonces dans les textes légaux (politique / conditions, FR et EN) à la prochaine version de la politique.
- [ ] (2026-12-11) **Passation Chief (renouvellement de session).** État de la prod au 11/12 : **2.0.0-beta.2 publiée** (GitHub pre-release, commit `ec964e27` + `33cb5bbb`), toutes les migrations du repo jusqu'à `20261211140100` appliquées (dont les `_on` des purges, sauf `20261210234700_team_rofl_purge_on`), Edge `redeem-invite` v7 et `redeem-invite-link` v3, site asc3nd.app avec la vitrine v3 et la politique **0.7** (11/12), bot Discord et proxy (/bracket) déployés le 10/12. Détails : `REFERENCE.md` § 0.
- [ ] (2026-12-11) **Décisions en attente de l'utilisateur** :
  - Revue UX formulaires et architecture : 8 décisions dans `notes/REVUE_UX_FORMULAIRES_IA_10-12.md` (top 5 avant/après, barre latérale 20 → 18, « Mon coach » seule porte, allègements, règle des rangées de puces). Rien n'est codé avant ses réponses ; session « ux-formulaires-ia » gardée.
- [ ] (2026-12-11) **Restes non bloquants de la beta.2** (`audits/AUDIT_BETA2.md`) : I14 (étape Rétrospection du bilan trop générique), carte étirée dans DevAdmin › Liens d'équipe, un compte existant ne peut pas rejoindre une équipe par le lien, textes coupés à 1024 / vides à 1920 (MINEURs).
- [ ] (2026-12-11) **À activer plus tard** : replays .rofl d'équipe (désactivés par défaut) → avant de les activer, déployer l'Edge Function `team-rofl-purge` + secrets Vault, puis appliquer `20261210234700_team_rofl_purge_on`. Limite fichier Supabase : 200 Mo (OK).
- [ ] (2026-12-11) **Tests réels à faire par l'utilisateur (reportés à plus tard, 11/12)** (fonctions désactivées par défaut tant que non testées) : Drafter lot 8 : capture réseau avec un vrai compte responsable (aucune donnée de préparation vers le capitaine B ni le spectateur) ; partie avec l'affichage des inputs (Vanguard + Defender actif), champ select (fiche matchup 2e écran, import de runes), replay .rofl, connexion YouTube, review VOD / vue coach / POV d'équipe dans l'app installée, lien d'équipe admin de bout en bout.
- [ ] (2026-12-11) **Politique dans l'app** : la § 11 promet une annonce in-app de chaque nouvelle version ; aucun code ne le fait (la v2.0 affiche la politique embarquée à la compilation). À construire.
- [ ] (2026-12-10) **Après la v2.0** : drafter Ascend en ligne (DECISIONS 10/12, spec à écrire) ; affichage des « catches » et de l'occasion ratée dans les fiches de fight (reste Tempo du 05/12) ; upscale HD de Yi / Viktor si besoin (téléchargement de Real-ESRGAN refusé pour l'instant, demander avant).
- [ ] (2026-12-07) **Extension soumise au Chrome Web Store** (« Publier automatiquement » décoché). Attendre la validation de Google, puis publier depuis le tableau de bord. Mise à jour = nouveau zip (`node scripts/build-extension.mjs`) + nouvelle soumission.
- [ ] (2026-12-05) **Test du lecteur de replays sur le vrai client** (`prod/TEST_REPLAY_CLIENT_03-12.md`, 11 étapes) et décisions Cyber S3 sur le peak de saison : toujours ouverts.
## Done

<!-- Move an item here with the date it was completed, instead of deleting it. -->
