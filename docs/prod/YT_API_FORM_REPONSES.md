# Formulaire « YouTube API Services – Audit and Quota Extension » · pré-rempli, dans l'ordre du formulaire (03/12/2026)

Lien : <https://support.google.com/youtube/contact/yt_api_form>. Formulaire relu le 03/12 dans le navigateur.
**Tu le remplis et l'envoies toi-même**, connecté au compte Google propriétaire du projet Cloud `nexusmind-493022`
(Google pré-remplit alors quelques champs). Les textes en anglais sont à coller tels quels.
Légende : ☑ = à cocher, ◉ = bouton radio à choisir, `[…]` = à remplacer par ta donnée.

Note : depuis la doc actuelle de Google, `videos.insert` a son propre compteur (100 envois par jour par défaut). Ce formulaire
n'est pas urgent ; il est rempli « pour que ce soit fait ».

---

## Section 1 · Request Type

- **Select the reason for your request** : ◉ **Complete a compliance audit to request for additional quota**

## Section 2 · Organization and Contact Information

| Champ | Réponse |
|---|---|
| Are you applying | ◉ **As an individual user** (Ascend n'est pas une société enregistrée) |
| Your Full Legal Name | `[ton nom légal complet]` |
| Your Organization's Legal Name | `Ascend (independent developer)` |
| Parent Company Name | `self` |
| Your Organization's Primary Website | `https://asc3nd.app` |
| Legal Address · Country | `France` (ou « Other » + ton pays si l'adresse est ailleurs) |
| Street Address / City / State/Province / Postal Code | `[ton adresse]` / `[ville]` / `[région]` / `[code postal]` |
| Category | **Gaming and Esports** |
| Organization Size / Type | ◉ **Independent Developer/Sole Proprietor** |
| Primary Contact · Name / Email | `[ton nom]` / `[l'e-mail de contact publié sur le site]` |
| Primary Technical Contact | ☑ **Same as Primary Contact** |
| Primary Business Contact | ☑ **Same as Primary Contact** |

## Section 3 · Business Model and Google Contacts

**Describe your organization's work as it relates to YouTube** (100 à 5 000 caractères) :
```
Ascend is an independent Windows desktop app (with a companion web app) that helps League of Legends players and amateur esports teams review their games and improve. The app records the player's own games on their PC and builds review sheets from them.

Our only use of YouTube is letting players publish their own recordings to their own YouTube channel, so they can share them with their coach and teammates: clips they cut, full game recordings, team review meetings, and (if the player opts in for their team) the point-of-view recording of each game played during a team practice session. Videos are uploaded from the player's PC with the player's own OAuth token (single scope: youtube.upload), with the visibility the player chooses (unlisted by default). Automatic upload is off by default and only starts after the player turns it on.

We do not read, search, list or analyze any YouTube data, and we store nothing from the API except the link of the video the player published. Coaches and teammates then watch these videos in the standard YouTube embedded player (youtube-nocookie.com) at a chosen timestamp, so the video's views and ads stay on YouTube.

The value for our users: an amateur coach who could not attend a practice session can still review each player's point of view afterwards, at the exact moment of a mistake, without the team having to export and share large video files by hand.
```

| Champ | Réponse |
|---|---|
| Who is your target audience | ☑ **General Public** · ☑ **Other** → `Amateur esports players, teams and coaches (League of Legends)` |
| How does your API Client monetize | ☑ **Free service (we do not charge users)** · ☑ **Other** → `Free during the beta. A paid plan may be added later; YouTube features stay available and we never sell ads on or within YouTube content.` |
| Do you sell ads ON or WITHIN YouTube content | ◉ **Not applicable** |
| Written approval (if yes) | laisser vide |
| Google / YouTube Partner Manager | ◉ **No, I do not have a Google representative** |
| How did you first learn about the YouTube Data API | **Google Developer Documentation** |
| Content Owner ID(s) | laisser vide |
| Associated YouTube Channel URL (Optional) | laisser vide, ou `[l'URL de ta chaîne]` |
| Google Ads Customer ID(s) | laisser vide |

## Section 4 · API Client Overview and Access Information

| Champ | Réponse |
|---|---|
| API Client Name | `Ascend` |
| Contains "YouTube"? | ◉ **No, the name does not contain "YouTube"** |
| Primary Access URL | `https://asc3nd.app/en/` |
| Privacy Policy URL | `https://asc3nd.app/en/privacy` |
| Terms of Service URL | `https://asc3nd.app/en/terms` |
| Is your API Client publicly accessible? | ◉ **Yes** |

**Demo Account Credentials (for Review)**
- Username / Password : **laisser vide** (le YouTube se teste sans compte Ascend).
- Login URL : laisser vide.
- **Special Instructions for Access** :
```
No Ascend account is needed to review the YouTube integration. The Windows app is a free download at https://asc3nd.app/en/ (button "Download"). Open Settings > Videos and YouTube > Connect YouTube to see the consent screen (single scope youtube.upload), then cut a clip from a recording and choose Share > YouTube. The complete flow, from the consent screen to the video live on YouTube and the revocation, is shown in the end-to-end screencast provided in Sections 5 and 6.
```
- ☑ **Acknowledgment Required** (même sans identifiants, la case est obligatoire).

> Si Google exige quand même un identifiant, dis-le au Chief : il crée un compte de test, et tu choisis le mot de passe.

## Section 5 · Use Cases and Quota Extension Details

| Champ | Réponse |
|---|---|
| How many project numbers | `1` |
| Google Cloud Project Number | `[le NUMÉRO du projet]` ⚠️ pas `493022` : ~12 chiffres, console Google Cloud → tableau de bord, carte « Project info » / « Welcome », ligne **Project number** |
| Use Case Category | ☑ **Video Uploading & Account Management** (uniquement) |
| Sign in with Google (OAuth 2.0)? | ◉ **Yes** |
| Derived metrics (encadré « additional policies… ») | **ne rien cocher** (on ne crée aucune métrique YouTube) |
| Expected API Usage Volume | **Fewer than 1,000 requests per day** |

**Required evidence (fichiers, < 10 Mo, 1280×720 minimum, avec la barre d'adresse visible)** :

| Pièce | Fichier à préparer |
|---|---|
| Privacy Policy Screenshots | `privacy-policy-youtube.png` : `https://asc3nd.app/en/privacy`, section **« 4a. YouTube (if you connect it) »** avec les liens Google Privacy Policy et YouTube Terms of Service visibles. **Un seul fichier** : si tout ne tient pas, dézoome le navigateur (Ctrl −) jusqu'à ce que la section 4a et la section 7 « Retention » soient sur la même capture. |
| Homepage Screenshot | `homepage-youtube-privacy.png` : `https://asc3nd.app/en/` dézoomé (50 %) pour voir sur la même image la ligne **« Clips · Publish your clips and scrim POVs to your YouTube channel for your coach »** (section *For teams*) et le lien **Privacy** du pied de page. |
| Terms of Service Documentation | `terms-of-service.pdf` : `https://asc3nd.app/en/terms` → Ctrl+P → Enregistrer au format PDF. |
| Conditional evidence (OAuth + Upload) | `oauth-consent-screen.png` : l'écran Google avec la barre d'adresse où l'on lit `client_id=…` et `scope=…youtube.upload` (tiré de ta vidéo). La vidéo elle-même va en Section 6. |

**Quota Details for Project #1**
- Endpoints : ☑ **youtube.videos.insert** (uniquement).
- What is the total quota you are requesting : ◉ **Above Default quota**
  - Bloc général · Total Per Day Quota : `10000` · Detailed Justification : `Unchanged. We call no endpoint other than videos.insert.`
  - youtube.search.list : **laisser vide** (non utilisé ; si le champ est obligatoire : `0` / `Not used.`)
  - **youtube.videos.insert** · Total Per Day Quota : `300` · Detailed Justification :
```
Ascend calls only videos.insert, one upload at a time from each player's PC, with the player's own OAuth token, after the player opts in. Expected volume: about 40 uploads per day from individual players (clips and game recordings) plus the point-of-view recordings of team practice sessions: a 3-game scrim with 5 players is 15 uploads, and an active team plays 1 to 2 sessions per evening (up to 30 uploads per team per day). With our current beta teams this reaches 100 to 150 uploads per day at peak, above the default 100 per day, and it grows with each team that joins. We request 300 videos.insert calls per day. When the limit is reached, uploads wait in a queue on the player's PC until the next day; nothing is retried in a loop and we use a single Cloud project (no key rotation).
```

## Section 6 · Additional Evidence and Documentation (facultatif mais conseillé ; 1 fichier par champ, < 10 Mo)

| Champ | Quoi mettre |
|---|---|
| Architecture Diagram | facultatif : laisser vide (ou un schéma PNG « Player PC → Google OAuth → YouTube videos.insert ; Ascend servers never see the video or the token ») |
| User Flow Diagrams | facultatif : laisser vide |
| **Other Supporting Materials** | **le screencast de bout en bout** : un fichier vidéo de moins de 10 Mo n'étant pas réaliste, mets un **PDF d'une page** contenant le lien YouTube non répertorié de la vidéo (`docs/prod/VIDEO_DEMO_YOUTUBE.md`) et ce texte : |

```
End-to-end screencast (unlisted): [lien de ta vidéo]
It shows: our homepage and privacy policy, Settings > Connect YouTube, the Google consent screen with our client_id and the single scope youtube.upload in the address bar, a clip shared to YouTube, the video live on the player's channel (unlisted), then Disconnect and the revocation in myaccount.google.com/permissions.
Our OAuth app has already passed Google's OAuth app verification (December 2026).
```

## Section 7 · Attestations and Submission

Cocher **toutes** les cases (obligatoires) :
- ☑ YouTube API Services Terms of Service
- ☑ Google Privacy Policy
- ☑ Developer Policies
- ☑ Termination Understanding
- ☑ Demo Account Terms Waiver
- ☑ Accuracy of Information
- ☑ Use of Submission Data
- ☑ Support Recording Consent

Puis **Submit**. Ensuite : **valide le lien de l'e-mail de confirmation** de Google, sinon la demande est retardée.

---

## Checklist des fichiers à préparer avant d'ouvrir le formulaire

1. `privacy-policy-youtube.png`
2. `homepage-youtube-privacy.png`
3. `terms-of-service.pdf`
4. `oauth-consent-screen.png`
5. La vidéo publiée en non répertorié (`docs/prod/VIDEO_DEMO_YOUTUBE.md`) + le PDF d'une page avec son lien
6. Le numéro du projet Google Cloud
