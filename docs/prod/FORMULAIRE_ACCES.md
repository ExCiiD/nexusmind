# Formulaire « Demander l'accès » : mise en service

Décision du 29/11 (S-2), revue Cyber dans `docs/AUDIT_SECURITE.md`. Coût : 0 € (plan Workers gratuit, quelques Ko dans Supabase).

Le formulaire du site envoie la demande au Worker du site (`site/accessHandler.ts`). Le Worker appelle la fonction
`public.submit_access_request()` avec la clé publique de Supabase et un jeton secret. Le bot Discord publie chaque
nouvelle demande (Riot ID, région, rôle, numéro de la demande) dans un salon privé, puis efface lui-même ce message au
bout de 175 jours. La base supprime la demande au bout de 180 jours.

## Ordre de mise en service

### 1. Le Chief applique la migration (après ton feu vert)

`supabase/migrations/20261130090000_access_requests.sql`. Retour arrière : `supabase/rollback/20261130090000_rollback.sql`.

### 2. Toi : créer les deux secrets du Worker

Dans un terminal PowerShell, depuis le dossier `site` du projet. Les commandes marchent avec Windows PowerShell 5.1, sans openssl, et utilisent le wrangler déjà installé dans le projet (pas `npx`, qui le téléchargerait).

Fabriquer le jeton et son empreinte :

```powershell
$b = New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); $token = -join ($b | ForEach-Object { $_.ToString('x2') })
```

```powershell
$hash = -join ([Security.Cryptography.SHA256]::Create().ComputeHash([Text.Encoding]::UTF8.GetBytes($token)) | ForEach-Object { $_.ToString('x2') }); $hash
```

Donne la valeur affichée (`$hash`, 64 caractères) au Chief pour l'étape 3. L'empreinte ne permet pas de retrouver le jeton.

Envoyer le jeton au Worker :

```powershell
$token | node ..\cloudflare\discord-bot\node_modules\wrangler\bin\wrangler.js secret put ACCESS_FORM_TOKEN
```

Fabriquer et envoyer le sel des adresses IP :

```powershell
$b = New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); -join ($b | ForEach-Object { $_.ToString('x2') }) | node ..\cloudflare\discord-bot\node_modules\wrangler\bin\wrangler.js secret put ACCESS_IP_SALT
```

Le jeton ne doit être écrit nulle part ailleurs. Pour le changer plus tard, refais ces commandes puis l'étape 3.

### 3. Le Chief enregistre l'empreinte du jeton

Dans l'éditeur SQL de Supabase, avec la valeur `$hash` de l'étape 2 :

```sql
insert into private.access_form_secret (id, token_sha256) values (true, '<les 64 caractères>')
on conflict (id) do update set token_sha256 = excluded.token_sha256;
```

Tant que cette ligne manque, toutes les demandes sont refusées (le formulaire répond « réessaie plus tard »).

### 4. Toi : le salon Discord

Crée un salon privé (staff seulement) où le bot peut écrire. Clic droit sur le salon, « Copier l'identifiant » (mode
développeur de Discord activé), puis mets la valeur dans `cloudflare/discord-bot/wrangler.toml` :
`ACCESS_REQUESTS_CHANNEL_ID = "…"` (ligne déjà prévue, à décommenter). Le bot a besoin de « Voir le salon » et
« Envoyer des messages » dans ce salon. « Gérer les messages » n'est pas nécessaire : il n'efface que ses propres messages.

### 5. Toi ou le Chief : la règle anti-rafale Cloudflare (Cyber M3)

Tableau de bord Cloudflare → domaine `asc3nd.app` → Security → WAF → onglet « Rate limiting rules » → « Create rule » :

| Champ | Valeur |
| --- | --- |
| Rule name | `access-form` |
| If incoming requests match | Custom expression : `(http.request.uri.path eq "/api/access" and http.request.method eq "POST")` |
| With the same characteristics | IP (seul choix du plan gratuit) |
| When rate exceeds | 3 requests / 10 seconds (seule période du plan gratuit) |
| Then take action | Block |
| For duration | 10 seconds (seule durée du plan gratuit) |

Gratuit : le plan Free inclut une règle de ce type. Elle bloque les rafales avant le Worker, donc sans consommer le quota de
100 000 requêtes par jour partagé avec le relais Riot, l'app web et le bot. Les plafonds de la base (3 par heure et par
connexion, 300 par jour en tout) font le reste.

### 6. Le Chief déploie le site puis le bot

Site : `npm run site:build`, puis depuis `site` : `node ../cloudflare/discord-bot/node_modules/wrangler/bin/wrangler.js deploy`.
Bot : depuis `cloudflare/discord-bot` : `node node_modules/wrangler/bin/wrangler.js deploy`.

Test : envoyer une demande depuis https://asc3nd.app/#acces, vérifier la ligne dans `public.access_requests` puis le
message du bot (au plus 15 minutes plus tard).

## Ce qui reste volontairement hors du lot

- **Cyber L5** : une requête sans en-tête Origin ni Sec-Fetch-Site (un script, pas un navigateur) est acceptée. Un
  navigateur envoie toujours l'un des deux, donc ce n'est pas une faille CSRF. Un script passe de toute façon par le
  jeton côté Worker, la règle anti-rafale et les plafonds de la base. La refuser ne protégerait rien de plus.
- Le message Discord reste dans le salon configuré au moment de l'envoi : si tu changes de salon, le bot essaie de
  l'effacer dans le nouveau, Discord répond « introuvable » et la demande est purgée normalement (l'ancien message
  reste, à effacer à la main).
