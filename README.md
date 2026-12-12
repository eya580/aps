# Projet APS — Module 2 : tournées bi-objectif par entrepôt

Outil d'aide à la décision pour le module 2 du cahier des charges (option B validée : l'affectation points de vente → entrepôts est fournie).
Pour chaque entrepôt, l'outil calcule des tournées qui minimisent **la distance (f1, km)** et **le temps (f2, min)**, affiche le **front de Pareto** de plusieurs méthodes, puis laisse le décideur **choisir un compromis** et **exporter le plan**.

- Client : React 18 + Vite + TypeScript, Material UI, react-leaflet, Recharts, Zustand, TanStack Query
- Serveur : Node.js + Express + TypeScript, calculs dans des `worker_threads`, GLPK (glpk.js) pour la méthode exacte
- Types partagés client/serveur : `shared/src/types.ts`

## Installation

Prérequis : **Node.js 20 ou plus récent** (`node -v`).

```bash
npm install
```

## Lancement

```bash
npm run dev
```

Puis ouvrir **http://localhost:5173**. Le serveur API tourne sur le port 3001 (le client lui envoie `/api/...`).

Version « production » (un seul serveur, pour la soutenance) :

```bash
npm run build     # construit l'interface dans client/dist
npm start         # http://localhost:3001 sert l'API et l'interface
```

Les fonds de carte viennent d'OpenStreetMap : il faut une connexion Internet pour les voir (le reste de l'outil fonctionne sans).

## Parcours dans l'outil

| Écran | Ce qu'on y fait | Exigences couvertes |
| --- | --- | --- |
| 1. Données | Choisir un scénario fourni ou importer un fichier (JSON, ou 2 CSV) ; carte de l'affectation ; tableau charge/capacité ; statistiques ; paramètres des matrices (détour, vitesse, congestion, temps de service, graine) ; **réaffecter un point** en cliquant dessus ; « Enregistrer sous… » pour créer un scénario à comparer | T4 (import), T2, section 5 (entrée du module 2, modification manuelle, recalcul des seuls entrepôts concernés) |
| 2. Résolution | Choisir les entrepôts et les méthodes, régler leurs paramètres et la **limite de temps** ; suivre la progression ; **temps de réponse** par méthode | T4 (choix de la méthode, limite de temps, temps de réponse) |
| 3. Front et choix | **Front de Pareto distance/temps avec les méthodes superposées** ; clic sur un point → la tournée s'affiche sur la carte avec la séquence de visites ; indicateurs HV, IGD, C(A,B) ; bouton **Valider ce compromis** | Tableau de bord 2 (section 4.4) |
| 4. Synthèse et export | Synthèse par entrepôt (distance, temps, arrêts) et **totaux réseau** ; carte de toutes les tournées ; **comparaison des scénarios** enregistrés ; **export CSV et Excel** | Section 4.4 (export), section 5 (indicateurs consolidés, comparaison de scénarios) |

## Méthodes de résolution

| Méthode | Fichier | Nature | Principe |
| --- | --- | --- | --- |
| M1 — Somme pondérée | `server/src/solvers/weightedSum.ts` | Heuristique | Pour λ de 0 à 1 : plus proche voisin, puis 2-opt et Or-opt sur λ·f1/R1 + (1−λ)·f2/R2 (objectifs normalisés), puis filtre de non-dominance |
| M2 — NSGA-II | `server/src/solvers/nsga2.ts` | Métaheuristique évolutionnaire | Permutations, croisement OX, mutation par inversion, tri de non-dominance + crowding ; 20 % de la population initiale issue de M1 ; graine fixée |
| M3 — ε-contrainte | `server/src/solvers/epsConstraint.ts` | Exacte | Modèle MTZ de la section 4.2, min f1 sous f2 ≤ ε, ε décroissant de Δ ; passe lexicographique ; GLPK ; réservée aux entrepôts de n ≤ n_max points (12 par défaut) |
| M3 bis — Recherche locale de Pareto | `server/src/solvers/pls.ts` | Métaheuristique | Archive non dominée, exploration du voisinage 2-opt de chaque solution (Lust et Teghem, 2010) ; prend le relais de M3 sur les grands entrepôts |

Fonctions communes (évaluation, dominance, plus proche voisin, 2-opt, Or-opt) : `server/src/solvers/common.ts`.
Indicateurs (hypervolume, IGD, couverture C) : `server/src/evaluation/indicators.ts`.

## Données

- `data/affectation_{S,M,L}.json` : 3 instances (3 × 20, 5 × 50, 10 × 200) au format d'échange de la section 5. Voir `data/README_donnees.md`.
- `data/csv/` : les mêmes instances en CSV, pour tester l'import.
- `scripts/generer_donnees.py` : régénère des instances (graine fixée) dans `data/generees/`.
- Matrices : d_ij = haversine × facteur de détour ; t_ij = d_ij / vitesse × U(congestion min, max). Le tirage de congestion dépend uniquement de la graine et de la paire de nœuds : modifier l'affectation ne change pas les autres arcs.

Tout ce que l'outil enregistre (scénarios modifiés ou importés, fronts, choix, historique des calculs) est dans `server/storage/`. Supprimer ce dossier remet l'outil à zéro.

## Expérimentation (livrable T5)

```bash
npm run experiment -- --runs 10 --time 20
```

Options : `--instances TN-S-seed2026,TN-M-seed2026,TN-L-seed2026` · `--runs` (exécutions de NSGA-II, graines 2026, 2027, …) · `--time` (limite par méthode, en s) · `--nmax` · `--population` · `--generations`.

Protocole : par entrepôt, M1 une fois ; M3 si n ≤ n_max, sinon M3 bis ; NSGA-II `--runs` fois. Le front de référence est l'union non dominée de toutes les exécutions de l'entrepôt. Résultats dans `results/` :

- `*_brut.csv` : une ligne par exécution (HV, IGD, |PF|, temps, C par rapport à M1)
- `*_par_entrepot.csv` : moyenne ± écart type sur les graines, par entrepôt et méthode
- `*_resume.csv` : moyenne par instance et méthode

Le script affiche aussi la machine utilisée, à reporter dans le rapport.

## Tests

```bash
npm test
```

Les tests (`server/test/`) vérifient les calculs sur de petits cas faits à la main (coût d'une tournée, 2-opt, OX, tri de non-dominance, hypervolume, IGD). Ils vérifient aussi qu'aucune heuristique ne domine le front exact et que NSGA-II est reproductible avec la même graine.

## API

| Méthode | Route | Rôle |
| --- | --- | --- |
| GET | `/api/scenarios` | Liste des scénarios |
| POST | `/api/scenarios` | Import (multipart : `fichier` JSON, ou `points` + `entrepots` CSV ; `?remplacer=1`) |
| GET / DELETE | `/api/scenarios/:id` | Détail / suppression des modifications locales |
| PATCH | `/api/scenarios/:id/params` | Paramètres des matrices (invalide tous les fronts) |
| PATCH | `/api/scenarios/:id/assignment` | Réaffecter un point `{ pdv, entrepot }` (capacité contrôlée ; invalide 2 entrepôts) |
| POST | `/api/scenarios/:id/duplicate` | Copier le scénario `{ nouveau_id }` |
| GET | `/api/scenarios/:id/fronts` | Derniers fronts et indicateurs |
| GET | `/api/scenarios/:id/choices` · `/summary` | Choix validés · synthèse réseau |
| GET | `/api/scenarios/:id/export?format=csv\|xlsx` | Plan de tournées |
| GET | `/api/scenarios/compare` | Synthèse de tous les scénarios avec des choix |
| POST | `/api/runs` | Lancer une résolution → `{ runId }` |
| GET / DELETE | `/api/runs/:id` | Suivre / arrêter un calcul |
| POST | `/api/choices` | Valider un compromis (objectifs recalculés côté serveur) |

## Arborescence

```text
shared/src/types.ts          types communs
server/src/app.ts, index.ts  serveur Express
server/src/routes/           scenarios, runs, choices
server/src/services/         dataIo (lecture + validation zod), matrices, runManager, storage, plan (synthèse + export)
server/src/solvers/          common, weightedSum, nsga2, epsConstraint, pls, worker
server/src/evaluation/       indicators, compare
server/src/cli/experiment.ts campagne d'expérimentation
client/src/pages/            DataPage, SolvePage, ParetoPage, SummaryPage
client/src/components/       Maps (Leaflet), ParetoChart (Recharts), common
client/src/api/, store/      appels API, état partagé
```
