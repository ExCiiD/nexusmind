# Site vitrine v2 — preuves (29/11)

Refonte du site `site/` d'après la maquette validée `docs/design/refonte-ui/v2/31-site-vitrine.png`.
Rien n'est déployé ni commité.

## Captures

- `fr-375.png`, `fr-1280.png`, `fr-1920.png`, `en-375.png`, `en-1280.png`, `en-1920.png` : pages entières.
- `compare-maquette-fr-1440.png` : la maquette et le site FR côte à côte, à 1440.
- `checks.json` : mesures brutes. Script : `_scripts/site-v2-shots.mjs` (sert `site/public` avec `site/serve.mjs`, en-têtes de production).

## Mesures (Edge, local)

- LCP de 112 à 148 ms, sauf la première page chargée à froid (FR 375 : 496 ms). CLS 0 partout.
- Aucun débordement horizontal ; axe-core : 0 violation (FR et EN, 375 et 1280).
- La CSP stricte est inchangée (`script-src 'self'`). Les messages de console à 375 et 1280 viennent du test lui-même : la CSP bloque le script axe injecté, comme prévu. axe tourne ensuite dans un contexte qui contourne la CSP, pour le test seulement.
- Polices : Big Shoulders seulement pour le logo et le H1, Sofia Sans et Sofia Sans Condensed pour tout le reste ; aucune capitale.
- Version : une seule, `1.0.0-beta.29`, lue dans `site/src/release.mjs` (section d'accès et JSON-LD).
- Anciennes pages produit : `/entrainement-solo`, `/environnement-equipe`, `/en/solo-training`, `/en/team-environment` (et leurs `.html`) répondent 301 vers l'accueil de leur langue (`site/public/_redirects`).

## À fournir avant publication (marqués ‹…› sur la page)

Le build refuse ces textes : `npm run site:build` échoue tant qu'ils restent. `npm run site:build -- --draft` construit un aperçu qui les montre en pointillés orange.

1. ~~**Back** : confirmer « n'injecte rien »~~ : **fait le 30/11**. Back l'a confirmé après audit du code, et les phrases exactes transmises par le Chief sont dans `faq.items[0]` ; la ligne sous le CTA dit « Ascend ne touche pas au client du jeu ». Le build refuse désormais « approuvé par Riot », « Vanguard-safe » et « zéro impact » (sauf la mention légale « n'est pas approuvé par Riot Games »).
2. ~~**L'utilisateur** : le lien vers la règle de Riot~~ : **fait le 30/11**. Le lien https://developer.riotgames.com/policies/general a été confirmé par l'utilisateur ; la FAQ dit « Ascend respecte les règles de Riot pour les applications tierces » (EN « Ascend follows Riot's rules for third-party apps »), avec le lien sur ces mots.
3. ~~La mesure des FPS~~ : **retirée le 30/11** (décision : aucun chiffre de FPS sur le site). La question de la FAQ est supprimée.
5. **30/11, positionnement** : la page est restructurée autour de « tout ton post-game au même endroit ». Les étapes deviennent Enregistre → Revois et note → Suis ta progression ; la ligne annotée devient la section « Une partie revue » ; une section « Jamais fait de review ? » est ajoutée. Le H1 attend le choix de l'utilisateur parmi les variantes de `TITRES.md`. Le build passe sans `--draft` : il ne reste aucun texte à fournir.
4. **Plus tard** : une vraie capture de l'app refaite à la place de l'exemple dessiné du hero, qui porte aujourd'hui l'étiquette « Exemple » (S-1, R55).
