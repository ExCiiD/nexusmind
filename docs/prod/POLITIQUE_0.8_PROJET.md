# Politique de confidentialité 0.8 — projet (11/12/2026)

> **Projet, pas en ligne.** À faire valider par l'utilisateur, via le Chief. Base : la version 0.7 du 11/12, telle qu'elle est
> embarquée dans l'app (`src/legal/privacy.fr.md`, `privacy.en.md`) et publiée sur le site (`site/src/legal/confidentialite.html`,
> `privacy.html`). La version du site a une ligne de plus que celle de l'app, sur le formulaire « Demander l'accès ».
> Contenu demandé : item « Politique de confidentialité 0.8 » de `docs/INBOX.md` et message du Chief du 11/12, plus les liens
> Drafter créés avec chaque scrim ou tournoi. Ci-dessous, seuls les passages qui changent, en français. La version anglaise
> et le HTML du site seront alignés mot pour mot à l'intégration, après validation.

## Trois points à trancher avant de publier

1. **Purge des séries ouvertes.** Le texte promet : « séries restées ouvertes effacées 7 jours après l'heure prévue ». La
   migration qui allume cette purge, `20261212110400_draft_series_purge_on`, **n'est pas appliquée en production**.
   Il faut l'appliquer avant ou avec la publication de la 0.8, sinon la politique promet une suppression qui n'a pas lieu.
2. **Structures, directeurs et nouveaux rôles staff** (assistant coach, positional coach). La beta.3 ne contient que les
   **quotas** des groupes (8 joueurs, 5 staff). Les structures, les directeurs et les deux nouveaux rôles ne sont **pas
   codés**. Le paragraphe C est donc écrit mais marqué **optionnel**. Je recommande de ne pas le publier tant que ces
   fonctions n'existent pas : une politique ne décrit que ce que l'app fait. Il faudrait alors une 0.9 à leur sortie.
3. **Suppression des annonces en base.** La 0.8 ne parle plus des annonces. Leurs tables restent en production jusqu'à
   la migration `20261211160000_drop_announcements`, qui ne s'applique qu'après la sortie de la beta.3 et le redéploiement
   du bot Discord. Il n'y a pas de contradiction : plus rien ne s'y écrit. À appliquer peu après la publication.

---

## En-tête

**Avant :** Version 0.7 · mise à jour le 11 décembre 2026 · …
**Après :** Version 0.8 · mise à jour le **[date de publication]** · s'applique à l'application de bureau, à l'app web et à ce site

## § 3. Ce que nous traitons, et pourquoi

### A. Annonces retirées (ligne « Commentaires, objectifs assignés… »)

**Avant :** **Commentaires, objectifs assignés, scrims, disponibilités, planning, annonces, tâches, drafts**
**Après :** **Commentaires, objectifs assignés, scrims, disponibilités, planning, tâches, drafts**

### B. Lien d'une équipe : quotas et comptes refusés faute de place (ligne « Rôle choisi à l'inscription… »)

Phrase ajoutée après « … une fois votre adresse e-mail confirmée. » :

> Une équipe compte au plus 8 joueurs (5 titulaires et 3 subs) et 5 membres du staff. Si le rôle que vous avez choisi est
> complet au moment où vous confirmez votre adresse, votre compte est créé sans rejoindre l'équipe, puis supprimé
> automatiquement environ 24 heures après la confirmation, sauf si vous avez entre-temps rejoint un groupe ou obtenu un
> autre accès à la bêta.

(La dernière phrase est le texte validé par Cyber.)

### C. *(Optionnel, voir point 2)* Structures, directeurs et nouveaux rôles staff (nouvelle ligne)

> - **Structures : nom de la structure, groupes qu'elle réunit, son propriétaire et ses directeurs ; rôles staff
>   d'assistant coach et de positional coach (avec la lane qu'il coache)** — quand : Si vous créez une structure, si
>   l'un de vos groupes la rejoint, ou si l'on vous donne l'un de ces rôles — pourquoi : Diriger plusieurs groupes d'une
>   même organisation. Le propriétaire et les directeurs d'une structure ont tous les droits sur ses groupes, **sauf sur
>   le bien-être** : ils n'y ont accès que s'ils ont aussi un rôle dans le groupe et que le joueur partage son bien-être
>   avec ce groupe. Un positional coach voit toute l'équipe, mais n'écrit que pour sa lane, et ne reçoit ni le détail du
>   bien-être ni ses alertes.

### D. Salle de draft (nouvelle ligne)

> - **Salle de draft (Ascend Drafter) : nom des deux équipes, pseudo (sans tag) et poste des joueurs de votre équipe,
>   champions survolés, bannis et choisis, côté et résultat de chaque game** — quand : Quand un membre de votre groupe lance
>   une draft, ou automatiquement : créer un scrim ou un match de tournoi dans le planning crée son lien de draft, qui
>   s'ouvre à l'heure prévue — pourquoi : Faire la draft en direct avec l'équipe adverse. La salle est une page web ouverte
>   par lien : **toute personne qui a un lien de la salle (adversaire ou spectateur) voit le nom des équipes, et le pseudo
>   et le poste des joueurs de votre équipe**, jamais leur Riot ID complet ni leur adresse e-mail. La salle n'enregistre
>   rien sur les joueurs adverses : seulement le nom de leur équipe et leurs champions. Votre préparation (Réponses,
>   Compositions, Préparation) n'est jamais envoyée à la salle : l'aide s'affiche seulement dans le navigateur du responsable
>   de la draft. Les liens adverse et spectateur d'un événement ne sont visibles que du responsable de la draft, du staff et
>   des personnes qui gèrent le planning ; chaque joueur ne voit que son propre lien. Supprimer l'événement révoque ses liens.

### E. Journal et préparation de draft (nouvelle ligne)

> - **Journal de draft, stats de draft, préparations, réponses et compositions de l'équipe : picks et bans dans leur ordre,
>   côté, résultat, nom de l'équipe adverse, nombre de joueurs du roster présents dans la partie** — quand : Quand une draft
>   de la salle se termine (elle est rangée dans le journal du groupe), quand le staff en saisit une, ou ouvre un fichier
>   `.ascdraft` et choisit de l'enregistrer — pourquoi : Préparer les matchs et tirer des statistiques des drafts passées ;
>   partagés avec le groupe. Les joueurs peuvent proposer un ajout à une préparation, qui reste marqué « suggestion joueur »
>   jusqu'à ce que le staff le garde ou le refuse.

### F. Demande d'accès (site seulement ; ligne « Demande d'accès à la bêta… »)

**Avant :** … Vous répondre et vous envoyer un code d'invitation, sur la base de votre consentement (case à cocher). …
**Après :** … Vous répondre et vous envoyer un code ou un lien d'invitation à usage unique, que l'administrateur vous
transmet par le contact indiqué, sur la base de votre consentement (case à cocher). … *(le reste inchangé)*

## § 4. Ce qui ne quitte jamais votre ordinateur

Ligne ajoutée :

> - **Les exports de draft** (PDF, CSV et fichiers `.ascdraft`) sont enregistrés là où vous le choisissez. Ils ne
>   contiennent ni identifiant de compte ou de groupe ni lien de salle. Ouvrir un `.ascdraft` l'affiche sans rien envoyer,
>   sauf si vous choisissez de l'enregistrer dans le journal du groupe.

## § 5. Qui voit quoi

Puce ajoutée après « Les membres du groupe voient les tournois… » :

> - **La salle de draft** est vue par toute personne qui a l'un de ses liens, même sans compte : nom des équipes, pseudo et
>   poste des joueurs de votre équipe, champions et résultats. Le journal, les stats et la préparation de draft restent dans
>   le groupe.

Puce « Sans connexion », **avant :** … le lien d'un rapport partagé, l'adresse d'abonnement au calendrier ou l'adresse du
logo de l'équipe. Le staff peut révoquer les deux premiers à tout moment.
**Après :** … le lien d'un rapport partagé, l'adresse d'abonnement au calendrier, **un lien de salle de draft** ou l'adresse
du logo de l'équipe. Le staff peut révoquer les trois premiers à tout moment ; les liens d'une salle de draft cessent aussi
de fonctionner 24 heures après la dernière game.

## § 6. Hébergeurs et destinataires

**Supabase, avant :** comptes, synchronisation, … calendriers et replays des sessions d'équipe.
**Après :** comptes, synchronisation, … calendriers, replays des sessions d'équipe, **séries et journal de draft**.

**Cloudflare, avant :** relais vers l'API Riot Games, …, app web, bot Discord et ce site (réseau mondial).
**Après :** relais vers l'API Riot Games, …, app web, **salle de draft (draft.asc3nd.app)**, bot Discord et ce site (réseau
mondial).

## § 7. Durées de conservation

Lignes ajoutées :

> - Salle de draft (serveur Cloudflare) : effacée 7 jours après la fin de la série, ou 7 jours après son ouverture si elle
>   ne se termine pas. Ses liens adverse et spectateur cessent de fonctionner 24 heures après la dernière game.
> - Séries de draft restées ouvertes (jamais terminées) : effacées 7 jours après la plus tardive de leur heure prévue et de
>   leur ouverture, avec leurs liens. Un événement supprimé efface aussitôt sa série et ses liens.
> - Séries de draft terminées, journal, stats, préparations, réponses et compositions : gardés comme historique de
>   l'équipe, jusqu'à leur suppression par le staff ou celle du groupe.
> - Compte créé avec le lien d'une équipe, confirmé alors que l'équipe était complète : supprimé environ 24 heures après la
>   confirmation, sauf s'il a entre-temps rejoint un groupe ou obtenu un autre accès à la bêta.

## § 11. Modifications

**Avant :** … La version 0.7 en est un : elle sera annoncée dans l'app à la première ouverture qui suit sa publication.
**Après :** … La version 0.8 en est un : elle sera annoncée dans l'app à la première ouverture qui suit sa publication.

## Conditions d'utilisation (même publication)

`conditions.html` et `terms.html` : **avant :** « Les contenus publiés dans un groupe (commentaires, planning, drafts,
annonces)… » ; **après :** « Les contenus publiés dans un groupe (commentaires, planning, drafts)… ». La version des
conditions n'a pas besoin de changer pour une suppression de fonction.

## Intégration, après validation

Fichiers à modifier :
- les quatre fichiers de la politique, FR et EN, app et site ;
- les conditions FR et EN ;
- la version annoncée dans l'app, si elle est déclarée ailleurs : à vérifier à l'intégration ;
- le site reconstruit (`site/public`).

Le site ne se déploie qu'avec le go de l'utilisateur.
