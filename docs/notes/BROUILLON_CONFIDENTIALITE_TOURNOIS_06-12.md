# Brouillon : politique de confidentialité, import de tournois (06/12/2026)

À valider par l'utilisateur avant de toucher `src/legal/privacy.fr.md` / `privacy.en.md` (version 0.3 → 0.4). Ce n'est pas un avis juridique.

## Ce qu'on a lu

- **Toornament** : CGU du 27/04/2021 (lien « Terms of use » de toornament.com/en_US/legal, PDF), droit français.
  - § 5 « Content » : les résultats et les informations sur les participants sont du « Content ». Une fois rendu public, « Toornament, and any other user of the Internet » peut y accéder, le partager et le redistribuer, gratuitement et sans limite de durée. C'est la clause qui nous couvre.
  - § 4 « License » : interdit de copier ou d'extraire le logiciel et le site eux-mêmes (le code), pas les données publiées.
  - § 8 : le site, ses bases de données et sa marque sont protégés. On ne reprend donc ni le nom ni le logo de Toornament dans l'extension, et on lit une page à la fois, à la demande.
  - Aucune clause sur le scraping, les robots ou les extensions.
  - § 7.2 : l'organisateur est responsable des données des participants qu'il collecte.
- **Leamateur (LEA, site espagnol)** : aucune page légale trouvée (pas de CGU, de mentions légales ni de politique de confidentialité ; le menu ne propose que Fixtures, Ranking, Playoffs, Tournaments, Teams). Aucune autorisation ni interdiction écrite. Le RGPD s'applique quand même aux Riot ID des joueurs.

## Le point qui compte : les Riot ID des adversaires

Les noms d'équipes, les scores et le bracket ne sont pas des données personnelles. **Les Riot ID et rôles des joueurs adverses le sont.** Ces joueurs n'ont pas de compte Ascend. Il faut donc :
- une base légale : l'intérêt légitime de l'équipe à préparer ses matchs (art. 6.1.f) ;
- ne garder que le nécessaire ;
- une durée limitée ;
- les en informer : ici dans la politique publique, puisqu'il est disproportionné de prévenir chaque joueur (art. 14.5.b).

**Idée de l'utilisateur (ne lire que les adversaires probables), affinée :** garder tout le bracket (équipes et scores, ce n'est pas personnel), mais **ne garder les rosters (Riot ID) que des équipes sur notre chemin**. C'est-à-dire notre poule, puis les équipes qu'on peut encore croiser au tour suivant. Les rosters des autres ne sont pas lus. On réduit les données personnelles au strict nécessaire sans cacher le bracket. En bonus, on fait moins d'appels (le point TV5 de Cyber disparaît pour les gros brackets).

## Texte proposé (à ajouter au § 3, liste « Ce que nous traitons »)

- **Tournois de l'équipe et leurs adversaires : nom des équipes, scores, tableau et poules, et pour les équipes que votre équipe peut rencontrer, le Riot ID et le rôle de leurs joueurs** — quand : Si le staff importe un tournoi depuis une page publique (Toornament, Leamateur ou un autre site, par l'extension Ascend ou un copier-coller) ou le saisit à la main — pourquoi : Préparer les matchs de l'équipe (adversaire du jour, OP.GG, scouting). Ces informations sont déjà publiées par l'organisateur du tournoi. Ascend ne les lit qu'à la demande du staff, page par page, et ne garde le roster que des équipes que la vôtre peut encore croiser.

## Texte proposé (à ajouter à la fin du § 3, après « Base légale »)

Pour les joueurs adverses d'un tournoi, qui n'ont pas forcément de compte Ascend, la base légale est l'intérêt légitime de l'équipe à préparer ses matchs (article 6.1.f du RGPD). Ces données viennent des pages publiques du tournoi. Un joueur peut demander leur suppression à exciid501@gmail.com.

## Texte proposé (à ajouter au § 5, « Qui voit quoi »)

- **Les membres du groupe** voient les tournois de l'équipe, y compris les rosters adverses importés. Jamais en dehors du groupe.

## Texte proposé (à ajouter au § 7, « Durées de conservation »)

- Rosters des équipes adverses d'un tournoi (Riot ID et rôles) : supprimés 6 mois après la fin du tournoi. Les noms d'équipes et les résultats restent dans l'historique du groupe.
- Lien reçu de l'extension de navigateur : gardé 10 minutes au plus sur votre ordinateur, puis effacé, qu'il ait été utilisé ou non.

## Texte proposé (à ajouter au § 4, « Ce qui ne quitte jamais votre ordinateur »)

- **L'extension de navigateur Ascend** lit uniquement l'onglet que vous lui demandez de lire, au moment du clic, et transmet le résultat à l'application installée sur votre ordinateur. Elle n'a accès à aucun autre site ni onglet et n'envoie rien à Ascend ni à personne. Elle écarte les adresses e-mail et numéros de téléphone visibles sur la page. Rien n'est enregistré avant que le staff confirme.

## À faire côté code si c'est validé

1. Ne lire et ne garder les rosters que des équipes sur notre chemin (poule, puis adversaires possibles au tour suivant), compléter au fil du tournoi.
2. Suppression automatique des rosters adverses 6 mois après `ends_on` / `finished_at` (job serveur, migration).
3. Mettre `privacy.fr.md` et `privacy.en.md` en version 0.4, et faire une fiche de l'extension (Firefox / Edge) sans le nom ni le logo de Toornament ou de Leamateur.
