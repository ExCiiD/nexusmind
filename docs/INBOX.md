# Inbox

A scratch list for anything you want remembered across a session gap —
half-formed ideas, "don't forget X", attachments you're about to send. Chat
messages can get lost across a long session's auto-compactions; this file
can't, since it's read fresh at the start of every session.

Add an entry whenever you think of something, in whatever shape it's in.
Claude checks this file at the start of each session and will ask about any
`pending` item instead of silently skipping it.

## Pending

- [ ] (2026-12-11) **Passation Chief (renouvellement de session).** État de la prod au 11/12 : **2.0.0-beta.2 publiée** (GitHub pre-release, commit `ec964e27` + `33cb5bbb`), toutes les migrations du repo jusqu'à `20261211140100` appliquées (dont les `_on` des purges, sauf `20261210234700_team_rofl_purge_on`), Edge `redeem-invite` v7 et `redeem-invite-link` v3, site asc3nd.app avec la vitrine v3 et la politique **0.7** (11/12), bot Discord et proxy (/bracket) déployés le 10/12. Détails : `REFERENCE.md` § 0.
- [ ] (2026-12-11) **Décisions en attente de l'utilisateur** :
  - Revue UX formulaires et architecture : 8 décisions dans `notes/REVUE_UX_FORMULAIRES_IA_10-12.md` (top 5 avant/après, barre latérale 20 → 18, « Mon coach » seule porte, allègements, règle des rangées de puces). Rien n'est codé avant ses réponses ; session « ux-formulaires-ia » gardée.
  - Écran DevAdmin pour traiter les demandes d'accès (aujourd'hui : salon Discord privé + table `access_requests`) : proposé, pas encore répondu.
  - Fissure du A sur le site : écarter davantage les éclats pour coller au logo ? (proposé, pas répondu).
- [ ] (2026-12-11) **Restes non bloquants de la beta.2** (`audits/AUDIT_BETA2.md`) : I14 (étape Rétrospection du bilan trop générique), carte étirée dans DevAdmin › Liens d'équipe, un compte existant ne peut pas rejoindre une équipe par le lien, textes coupés à 1024 / vides à 1920 (MINEURs).
- [ ] (2026-12-11) **À activer plus tard** : replays .rofl d'équipe (désactivés par défaut) → avant de les activer, déployer l'Edge Function `team-rofl-purge` + secrets Vault, puis appliquer `20261210234700_team_rofl_purge_on`. Limite fichier Supabase : 200 Mo (OK).
- [ ] (2026-12-11) **Tests réels à faire par l'utilisateur** (fonctions désactivées par défaut tant que non testées) : partie avec l'affichage des inputs (Vanguard + Defender actif), champ select (fiche matchup 2e écran, import de runes), replay .rofl, connexion YouTube, review VOD / vue coach / POV d'équipe dans l'app installée, lien d'équipe admin de bout en bout.
- [ ] (2026-12-11) **Politique dans l'app** : la § 11 promet une annonce in-app de chaque nouvelle version ; aucun code ne le fait (la v2.0 affiche la politique embarquée à la compilation). À construire.
- [ ] (2026-12-10) **Après la v2.0** : drafter Ascend en ligne (DECISIONS 10/12, spec à écrire) ; affichage des « catches » et de l'occasion ratée dans les fiches de fight (reste Tempo du 05/12) ; upscale HD de Yi / Viktor si besoin (téléchargement de Real-ESRGAN refusé pour l'instant, demander avant).
- [ ] (2026-12-07) **Extension soumise au Chrome Web Store** (« Publier automatiquement » décoché). Attendre la validation de Google, puis publier depuis le tableau de bord. Mise à jour = nouveau zip (`node scripts/build-extension.mjs`) + nouvelle soumission.
- [ ] (2026-12-05) **Test du lecteur de replays sur le vrai client** (`prod/TEST_REPLAY_CLIENT_03-12.md`, 11 étapes) et décisions Cyber S3 sur le peak de saison : toujours ouverts.
## Done

<!-- Move an item here with the date it was completed, instead of deleting it. -->
