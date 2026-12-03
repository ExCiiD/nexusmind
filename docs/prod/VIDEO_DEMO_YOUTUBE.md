# Vidéo de démonstration YouTube (formulaire de quota) · script de tournage (03/12/2026)

Durée visée : ~2 min 45. À publier sur YouTube en **non répertorié**, puis coller le lien dans le formulaire
(`docs/prod/YT_API_FORM_REPONSES.md`). Sous-titres anglais prêts : `docs/prod/VIDEO_DEMO_YOUTUBE.en.srt` (à importer dans
YouTube Studio → Sous-titres, ou dans ton logiciel de montage).

## Préparation (5 min)

1. **Le site est en ligne** avec la ligne YouTube (déployé le 03/12) : <https://asc3nd.app/en/>.
2. Ascend en **anglais** : Settings → Language → English.
3. Settings → Videos and YouTube : si « Connected » est affiché, cliquer **Disconnect** avant de filmer.
4. Garde sous la main un **enregistrement de partie** déjà dans Ascend (pour couper un clip de ~5 s).
5. Masque ce qui est personnel : notifications Windows (Ne pas déranger), autres onglets, barre de favoris, e-mails visibles.
6. Logiciel de capture : OBS ou l'outil Capture de Windows (Win+Alt+R), en 1080p. Filme l'écran entier : on passe du
   navigateur à Ascend.
7. Navigateur : zoom à 100 %. Prépare 3 onglets : `asc3nd.app/en/`, `asc3nd.app/en/privacy`,
   `myaccount.google.com/permissions`.

## Tournage, scène par scène

| # | ~Temps | Action à l'écran | Ce qui doit être lisible |
|---|---|---|---|
| 1 | 0:00 | Onglet `https://asc3nd.app/en/` : montre le haut de page, puis descends jusqu'à **« For teams »** et la ligne **« Clips · Publish your clips and scrim POVs to your YouTube channel for your coach »**, puis jusqu'au **pied de page** et son lien **Privacy**. | le mot YouTube + le lien Privacy |
| 2 | 0:15 | Clique **Privacy** (ou l'onglet `/en/privacy`) : descends jusqu'à la section **« 4a. YouTube (if you connect it) »** (une seule autorisation `youtube.upload`, rien n'est lu sur ton compte YouTube), puis les liens vers la **Google Privacy Policy** et les **YouTube Terms of Service**, puis les sections **« 7. Retention »** et **« 8. Your rights »** (suppression du compte et révocation). Arrête-toi 2 s sur chacun. | `youtube.upload`, les 2 liens Google, la suppression |
| 3 | 0:35 | Passe sur Ascend → **Settings → Videos and YouTube** → bouton **Connect YouTube**. | le bouton |
| 4 | 0:45 | Le navigateur s'ouvre sur `accounts.google.com`. **Clique dans la barre d'adresse**, puis fais défiler le texte (flèche → / Fin) jusqu'à voir `client_id=…apps.googleusercontent.com` **et** `scope=https://www.googleapis.com/auth/youtube.upload`. Zoome au montage si c'est petit. Choisis ton compte. | **`client_id` et `scope` lisibles (point le plus vérifié)** |
| 5 | 1:05 | Écran des autorisations : **une seule** ligne (gérer/publier tes vidéos YouTube). Clique **Continue / Allow**. Page « YouTube connected », puis retour dans Ascend : **Connected**. | une seule autorisation, « Connected » |
| 6 | 1:20 | Dans la même page de Settings : montre **Automatic YouTube upload** sur **Off** et le choix de visibilité (**Unlisted**). Ne l'active pas. | Off par défaut, Unlisted |
| 7 | 1:30 | Ouvre l'enregistrement de partie → mode clip : place **Début / Fin** sur ~5 s → **Confirm** → **Share** → **YouTube**. | le clip, le bouton YouTube |
| 8 | 1:45 | La progression **« YouTube … % »**, puis **« Clip on YouTube (unlisted), link copied »**. | la progression, le message final |
| 9 | 2:00 | Colle le lien dans le navigateur : **la vidéo est en ligne sur YouTube**, non répertoriée, sur ta chaîne (montre le titre et le mot « Unlisted » sous la vidéo ou dans YouTube Studio). | la vidéo en ligne, « Unlisted » |
| 10 | 2:15 | Retour dans Ascend → Settings → Videos and YouTube → **Disconnect**. | « Disconnect » |
| 11 | 2:25 | Onglet `https://myaccount.google.com/permissions` (« Third-party apps & services ») : montre qu'**Ascend n'y figure plus**. | Ascend absent |
| 12 | 2:35 | Fin : logo Ascend + `asc3nd.app` (une image fixe de 5 s suffit). | — |

## Après le tournage

1. Monte en coupant les attentes (chargements), garde l'ordre des scènes. Ajoute les sous-titres (`.en.srt`) ou une voix.
2. Publie sur YouTube en **non répertorié**. Titre : « Ascend – YouTube API usage demo (videos.insert) ».
3. Supprime le clip de test de ta chaîne **après** la réponse de Google (il doit rester en ligne pendant l'examen).
4. Colle le lien dans le formulaire (preuves « Conditional evidence » et section 6).
