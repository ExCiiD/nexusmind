# Lien d'invitation unique (design, 02/12/2026)

Demande utilisateur : « je veux un générateur de lien d'invitation unique spécial (donne le code, unique et pas
réutilisable, directement quand le joueur clique dessus, il a juste à créer un compte mail/mdp et télécharger
Ascend) ».

**Statut :** code écrit, **rien n'est appliqué ni déployé**. Trois éléments attendent la revue Cyber puis le feu
vert de l'utilisateur : la migration, la fonction Edge et le déploiement du site.

## Parcours

1. **Création.** Paramètres › Comptes › « Inviter sur Ascend » › **Générer un lien**. L'app appelle
   `public.create_access_invite_link()`. Le lien `https://asc3nd.app/invite#<jeton>` est copié dans le
   presse-papiers ; c'est la seule fois où le jeton existe en clair.
2. **Ouverture.** Le joueur ouvre le lien. La page `/invite` lit le jeton dans le fragment (après `#`), puis l'efface
   de la barre d'adresse et de l'historique. Elle appelle ensuite `POST /api/invite/check`, et le Worker répond
   valide, déjà utilisé, expiré ou invalide.
3. **Inscription.** Si le lien est valide, la page affiche « Tu es invité sur Ascend » et un formulaire e-mail + mot
   de passe. Le joueur ne saisit jamais de code. L'envoi passe par `POST /api/invite/redeem`. Le Worker transmet à la
   fonction Edge `redeem-invite-link`, qui consomme l'invitation puis crée le compte.
4. **Après l'inscription.** La page affiche « Télécharger Ascend » (dernier installeur de la release GitHub, comme
   l'accueil) et « Ouvrir l'app web ».

## Choix de sécurité

- **Jeton :** 32 octets de `gen_random_bytes` (pgcrypto), encodés en base64url (43 caractères, 256 bits).
  - La base ne garde que `sha256(jeton)` en hexadécimal (`token_hash`) ; le jeton en clair n'est jamais stocké.
  - Le Worker calcule le hash, et seul ce hash part vers Supabase.
- **Fragment plutôt que chemin :** un jeton dans `/invite/<jeton>` finirait dans les journaux de requêtes de
  Cloudflare, et un jeton en paramètre `?` aussi. Le fragment `#` n'est jamais envoyé au serveur.
  - Le jeton ne voyage que dans le corps JSON d'une requête POST.
  - La page efface le fragment (`history.replaceState`) et sert `Referrer-Policy: no-referrer`.
- **Usage unique, atomique :** `public.claim_invite_link(hash, e-mail)` fait un seul
  `update … where used_at is null and not revoked and expires_at > now() returning id`.
  - Deux clics simultanés : un seul obtient la ligne. Le second lit « déjà utilisé ».
  - Si la création du compte échoue ensuite (e-mail déjà inscrit, erreur Auth), `release_invite_link` libère le
    lien. Le lien reste donc valable pour un nouvel essai.
- **Pas de clé `service_role` dans le Worker du site** (règle Cyber M1, 29/11) :
  - la vérification passe par la clé publiable et la RPC `invite_link_status(hash)` ;
  - la création de compte se fait dans la fonction Edge (clé `service_role` côté Supabase).
  - Le Worker s'authentifie auprès de la fonction Edge avec le secret partagé `INVITE_LINK_SECRET`, comparé en temps
    constant. La fonction n'accepte pas d'appel direct depuis un navigateur.
- **Échec fermé :** un lien révoqué, expiré, inconnu ou mal formé n'ouvre rien.
  - `invite_link_status` ne parle que du hash demandé ; elle ne révèle rien sur les autres invitations.
  - Un lien révoqué répond « invalide », comme un lien inconnu.
- **Limites de débit, à trois niveaux :**
  - règle WAF Cloudflare sur `/api/invite/*` (à ajouter à la règle existante de `/api/access`) ;
  - 10 échecs par IP et par heure (hash d'IP salé), dans `access_invite_attempts` ;
  - plafond global d'échecs, comme `redeem-invite`.
- **CSP de la page :** `default-src 'self'; script-src 'self'; connect-src 'self'; form-action 'self';
  frame-ancestors 'none'; base-uri 'none'` ; page en `noindex`.
- **Mot de passe :** 8 à 72 caractères (limite de bcrypt), vérifié par le Worker et par la fonction Edge.
- **Confirmation de l'e-mail :** comme le flux actuel `redeem-invite`, le compte est créé avec
  `email_confirm: true`. Avoir le lien vaut accès. Si Cyber préfère une vraie confirmation, il faut passer à
  `generateLink('signup')` et à un e-mail.
  - **Point à trancher par Cyber.**
- **Droits et quota :** mêmes droits que les codes. `create_access_invite` est réservé aux admins de l'app sur la
  prod (vérifié le 02/12), sans quota par utilisateur, contrairement à ce que dit la demande.
  - Les liens suivent la même règle (admins), avec un quota en plus : 20 liens en attente au maximum par admin.
  - Expiration : 14 jours par défaut, 30 au maximum.
- **Liste et révocation :** chaque admin voit ses liens (en attente, utilisé, expiré, révoqué) dans la carte, et peut
  révoquer un lien en attente. La politique RLS de lecture est limitée à ses propres lignes. Le hash n'est jamais
  renvoyé au client.

## Fichiers

| Élément | Fichier | État |
| --- | --- | --- |
| Migration | `supabase/migrations/20261202170000_access_invite_links.sql` | écrite, non appliquée |
| Fonction Edge | `supabase/functions/redeem-invite-link/index.ts` | écrite, non déployée |
| Site : routes API | `site/inviteHandler.ts`, `site/worker.ts` | écrites, non déployées |
| Site : page | `site/src/pages/invite.mjs`, `site/src/client/invite.js`, `site/build.mjs` (en-têtes) | écrites |
| App | `src/lib/accessCore.ts`, `electron/main/ipc/cloud.ipc.ts`, preload, `web/src/api.ts`, carte des Paramètres | écrites |

## À faire au déploiement (après revue Cyber et feu vert utilisateur)

1. Appliquer la migration.
2. Déployer la fonction Edge `redeem-invite-link` avec `verify_jwt = false` (le Worker s'authentifie par `INVITE_LINK_SECRET`, Cyber IN3), avec le secret `INVITE_LINK_SECRET` (le sel d'IP est `ACCESS_IP_SALT`, déjà posé dans le Worker du site).
3. Poser `INVITE_LINK_SECRET` (le même) dans les secrets du Worker du site, puis le déployer.
4. Étendre la règle WAF de `/api/access` à `/api/invite/*`.

## Revue Cyber (03/12)

OK. IN1 corrigé (un e-mail déjà inscrit compte comme tentative ratée). IN2 corrigé (fragment mal formé géré ; anon sans accès à la table, `token_hash` non lisible). IN3 : `verify_jwt = false`, règle WAF, politique de confidentialité complétée (mot de passe). Points tranchés : fragment #, `email_confirm: true`, 20 liens et 14 jours.
