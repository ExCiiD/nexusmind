# Plan marketing : de la bêta fermée à l'ouverture (12/12/2026)

> **Brouillon, reporté.** L'utilisateur reporte le marketing à plus tard (12/12 : « ce sera pour plus tard le
> marketing »). Ce document est rangé tel quel, sans suite pour l'instant.
>
> **Règle de l'utilisateur pour la reprise : ne pas faire la même chose que HexCore.** Ascend se différencie ; il ne copie
> ni leur offre, ni leur positionnement, ni leurs pages, ni leur discours. À la reprise, relire ce brouillon avec cette
> règle, en particulier la question 1 du § 8 (s'aligner sur leur prix) et le repère du § 5.1.

> Demande de l'utilisateur (12/12) : « commence à penser à un plan marketing, pour attirer des users une fois la bêta
> terminée ». Rédigé par une session dédiée, avec les skills `product-marketing`, `copywriting` et `cro`.
>
> **Rien n'est publié, aucun compte n'est créé, aucun message n'est envoyé.** Tout ce qui sortira passera par ton compte,
> ta voix et ton go, post par post.
>
> Appuis : `ROADMAP.md` (12/12), `prod/BILAN_CAPACITE_COUTS_12-12.md` (paliers, prix, objectifs), `prod/PLAN_MONETISATION.md`
> (19/11), `notes/SEO_SITE.md` (12/12), `REFERENCE.md`, `DECISIONS.md`, `notes/SPEC_DRAFTER_11-12.md`,
> `notes/IMPORT_BRACKET_05-12.md`, `prod/FORMULAIRE_ACCES.md`, `prod/LIEN_INVITATION.md`, `prod/DEMANDE_CLE_PROD.md`.

## 0. En bref

- **Le point de départ est petit, et c'est normal** : 7 comptes, 5 actifs sur 30 jours, 2 groupes (SQL du 12/12). Le
  marché existe : HexCore.gg annonce environ 600 équipes inscrites à 7,99 € par équipe et par mois (chiffre de leur site,
  à revérifier avant de le citer où que ce soit).
- **On ne peut pas ouvrir avant la clé de production Riot** : la clé Personal est interdite pour un usage public et tient
  20 à 40 joueurs simultanés. Jusque-là, on prépare : liste d'attente, ambassadeurs, contenu, pages SEO.
- **Le meilleur canal est dans le produit** : le capitaine adverse drafte dans la salle Drafter **sans compte**
  (`SPEC_DRAFTER_11-12.md`). Chaque scrim joué avec Ascend montre l'outil à une autre équipe. On le rend visible, sobrement.
- **La cible qui paie, ce sont les équipes et les structures amateurs FR** (gestion d'équipe, scrims, draft, essais) : la
  niche est peu disputée en français (`SEO_SITE.md` § 3.1). Le joueur solo vient avec son équipe, pas l'inverse.
- **Budget : 0 €.** Les seules dépenses envisagées sont listées à part (§ 6) et attendent ton plafond.
- **Objectif chiffré** : 500 € nets par mois ≈ 800 € de chiffre d'affaires ≈ une cinquantaine d'équipes payantes, une
  dizaine de structures et quelques dizaines de joueurs Pro (§ 5). Ordre de grandeur réaliste : 6 à 9 mois après l'ouverture,
  si l'activation suit. C'est une hypothèse à recaler après 8 semaines de vraies mesures.

---

## 1. Positionnement

### 1.1 Pour qui

| Segment | Situation aujourd'hui | Ce qu'ils cherchent | Qui paie | Priorité |
|---|---|---|---|---|
| **Équipes amateurs** (owner, capitaine, manager) | Discord seul, un Google Sheet pour les dispos, une draft improvisée en vocal | Organiser scrims et sessions, préparer la draft, garder des stats d'équipe, faire passer des essais | L'owner (offre Équipe) | **1** |
| **Structures** (plusieurs rosters) | Discord, parfois un site vitrine, rien pour gérer 2 ou 3 groupes | Une vue sur tous les rosters, des inhouses et tournois internes | Le directeur (offre Structure) | **2** |
| **Coachs** (d'équipe ou d'élèves) | Google Docs, captures d'écran, VOD envoyées en vrac | Voir les reviews de leurs joueurs, fixer des objectifs, suivre l'évolution | Le coach (offre Coach) ou l'équipe | **2** |
| **Joueurs ranked** qui veulent progresser | op.gg, Porofessor, Mobalytics, Blitz : des stats, pas de méthode | Comprendre pourquoi ils perdent, avec un cadre de travail | Le joueur (Pro, 2,99 €) | **3** : ils arrivent par leur équipe ou leur coach |

**Anti-cible** : le joueur qui veut des infos pendant la partie (overlay, tier list en champ select). Ascend ne donne
**aucune information pendant la partie** ; on le dit franchement, ça rassure les équipes et ça évite les mauvaises inscriptions.

### 1.2 La promesse en une phrase

Retenue (FR) :
> **Ta progression, ton coach et ton équipe au même endroit : de la review de ta game à la draft du prochain scrim.**

EN :
> **Your progress, your coach and your team in one place: from your game review to your next scrim draft.**

Pourquoi celle-ci : un concurrent de gestion d'équipe ne peut pas l'écrire (pas de review de game solo), un tracker de stats
non plus (pas de draft de scrim). Elle passe le test du « swap » de la skill `copywriting`.

Variantes par segment (pages SEO, posts ciblés) :
- Équipes : « Planning, scrims, draft et stats d'équipe. Ton Discord garde les vocaux, Ascend garde tout le reste. »
- Coachs : « Tes joueurs t'envoient leur review, tu rends ton verdict et tu suis leurs objectifs, sans Google Doc. »
- Joueurs : « Chaque game est enregistrée. Tu en revois les 3 moments clés en 5 minutes. »

### 1.3 Ce qui distingue Ascend

1. **Joueur + coach + équipe dans un seul outil.** La review solo du joueur nourrit le suivi du coach et les stats de
   l'équipe. Les autres outils couvrent un seul de ces étages.
2. **Le Drafter en ligne** : salle de draft liée au scrim ou au tournoi, timer côté serveur, fearless par défaut,
   **lien adverse sans compte**, journal de draft game par game.
3. **Essais et évaluation** : grilles par lane (Technical / Tactical / Mental + Communication), fiche essai avec ses sessions,
   invités sans compte comptés dans les stats. *La comparaison de candidats et l'évaluation des titulaires sont en
   développement : à n'annoncer qu'une fois publiées.*
4. **Scouting** : scouting léger par groupe (rang + champion pool), full scouting en option, dossier adverse supprimé
   après 1 mois.
5. **Local-first** : l'enregistrement, la review et la détection tournent sur le PC du joueur. C'est ce qui permet des prix
   bas (`BILAN` § 2) et ça se dit simplement : « tes vidéos restent chez toi ».
6. **Import de brackets Toornament et Leamateur** : un argument concret pour parler aux organisateurs de ligues.

### 1.4 Preuves vérifiables (et seulement elles)

| Affirmation utilisable | Preuve | Où la montrer |
|---|---|---|
| Aucune info pendant la partie | Conception du produit, FAQ du site | FAQ, chaque page, posts Reddit |
| Le capitaine adverse drafte sans compte | `SPEC_DRAFTER_11-12.md`, démo vidéo | Vidéo Drafter, message aux ligues |
| Installeur scanné : 0/60 sur VirusTotal | Scan de la beta.1 ; **à refaire et à lier pour chaque version annoncée** | Page de téléchargement, réponses « c'est un virus ? » |
| Releases publiques | Dépôt GitHub `ExCiiD/ascend` | Lien partout |
| Mentions légales Riot | Texte officiel sur le site et dans l'app (`DEMANDE_CLE_PROD.md` R7) | Pied de page, descriptions vidéo |
| Prix publics, palier gratuit permanent | Grille publiée le jour de l'ouverture | Page tarifs |
| Captures réelles de l'app | Build de démo, **données fictives étiquetées** | Pages SEO, vidéos |
| « X drafts jouées », « X équipes » | **Uniquement** des comptages SQL datés, arrondis vers le bas | Bilan S8, presse |

**Refusé tant qu'on n'a pas la preuve** (règle de la skill `copywriting` : chaque refus dit ce qui le débloquerait) :

| Affirmation | Pourquoi non | Ce qui la débloquerait |
|---|---|---|
| « Gagne X LP / monte d'une division » | Aucune mesure | Étude avant/après sur une cohorte, avec méthode publiée |
| « Utilisé par N équipes » avant ouverture | 2 groupes aujourd'hui | Le comptage SQL réel, daté |
| Témoignages | Aucun recueilli | Citation écrite du joueur ou coach, son accord écrit, son pseudo |
| « Approuvé par Riot » / « Vanguard-safe » | Riot n'approuve pas les apps tierces | Rien : ne jamais l'écrire. On peut dire « clé de production Riot obtenue » une fois que c'est vrai |
| « Moins cher / plus complet que HexCore » | Comparaison non vérifiée | Tableau daté, sources publiques ; et même alors, pas de nom de concurrent dans les posts |
| « Le seul outil FR » | Non vérifiable | Rien de solide : à éviter |

---

## 2. Lancement : de la bêta fermée à l'ouverture

### 2.1 Conditions de sortie de bêta (bloquantes)

| Condition | Pourquoi | État au 12/12 | Qui |
|---|---|---|---|
| **Clé de production Riot** | La clé Personal est interdite en usage public et tient 20 à 40 joueurs | Demandée depuis ~1 mois | Toi (relance) |
| **SMTP** (Resend ou Brevo, palier gratuit) | Le serveur d'e-mails par défaut de Supabase perd des confirmations au-delà de quelques inscriptions par heure | Non branché | Toi (compte) puis Back |
| **Cloudflare Workers Paid** (5 $/mois) | Le relais Riot dépasse 100 000 requêtes / jour vers 80 actifs | Pas nécessaire avant la vague 2 | Ton go (dépasse le plafond de 2 €, voir § 8) |
| Formulaire « Demander l'accès » en service | Sert de liste d'attente | Code et doc prêts (`FORMULAIRE_ACCES.md`) ; mise en service à confirmer | Chief |
| Lien d'invitation unique | Fait entrer les vagues sans code à taper | Code prêt (`LIEN_INVITATION.md`) ; déploiement à confirmer | Chief |
| Site : 4 pages SEO déployées, Search Console | Le trafic organique met 1 à 3 mois à venir : il faut partir avant l'ouverture | Prêt, non déployé (`SEO_SITE.md` § 6) | Ton go |

**Pour la monétisation** (pas pour l'ouverture) : clé de production approuvée (règle Riot), statut micro-entreprise, CGV,
prestataire de paiement. On peut ouvrir gratuitement puis faire payer ensuite ; c'est même plus sain : on mesure
l'activation avant de demander de l'argent.

**Friction à connaître** : sans signature, Windows affiche l'avertissement SmartScreen à l'installation. Ça coûte des
installations. Parade gratuite : une ligne sous le bouton « Télécharger » qui l'explique, avec le lien VirusTotal de la
version. La signature reste prévue à 300 utilisateurs (décision existante).

### 2.2 Les vagues

| Vague | Quand | Qui | Taille | Condition pour passer à la suivante |
|---|---|---|---|---|
| **0. Ambassadeurs** | Maintenant | Les 2 groupes de la bêta + 3 à 5 coachs ou capitaines choisis à la main | ~20 comptes | Bugs bloquants corrigés, 1 scrim complet joué dans Ascend (Planning → Drafter → session d'équipe) |
| **1. Liste d'attente, équipes** | Clé de prod + SMTP | Les équipes de la liste d'attente, par ordre d'arrivée, **une équipe = un roster entier** | ~10 équipes, ~70 actifs | Activation équipe ≥ 50 % (§ 5), pas de saturation du relais |
| **2. Ligues partenaires** | Workers Paid branché | Équipes des 1 ou 2 ligues amateurs partenaires (§ 3.4) | +30 équipes, ~250 actifs | Support tenable (tu réponds en < 48 h), SMTP sans perte |
| **3. Ouverture publique** | Après vague 2 stable | Tout le monde, inscription libre | — | — |

Pourquoi par équipe entière : une équipe à moitié inscrite n'active pas (stats collectives vides, Drafter sans
responsable). Et une équipe active fait venir son adversaire de scrim.

### 2.3 Liste d'attente

- Le formulaire existe : Riot ID, région, rôle. **Ajouter 2 champs optionnels** (Back/Front, à valider) : « Nom de ton
  équipe ou structure » et « Comment as-tu connu Ascend ? » (liste courte : Discord, Reddit, un créateur, une ligue, un
  ami ou un adversaire, Google, autre). C'est notre attribution, sans pistage.
- Message de confirmation honnête : « Les places ouvrent par équipe entière, au rythme que l'infrastructure tient. »
- Pas de compteur « 1 247 personnes avant toi » ni de faux sentiment d'urgence.

### 2.4 Programme ambassadeurs

- **Qui** : les équipes et coachs de la bêta, puis 3 à 5 capitaines ou coachs FR choisis pour leur sérieux, pas leur audience.
- **Ce qu'ils reçoivent** : le tarif fondateur (proposition : −50 % à vie, `PLAN_MONETISATION.md`, à trancher § 8), un
  badge ou titre « Fondateur » dans l'app (déjà dans l'esprit des titres de profil), un salon Discord direct avec toi, et
  leur nom dans les notes de version quand une idée vient d'eux.
- **Ce qu'on leur demande** : jouer leurs scrims dans Ascend, un retour par semaine, et, **s'ils le veulent**, une citation
  écrite avec leur accord pour le site. Aucune obligation de poster.

---

## 3. Canaux

Échelle d'effort : par semaine, pour toi. Effet attendu : estimation, sans mesure à ce jour.

| Canal | Coût | Effort | Effet attendu | Priorité |
|---|---|---|---|---|
| 3.1 Discord LoL FR/EU et serveurs de ligues | 0 € | 2 à 3 h | **Fort** sur les équipes | 1 |
| 3.2 Reddit | 0 € | 1 h | Moyen, surtout EN et joueurs solo | 3 |
| 3.3 Créateurs Twitch/YouTube, coachs | 0 € (accès offert) | 2 h | Fort si 1 ou 2 accrochent | 2 |
| 3.4 Partenariats tournois et ligues amateurs | 0 € | 2 h | **Fort**, et durable | 1 |
| 3.5 SEO | 0 € | 1 h (suivi) | Lent (1 à 3 mois FR), puis régulier | 2 |
| 3.6 Viralité dans le produit | 0 € (dev) | dev | **Le plus fort à terme** | 1 |
| 3.7 Parrainage équipe → équipe | 0 € (mois offerts) | dev | Moyen, renforce 3.6 | 2 |
| 3.8 Presse et sites esport FR | 0 € | 2 h ponctuelles | Pic de notoriété, liens SEO | 3 |

### 3.1 Communautés Discord LoL FR/EU et serveurs de ligues amateurs

- **Où** : serveurs de ligues et tournois amateurs (organisateurs Toornament, Leamateur), serveurs de recherche d'équipe
  (LFT/LFP), serveurs de coaching FR, serveurs de créateurs FR.
- **Comment** : participer d'abord. Aider dans les salons d'organisation, répondre aux questions de scrims et de draft. Ne
  poster Ascend que dans les salons prévus pour ça (« outils », « promo », « partenaires »), une fois, et après avoir lu
  les règles.
- **Premières actions** :
  1. Lister 15 serveurs (ligues, LFT, coaching) avec leurs règles d'autopromo : travail de bureau, que je peux préparer.
  2. Rejoindre 5 d'entre eux avec ton compte, observer 2 semaines.
  3. Le serveur Discord d'Ascend : un salon `#annonces`, `#retours`, `#cherche-scrim` (utile en soi : les équipes Ascend
     s'y trouvent des adversaires, qui drafteront dans le Drafter).

### 3.2 Reddit

- **r/summonerschool** : posts de méthode utiles (ex. « comment je revois une game en 5 minutes : 3 moments, 1 erreur, 1
  action »), avec l'outil mentionné en une ligne et seulement si les règles le permettent. Lire les règles d'autopromo
  avant chaque post.
- **r/leagueoflegends** : très dur pour l'autopromo. Un seul post, le jour où on a une vraie nouvelle (ouverture + Drafter
  gratuit), au format demandé par le sub.
- **r/LoLeventVoDs** : sert aux VOD de matchs pros. **Pas adapté** à la promo d'un outil ; à écarter, sauf le jour où
  l'import de .rofl extérieurs permet une analyse utile d'un match (contenu transformatif, pas de promo directe).
- **Subs FR et compétitifs** (équivalents de r/LeagueOfLegendsFR, r/CompetitiveLoL) : à vérifier un par un.
- **Règle** : un compte qui ne poste que sa promo se fait bannir. Ton compte participe d'abord.
- **Premières actions** : choisir le compte (le tien, avec un historique), lire les règles des 4 subs, préparer 2 posts
  utiles (je rédige, tu valides et tu publies).

### 3.3 Créateurs Twitch et YouTube, coachs et streamers moyens

- **Cible** : coachs FR qui streament leurs sessions, streamers de 1 000 à 30 000 abonnés qui jouent en équipe amateur ou
  en ligue, chaînes YouTube de review. Les gros créateurs ne répondront pas et coûtent cher.
- **Offre** : accès Structure gratuit pour leur équipe ou leurs élèves pendant 6 mois, une ligne directe avec toi, et
  leurs demandes prises au sérieux. **Pas de paiement par défaut.**
- **Règle légale** : si un créateur est payé ou reçoit un avantage en échange d'une mise en avant, la loi française sur
  l'influence commerciale (2023) impose la mention « Publicité » ou « Collaboration commerciale ». On le lui rappelle par
  écrit.
- **Premières actions** : une liste de 20 créateurs et coachs FR avec leur format (je la prépare à partir de sources
  publiques, sans les contacter) ; tu en choisis 5 ; tu leur écris toi-même, message court, personnalisé.

### 3.4 Partenariats avec les tournois et ligues amateurs

C'est le canal le plus logique, parce qu'Ascend leur rend un vrai service :
- **Drafter gratuit pour leurs matchs** : salle de draft avec timer serveur, fearless, lien adverse sans compte, lien
  spectateur pour leur cast. Les deux équipes voient Ascend ; aucune n'a besoin de s'inscrire.
- **Import de leurs brackets** (Toornament, Leamateur) dans les tournois Ascend : les équipes inscrites retrouvent leur
  tableau et leurs matchs dans leur Planning.
- **Cartes de tournoi** (vainqueur, MVP) pour leurs réseaux, quand l'export sera publié.

**Offre type** : « Le Drafter Ascend est gratuit pour les matchs de votre ligue. En échange : une mention dans votre
règlement ou vos annonces de match. » Rien de plus.

**Points à vérifier** : la capacité du Durable Object de draft (les opérations échouent au-delà du palier gratuit au lieu
d'être facturées, `SPEC_DRAFTER` § 2.2) avant d'accepter une ligue de 64 équipes ; les règles Riot sur les tournois
communautaires (pas de frais d'entrée ni de gains sans les vérifier).

**Premières actions** : lister 10 ligues FR (Leamateur, organisateurs Toornament actifs, ligues universitaires), choisir
1 ou 2 de taille moyenne (16 à 32 équipes), leur proposer un test sur une journée de matchs.

### 3.5 SEO

Le travail est fait côté site (`SEO_SITE.md` § 6) : H1 corrigé, 4 pages FR/EN (progression, coach, équipe, draft et
scouting), données structurées. Il attend ton go de déploiement.
- **Lien avec le marketing** : chaque post, chaque partenariat pointe vers **la page qui correspond** (un message aux ligues
  → `/draft-scouting-lol`, aux coachs → `/outil-coach-lol`), pas vers l'accueil.
- **Liens entrants légitimes** : README GitHub, AlternativeTo, Product Hunt (un seul lancement, en S2), ligues partenaires,
  créateurs. Aucun achat de liens.
- **Premières actions** : déployer, Search Console + Bing Webmaster (`SEO_SITE.md` § 5.5), puis un point toutes les deux
  semaines sur les requêtes.

### 3.6 Viralité intégrée au produit

| Boucle | Existe ? | Ce qu'il faut ajouter (proposition, à maquetter) |
|---|---|---|
| **Lien de draft partagé à l'adversaire** | **Oui** (sans compte, lien spectateur aussi) | Après la draft, pour le capitaine B : une ligne discrète « Drafté avec Ascend. Ton équipe aussi ? » vers `/gestion-equipe-lol`. Pas de pop-up, pas de blocage |
| **Bot Discord** | Oui : annonce hebdo des gagnants avec leur carte (`awardAnnouncements.ts`), rappels de tâches, demandes d'accès | Une mention `asc3nd.app` dans le pied des messages du bot ; le **récap hebdo** de la roadmap (MVP, Grinder, Addicted) est le meilleur format à partager |
| **Cartes d'export pour les réseaux** | Maquette validée le 12/12, en développement | Un petit `asc3nd.app` dans un coin de la carte, désactivable dans l'offre payante ; pseudos adverses masqués par défaut (déjà décidé) |
| **Récap hebdo** | Roadmap § 2 | Le jour où il existe, c'est le contenu S7 (§ 4) |
| **Lien d'invitation unique** | Code prêt | Le point d'entrée de chaque parrainage (§ 3.7) |

Ces ajouts touchent `src/` et `web/` : ils passent par une maquette, puis ton go, puis les sessions Front/Back. Rien n'est
fait ici.

### 3.7 Parrainage : une équipe invite une équipe

- **Mécanique proposée** : une équipe invite une autre équipe avec un lien. Quand l'équipe invitée est **activée** (5
  membres liés et un premier scrim ou une première session d'équipe dans les 14 jours), les deux reçoivent **1 mois
  d'offre Équipe**. Plafond : 6 mois gagnés par équipe et par an.
- **Pourquoi l'activation et pas l'inscription** : sinon, on paie des faux comptes.
- **Coût** : aucun euro, des mois offerts (≈ 10 € de manque à gagner par mois offert, tant qu'on n'est pas à la limite de
  l'infra).
- **Prérequis** : le système de paiement. Avant lui, le parrainage peut donner une place prioritaire dans la vague suivante.

### 3.8 Presse et sites esport FR

- **Cibles** : Millenium, Breakflip, Dexerto FR, Esports.net FR ; en EN, Dot Esports et Esports Insider, seulement plus tard.
- **Seulement avec une vraie nouvelle** : l'ouverture avec le Drafter gratuit pour les ligues amateurs, ou un premier
  bilan chiffré réel (S8).
- **Format** : un e-mail court, 5 captures (build de démo étiqueté), un lien, ton nom et pourquoi tu le fais. Un kit
  presse sur le site (logo, captures, texte de 100 mots, mention Riot).
- **Premières actions** : je rédige le communiqué et le kit ; tu choisis les destinataires et tu envoies.

---

## 4. Contenu : les 8 premières semaines après l'ouverture

**Règles de forme** : identité sobre et « gamer », jargon LoL en anglais (scrim, draft, review, shotcalling…), tutoiement,
pas d'emoji en rafale, pas de « révolutionnaire ». Captures et vidéos tirées du **build de démo, données fictives
étiquetées** ; jamais les vrais pseudos d'un joueur sans son accord. Chaque vidéo porte la mention légale Riot en description.

**Rythme** : 2 publications par semaine sur le Discord d'Ascend et un réseau (X ou Bluesky, à choisir), 1 vidéo courte
(30 à 45 s, verticale + horizontale), 1 action communautaire (ligue, créateur, Reddit). Tenable par une personne.

| Semaine | Thème | Publications | Exemple d'accroche | Action communautaire |
|---|---|---|---|---|
| **S1** | Ouverture | Annonce + vidéo « un scrim de A à Z » (Planning → salle de draft → session d'équipe) | « Ascend ouvre. Ton équipe organise ses scrims, drafte en ligne et garde ses stats, au même endroit. Gratuit pour commencer. » | Message aux ambassadeurs : « invitez l'équipe contre laquelle vous scrimez cette semaine » |
| **S2** | Drafter | Vidéo 30 s : envoi du lien adverse, draft fearless, journal de draft | « Ton adversaire de scrim reçoit un lien. Il drafte sans créer de compte. Timer serveur, fearless par défaut. » | Product Hunt (un seul lancement) ; proposition aux 2 ligues choisies |
| **S3** | Coachs | Post + capture : review envoyée au coach, son verdict, objectifs | « Ton joueur t'envoie sa review. Tu rends ton verdict dans l'app. Le Google Doc peut partir à la retraite. » | 5 messages aux coachs choisis |
| **S4** | Review solo | Vidéo : micro-review de 45 s guidée, Labo d'erreurs | « 3 moments, 1 erreur, 1 chose à travailler. La review d'une game en 5 minutes. » | Post de méthode sur r/summonerschool (si les règles le permettent) |
| **S5** | Essais | Capture de la fiche essai et de sa grille ; **comparaison de candidats seulement si publiée** | « Tes essais ont joué 3 games avec l'équipe. Les stats sont là, ta grille aussi. » | Serveurs LFT/LFP : un post dans le salon prévu |
| **S6** | Scouting | Vidéo : scouting léger d'une équipe adverse (démo), dossier adverse | « Avant le match de ligue : le champion pool de chaque adversaire, en quelques secondes. » | Retour aux ligues partenaires : premiers matchs draftés |
| **S7** | Récap de la semaine | Cartes exportées (si l'export est publié) ou annonce hebdo du bot | « MVP de la semaine, plus gros grinder : ton Discord le sait chaque lundi. » | Créateurs : leurs premières captures, s'ils veulent |
| **S8** | Bilan honnête | Post « 8 semaines d'Ascend » : chiffres SQL réels, ce qui a été corrigé grâce aux retours, la suite | « En 8 semaines : [N] scrims draftés, [N] équipes. Voici ce qu'on a corrigé grâce à vous. » *(les [N] viennent du SQL, sinon on n'en met pas)* | Presse FR si les chiffres le justifient |

**Cartes exportées** : utilisées dès qu'elles sont publiées (en développement au 12/12). Avant, on montre l'annonce hebdo
du bot, qui existe.

**Banque d'accroches à garder** (passées au contrôle anti-tics de la skill `copywriting`) :
- « Ton Discord garde les vocaux. Ascend garde le reste. »
- « Le scrim est à 21 h. La draft est déjà prête. »
- « Chaque game est enregistrée. Tu choisis lesquelles revoir. »
- « Aucune info pendant la partie. Tout le travail se fait après. »

---

## 5. Mesure

### 5.1 Objectifs reliés aux paliers du bilan

Rappel (`BILAN` § 5) : 500 € nets ≈ 800 € de chiffre d'affaires par mois. Grille proposée : Équipe 9,99 €, Structure
24,99 €, Joueur Pro 2,99 €, Coach 4,99 €.

| Horizon (après ouverture) | Équipes actives | Équipes payantes | Structures | Joueurs Pro | CA mensuel visé | Palier infra |
|---|---|---|---|---|---|---|
| M1 | 30 | 0 (paiement pas encore ouvert, ou fondateurs) | — | — | 0 € | ≈ 30 €/mois |
| M3 | 100 | 20 | 3 | 20 | ≈ 335 € | ≈ 30 à 60 € |
| **M6** | 200 | **50** | **10** | **70** | **≈ 960 €** → **≈ 500 € nets** | ≈ 60 à 120 € |
| M12 (si ça marche bien) | 450 | 110 | 20 | 150 | ≈ 2 050 € (objectif 2 000 €) | ≈ 120 à 135 € |

**Hypothèses** (à recaler avec les vraies mesures de S8) : 25 % des équipes actives passent payantes ; une équipe active
≈ 6 à 7 comptes ; le tarif fondateur (−50 %) réduit le CA des premières équipes : à intégrer une fois sa règle tranchée.
La commission coaching (8 %) n'est **pas** comptée : la place de marché n'existe pas encore.

Repère externe : HexCore revendique ~600 équipes. Viser 200 équipes actives en 6 mois sur la niche FR, c'est ambitieux
sans être absurde.

### 5.2 Indicateurs

| Indicateur | Définition | Cible de départ |
|---|---|---|
| Visites du site par source | Visites par page et par domaine référent | Suivi, pas de cible avant S4 |
| Demandes d'accès / inscriptions | Formulaire envoyé ; compte confirmé | Taux de confirmation ≥ 80 % (sinon problème SMTP) |
| **Activation joueur** | Dans les 7 jours : ≥ 1 partie enregistrée **et** ≥ 1 review (courte ou micro) | ≥ 40 % |
| **Activation équipe** | Dans les 14 jours : ≥ 5 membres liés **et** ≥ 1 scrim ou session d'équipe (Planning ou Drafter) | ≥ 50 % |
| **Rétention à 4 semaines** | Part d'une cohorte d'inscription encore active en semaine 4 (≥ 1 partie synchronisée ou 1 événement d'équipe) | Joueurs ≥ 30 %, équipes ≥ 60 % |
| Conversion | Équipes payantes / équipes actives depuis ≥ 30 jours | 25 % (hypothèse) |
| Boucle Drafter | Séries jouées contre une équipe sans compte → cette équipe inscrite dans les 30 jours | Suivi ; c'est l'indicateur qui dit si 3.6 marche |
| Churn | Abonnements arrêtés dans le mois | < 8 % par mois |

### 5.3 Mesurer sans pistage intrusif

- **Site** : comptage **côté serveur** dans le worker `ascend-site` (page, domaine référent, paramètre `?ref=`), agrégé par
  jour. Pas de script tiers, pas de cookie, pas d'adresse IP conservée. Alternative sans code : les statistiques de zone
  Cloudflare, déjà disponibles. *Si un jour on ajoute Cloudflare Web Analytics (script, sans cookie), il faut l'ajouter à la
  CSP du site, sinon il sera bloqué.*
- **Attribution** : les liens qu'on diffuse portent `?ref=` (`ref=ligue-x`, `ref=reddit-ss`, `ref=createur-y`) ; le champ
  « Comment as-tu connu Ascend ? » du formulaire ; le lien d'invitation, qui dit déjà qui a invité qui. Rien d'autre.
- **Produit** : requêtes SQL d'agrégats sur la base (comptes, groupes, séries Drafter, sessions), lancées une fois par
  semaine par le Chief, qui ne garde que des **nombres**. Aucun outil d'analytics tiers dans l'app, aucun pixel publicitaire.
- **Ce qu'on ne fera pas** : pas de Meta Pixel, pas de Google Analytics, pas d'enregistrement de sessions, pas de suivi
  individuel du parcours. Ça colle aux textes légaux actuels et au RGPD sans bandeau cookies.
- **Revue** : un tableau de 8 lignes chaque lundi (inscriptions, activations, rétention de la cohorte S-4, conversions, top
  3 des sources). Une décision par semaine au plus : on garde, on coupe ou on double un canal.

---

## 6. Budget

**Par défaut : 0 €.** Tout le plan ci-dessus tient sans dépense marketing.

Dépenses qui pourraient valoir le coup, **chiffrées à part, aucune engagée** (montants indicatifs, à revérifier avant
toute décision ; le plafond est le tien) :

| Dépense | Montant indicatif | Pour quoi | Quand | Avis |
|---|---|---|---|---|
| Cloudflare Workers Paid | 5 $/mois | **Infra, pas marketing** : sans lui, le relais Riot coupe vers 80 actifs | Vague 2 | Nécessaire ; dépasse ton plafond de 2 € |
| Vidéo sponsorisée d'un créateur FR moyen | ~50 à 200 € la vidéo, très variable | Une démo par quelqu'un que les équipes écoutent | Après S8, si la rétention tient | Seulement si l'activation est bonne ; sinon on paie pour des gens qui partent |
| Dotation d'un tournoi partenaire (abonnements offerts) | 0 € en argent (mois d'offre Équipe) | Visibilité dans une ligue | S2 à S6 | Gratuit en argent, à privilégier |
| Publicité payante (Reddit, Meta, Google) | — | — | — | **Déconseillé** : petite niche, pistage requis, coût par équipe activée inconnu |

---

## 7. Règles

1. **Jamais de faux** : pas de faux avis, faux témoignages, faux comptes, faux chiffres. Un chiffre publié vient d'une
   requête SQL datée. Une citation publiée a l'accord écrit de son auteur.
2. **Règles Riot** :
   - la mention légale officielle (« Ascend isn't endorsed by Riot Games… ») sur le site, dans l'app et dans la
     description de chaque vidéo ;
   - aucun logo Riot ou League of Legends dans l'identité d'Ascend ; aucune formule qui laisse croire à un partenariat
     (« officiel », « approuvé par Riot ») ;
   - monétisation seulement après l'approbation de la clé de production, palier gratuit gardé, contenu payant
     **transformatif** (jamais la donnée brute) ;
   - tournois : pas de frais d'entrée ni de gains en argent sans avoir relu les règles Riot sur les tournois communautaires.
3. **Pas de spam** : lire les règles de chaque serveur et de chaque sub avant de poster ; participer d'abord ; un seul post
   par communauté et par nouvelle ; jamais de message privé non sollicité en masse.
4. **Contenu transformatif** : on montre l'analyse, la méthode, l'organisation ; pas de captures de stats brutes Riot
   présentées comme le produit.
5. **Vie privée** : pas de vrais pseudos sans accord (les cartes masquent les adversaires par défaut), pas de données de
   bien-être dans aucun contenu, jamais.
6. **Concurrents** : on ne les nomme pas dans les posts. Les comparaisons restent internes et datées.
7. **Publicité déclarée** : tout créateur payé ou avantagé affiche la mention exigée par la loi.
8. **Ta voix, ton compte, ton go** : chaque post, message ou envoi est rédigé ici puis validé et publié par toi.

---

## 8. Questions à trancher (5)

1. **Prix de l'offre Équipe** : la grille du 12/12 dit 9,99 €/mois, HexCore affiche 7,99 €. On garde 9,99 € en misant sur
   la couverture plus large (joueur + coach + équipe), ou on s'aligne (par exemple 7,99 €) pour enlever l'objection du prix ?
2. **Tarif fondateur** : −50 % à vie, pour qui ? Seulement les équipes de la bêta, ou aussi les 3 premières vagues (≈ 40
   équipes) ? Ça pèse sur le palier de 500 € nets.
3. **Cloudflare Workers Paid (5 $/mois)** : il dépasse ton plafond de 2 € mais devient nécessaire vers 80 actifs. D'accord
   pour l'activer au début de la vague 2 ?
4. **Ton visage dans la com** : tu parles en ton nom (« je fais Ascend par passion ») dans les posts et vidéos, ou la
   marque seule ? Le récit du fondateur aide beaucoup en communauté amateur, mais c'est ton choix.
5. **Langue et réseau** : FR seul pendant les 8 semaines puis EN, ou les deux dès l'ouverture ? Et quel réseau en plus du
   Discord : X, Bluesky, TikTok/Shorts ?

---

## 9. Les 3 actions prioritaires des 30 jours après l'ouverture

1. **Faire entrer les équipes entières des vagues 1 et 2** et mesurer leur activation chaque lundi ; corriger ce qui
   bloque avant d'ouvrir plus grand.
2. **Signer 1 ou 2 ligues amateurs FR** avec le Drafter gratuit et l'import de leur bracket : c'est le canal où chaque match
   montre Ascend à deux équipes.
3. **Rendre la boucle du Drafter visible** (ligne discrète pour le capitaine adverse, `?ref=` sur ses liens) et suivre
   combien d'équipes adverses s'inscrivent dans les 30 jours.
