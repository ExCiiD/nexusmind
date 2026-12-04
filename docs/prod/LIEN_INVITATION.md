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

## Mise en ligne en bêta fermée (04/12) : liste exacte, dans l'ordre

Tout ce qui touche la prod. Rien n'est fait : le Chief applique après le feu vert de l'utilisateur. Les commandes
PowerShell partent du dossier du projet (`D:\DEV\NexusMind\NexusMind`) et utilisent le wrangler déjà installé
(`cloudflare/discord-bot/node_modules`), pas `npx`.

1. **Redéployer `redeem-invite`** (`supabase/functions/redeem-invite/index.ts`) avec `verify_jwt = false`, comme
   aujourd'hui (version 4).
   - C'est le correctif de la bêta fermée : un code de groupe ne crée plus de compte et répond comme un code invalide.
   - Il ne dépend d'aucune autre étape. À faire en premier : c'est lui qui ferme l'accès.
   - Les origines CORS par défaut ajoutent `https://app.asc3nd.app` et `https://asc3nd.app`. Si le secret
     `INVITE_ALLOWED_ORIGINS` est posé, il l'emporte : vérifier qu'il contient ces deux adresses.
2. **Appliquer la migration `supabase/migrations/20261202170000_access_invite_links.sql`.**
   - Elle ne dépend pas des migrations 20261203150000 et 20261203160000, toujours en attente.
   - Rollback : `supabase/rollback/20261202170000_rollback.sql`.
3. **Générer le secret partagé**, 64 caractères hexadécimaux, une seule fois. Garde la valeur pour les étapes 4 et 6.

   ```powershell
   $b = New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); $secret = -join ($b | ForEach-Object { $_.ToString('x2') })
   ```

4. **Poser `INVITE_LINK_SECRET` côté Supabase.** Tableau de bord → Edge Functions → Secrets, ou
   `supabase secrets set INVITE_LINK_SECRET=…`.
5. **Déployer la fonction Edge `redeem-invite-link`** (`supabase/functions/redeem-invite-link/index.ts`) avec
   `verify_jwt = false` (Cyber IN3 : le Worker s'authentifie par le secret).
6. **Poser le même secret dans le Worker du site**, depuis le dossier `site`. `ACCESS_IP_SALT` est déjà posé.

   ```powershell
   $secret | node ..\cloudflare\discord-bot\node_modules\wrangler\bin\wrangler.js secret put INVITE_LINK_SECRET
   ```

7. **Construire puis déployer le site.** Faire `npm run site:build` à la racine, puis, depuis `site`,
   `node ../cloudflare/discord-bot/node_modules/wrangler/bin/wrangler.js deploy`. Le site déployé porte toutes ses
   modifications en attente, pas seulement la page `/invite`.
8. **Étendre la règle WAF existante.** Le plan gratuit n'a qu'une règle de limitation de débit. Chemin : Cloudflare →
   `asc3nd.app` → Security → WAF → Rate limiting rules → la règle de `/api/access` → Edit. Nouvelle expression :
   `(http.request.method eq "POST" and (http.request.uri.path eq "/api/access" or starts_with(http.request.uri.path, "/api/invite/")))`.
   Seuil inchangé : 3 requêtes par 10 secondes.
9. **Vérifier après la mise en ligne**, sans créer de compte réel :
   - `redeem-invite` avec un code de groupe valide doit répondre `400 invalid_invite` ;
   - `/invite#<jeton inventé>` doit afficher « lien invalide » ;
   - un lien créé depuis la carte « Inviter sur Ascend » doit afficher le formulaire, puis être révoqué ;
   - `/auth/v1/settings` doit garder `disable_signup: true` (vérifié le 04/12).

Côté app, les textes passent avec la prochaine beta : la carte « Inviter sur Ascend » et l'écran de connexion, avec un
lien vers « Demander l'accès ». Une ancienne version affiche simplement « code invalide » pour un code de groupe.
