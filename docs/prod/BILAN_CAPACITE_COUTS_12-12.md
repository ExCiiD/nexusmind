# Bilan capacité, coûts et passage à l'échelle (12/12/2026)

> Chief, à la demande de l'utilisateur. Mesures du 12/12 : SQL sur la base de production, API Cloudflare (7 derniers jours).
> Appuis : `audits/AUDIT_SUPABASE_PRO.md` (29/11), `archive/RAPPORT_SUPABASE_WEB.md` (paliers de charge), `prod/PLAN_CLE_PROD.md`,
> `prod/PLAN_MONETISATION.md` (19/11). Les tarifs fournisseurs sont ceux connus fin 2026 : à revérifier avant tout engagement.
> Rien de ce document n'engage de dépense.

## 1. État aujourd'hui (mesuré)

| Brique | Plan | Usage réel | Limite incluse | Utilisé |
|---|---|---|---|---|
| Supabase (base, auth, temps réel, fonctions) | **Pro, 25 $/mois**, instance Micro (1 Go RAM, 60 connexions) | base 36 Mo, fichiers 0,9 Mo, 7 comptes, 5 actifs sur 30 jours, 2 groupes | 8 Go de base, 100 Go de fichiers, 100 000 MAU, 250 Go d'egress | < 1 % |
| Cloudflare Workers (relais Riot, site, web app, bot, Drafter) | gratuit | ~42 000 requêtes / 7 jours, soit ~6 000 / jour (relais Riot : 32 000) | 100 000 requêtes / jour | ~6 % |
| Cloudflare Durable Objects (salles de draft, budget Riot) | gratuit | ~29 000 requêtes / 7 jours, soit ~4 100 / jour | 100 000 / jour | ~4 % |
| Cloudflare R2 (cache des matchs Riot) | gratuit | 550 Mo, 3 042 matchs | 10 Go | 5,5 % |
| Clé Riot | **Personal** | partagée par toute l'app | **100 requêtes / 2 min par région** | **le vrai goulot** |
| GitHub (releases), site, domaine | gratuit, sauf le domaine | — | — | — |

**Coût mensuel actuel pour Ascend : environ 25 €** (Supabase Pro) **+ environ 1,5 €** (domaine `.app`, ~18 €/an).
Attention : NatFitSport tourne dans la même organisation Supabase ; sa propre instance (~10 $/mois) est facturée en plus,
mais ce n'est pas un coût d'Ascend.

## 2. Combien d'utilisateurs aujourd'hui ?

Le serveur n'est pas la limite. **La clé Riot Personal l'est.**

- **Avec la clé Personal (aujourd'hui)** : ~100 requêtes Riot toutes les 2 minutes pour tout le monde. Une fin de partie coûte
  3 à 5 requêtes, un scouting léger ~15, un full scouting ~1 600. En pratique : **environ 20 à 40 joueurs actifs** qui jouent
  en même temps sans attente notable, à condition que le scouting reste en mode léger. Au-delà, tout ralentit pour tout le monde.
  Et la clé Personal est interdite pour un usage public : l'ouverture de la bêta doit rester raisonnable tant que la clé de
  production n'est pas obtenue.
- **Avec la clé de production** (~50 requêtes / s, 250 fois plus) : la limite redevient le serveur, voir le tableau suivant.

### Paliers avec la clé de production

« Actifs » = comptes qui utilisent l'app dans le mois, ~20 % connectés en même temps aux heures de pointe.

| Actifs | Supabase | Cloudflare | Autres | **Total infra / mois** |
|---|---|---|---|---|
| ≤ 80 | Pro + Micro : 25 $ | gratuit | domaine | **≈ 25 €** |
| 80 à 300 | Pro + Micro : 25 $ | **Workers Paid 5 $** (le relais Riot dépasse 100 000 requêtes / jour vers 80-100 actifs) | e-mails : gratuit (voir § 4) | **≈ 30 €** |
| 300 à 1 000 | Pro + **Small** : ~30 $ | Workers Paid 5 à 10 $, R2 ~1 $ | e-mails ~20 $ | **≈ 55 à 65 €** |
| 1 000 à 3 000 | Pro + **Medium** : ~85 $ | 10 à 20 $ | e-mails ~20 $, signature de l'installeur ~10 $ | **≈ 120 à 135 €** |
| 3 000 à 10 000 | Pro + **Large** : ~135 $, egress à surveiller | 20 à 50 $ | ~30 $ | **≈ 180 à 250 €** |

Lecture : **le coût par utilisateur actif baisse quand on grandit**, de ~0,30 € à 300 actifs à ~0,03 € à 5 000. L'essentiel du
calcul (enregistrement, review, détection) tourne sur le PC du joueur : c'est ce qui rend Ascend peu cher à héberger.

## 3. Ce que la roadmap change côté coûts

| Brique de la roadmap | Effet sur l'infra |
|---|---|
| 1. Coaching coach-élève, objectifs mesurables | Faible : quelques tables, des lectures ciblées. |
| 1. Annonces de coaching et paiement sur la plateforme | Pas de coût serveur, mais des **frais de paiement** et du travail légal (§ 5). |
| 1.2 Structures, interactions entre groupes | Faible à moyen : plus de lectures croisées, RLS plus complexe. |
| 1.3 Mercato public, fiches joueur, classements | **Moyen** : pages publiques lues sans compte. À servir depuis le cache Cloudflare (gratuit), pas depuis Supabase à chaque visite. |
| 1.5 Vouchs, 1.6 matchmaking de scrims, 1.7-1.8 tournois, trophées, cartes | Faible : tables et calculs ponctuels (classements recalculés par une tâche planifiée, pas à chaque vue). |
| 1.4 / 2. Bot Discord plus riche, récap hebdo avec images | Faible si les images sont générées une fois par semaine et mises en cache. |
| Web app ≈ desktop | **Le plus gros risque** : ce que le desktop calcule gratuitement en local passerait sur le serveur. Règle proposée : le web lit des résultats déjà calculés, le calcul lourd reste local. |
| 3. Transcription audio sans IA | Local uniquement : aucun coût serveur s'il tourne sur le PC (CPU, pas de GPU sans accord). |
| 4. Annonces LFT publiques | Faible, en cache. |
| 5. Tempo et dead tempo | Local (timelines déjà chargées) : aucun coût. |
| 6. Import de .rofl extérieurs, exports | Local : aucun coût. |
| 7. Extension YouTube | Aucun coût serveur. |

Avec ces règles (cache public, calcul lourd en local), la roadmap reste dans les paliers du § 2. **Sans elles, le web app
lourd pourrait multiplier la facture Supabase par 2 à 4 à partir de ~1 000 actifs.**

## 4. Points à régler avant d'ouvrir à beaucoup plus de monde

1. **Clé de production Riot** : le vrai déblocage (dossier prêt : `prod/DEMANDE_CLE_PROD.md`). Relancer Riot si rien après 1 mois.
2. **E-mails d'inscription** : le serveur d'e-mails par défaut de Supabase est limité à quelques e-mails par heure. Avec des
   dizaines d'inscriptions, des confirmations se perdent. Brancher un SMTP (Resend ou Brevo, gratuits jusqu'à ~100 à 300 e-mails /
   jour). Configuration à vérifier dans le tableau de bord.
3. **Cloudflare Workers Paid (5 $)** vers 80 actifs, sinon le relais Riot coupe en fin de journée (100 000 requêtes / jour).
4. **Signature de l'installeur** (décision : à 300 utilisateurs) : Azure Trusted Signing ~10 $/mois, ou certificat OV ~200 à 400 €/an.
5. **Supabase** : surveiller la RAM et le CPU de l'instance dans le tableau de bord ; passer en Small vers 300 actifs.

## 5. Paiements et modèle économique

### Objectif de l'utilisateur
- Prix bas et accessibles au plus grand nombre.
- **Au minimum 500 € par mois dans la poche**, et **2 000 € par mois avant impôts et cotisations** si ça marche très bien.

### Ce que coûte un euro encaissé (ordres de grandeur, à vérifier)
- **Frais de paiement** : marchand de référence (Paddle, Lemon Squeezy) ~5 % + 0,50 € par transaction, TVA européenne gérée
  par eux. Pour la place de marché du coaching (argent reversé aux coachs) : **Stripe Connect**, ~1,5 % + 0,25 € par carte
  européenne plus ~0,25 % pour les reversements, mais la TVA est alors à ta charge : à voir avec un comptable.
- **Statut** : micro-entreprise (le plus simple). Cotisations sociales d'environ **21 à 26 %** du chiffre d'affaires selon
  l'activité, plus l'impôt (option versement libératoire ~1 à 2 %). Vérifier les taux 2027 sur urssaf.fr.
- **Abonnements annuels** : moins de frais par transaction (1 paiement au lieu de 12).

### Calcul simple
Revenu net ≈ chiffre d'affaires × ~0,70 (après ~5 % de frais et ~25 % de cotisations) − infra.
- **500 € nets** ≈ **≈ 800 € de chiffre d'affaires par mois** (infra ~40 € à ce palier).
- **2 000 € avant impôts et cotisations** = 2 000 € de chiffre d'affaires, soit ≈ 1 350 € nets.

### Grille proposée (plus basse que celle du 19/11, pour rester très abordable)

| Offre | Prix | Pour qui | Ce que ça débloque (en restant transformatif, règle Riot) |
|---|---|---|---|
| Gratuit | 0 € | tout le monde | cœur individuel (enregistrement, review, plan), 1 groupe, LFT, Planning, scouting léger |
| **Joueur Pro** | **2,99 €/mois** ou 24,99 €/an | joueurs | historique et analyses sur la saison, tempo et dead tempo, exports |
| **Équipe** | **9,99 €/mois** ou 89 €/an, pour tout le roster (≈ 1,25 € par joueur) | owners de groupe | full scouting, stats collectives saison, Drafter complet, évaluations, bot Discord complet, rapports hebdo |
| **Structure** | **24,99 €/mois** ou 229 €/an, jusqu'à 3 groupes | structures | tout Équipe pour chaque groupe, interactions entre groupes, inhouses et tournois internes |
| **Coach** | **4,99 €/mois** ou gratuit au-delà d'un seuil de ventes | coachs | groupes coach-élèves, objectifs mesurables, fiche d'annonce |
| Commission coaching | **8 %** par séance vendue | coachs | paiement, mise en relation, suivi |

### Combien de clients pour atteindre les objectifs (exemples)

| Objectif | Exemple de mélange | Chiffre d'affaires |
|---|---|---|
| **500 € nets** (~800 € CA) | 45 équipes + 8 structures + 60 joueurs Pro + 2 000 € de coaching vendus | 450 + 200 + 180 + 160 ≈ **990 €** |
| **2 000 € CA** | 110 équipes + 20 structures + 150 joueurs Pro + 5 000 € de coaching | 1 100 + 500 + 450 + 400 ≈ **2 450 €** |

À ces volumes (≈ 600 à 2 000 actifs), l'infra coûte **≈ 60 à 135 €/mois** : couverte dès les premières dizaines d'abonnés.

### Préalables
- Clé de production Riot obtenue, et monétisation conforme aux règles Riot : ne jamais vendre la donnée brute, garder un palier
  gratuit, rien qui ressemble à du jeu d'argent (tournois à frais d'entrée → à vérifier avec les règles Riot sur les tournois).
- Statut (micro-entreprise), CGV, droit de rétractation, politique de remboursement.
- Place de marché du coaching : vérification des coachs, litiges, reversements : le plus gros chantier légal de la roadmap.

## 6. En résumé

- **Aujourd'hui** : ~25 €/mois, serveurs utilisés à moins de 6 %. **La seule vraie limite est la clé Riot Personal.**
- **Avec la clé de production** : ~30 € jusqu'à 300 actifs, ~60 € jusqu'à 1 000, ~130 € jusqu'à 3 000, ~250 € jusqu'à 10 000.
- **Rentabilité** : ~800 € de chiffre d'affaires par mois suffisent pour 500 € nets ; atteignable avec ~45 équipes, quelques
  structures et un peu de coaching, à des prix très bas.
