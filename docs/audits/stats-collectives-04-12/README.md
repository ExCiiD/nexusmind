# Stats collectives — plantage Objectifs (beta.36) et filtre « Min. du roster » (04/12)

## 1. Plantage de l'onglet Objectifs en beta.36

- **Cause** : la page s'ouvre sur les stats **en cache** (localStorage `nexusmind:collectiveStats:*`), calculées par une version précédente. Leurs fiches de session n'ont pas `rules.crossmap.before14` / `after14`, ni `prioSide` / `prioMid`. En beta.36, `CollectiveObjectivesAside` lisait `cm.before14.traded` et `k.prioSide.ours` → `TypeError: Cannot read properties of undefined (reading 'traded')` → « objectives crashed ».
- **Reproduit** dans le harness avec le code de beta.36 et un cache à l'ancien format (`0-objectifs-crash-beta36-avant.jpg`).
- **Correctif** : la lecture passe par `src/lib/objectivesAsideView.ts` (pure). Chaque chiffre absent s'affiche « — » ou 0, sans jamais lever d'erreur. Test : `tests/unit/objectivesAsideView.test.ts` (fiche actuelle, fiche ancienne qui plantait, données vides ou cassées).
- Captures `3-objectifs-ancien-cache-*` : même cache ancien, plus de plantage.
- Au passage : le contenu d'Objectifs remplit maintenant la hauteur à partir de 1280 px (le vide sous la courbe existait déjà, cf. `lot20-stats/4-objectifs-1920.png`).

## 2. Filtre « au moins X joueurs du roster »

- Il avait été retiré au Lot 20 (2715865 : `minTogether` figé à 3). Le moteur (`computeCollectiveStats`, de 2 à 5) et la clé de cache le gèrent toujours.
- Remis dans la barre de filtres : « Min. du roster » (« Min. » sous 1280 px), de 2 à 5, mémorisé (`ascend.collective.minTogether`), bulle FR/EN. Visible sur Stats et Fiches de session, en sources Toutes ou Flex (les scrims et tournois importés ne sont pas filtrés).
- Harness : 63 parties à 3 → 19 à 5 (`1-stats-min3-*`, `2-stats-min5-*`).

Mesures (`node .harness/_minroster.mjs <dossier> <port>`) : défilement de page 0 et barre sur une seule ligne à 1024, 1440 et 1920.
