# Données de départ — Module 2 (TSP bi-objectif)

Source : **B, données générées** (cahier des charges, section 6), emprise géographique de la Tunisie.
Graine : `2026` (affectation) et `2027` (matrices). Pour tout régénérer : `python scripts/generer_donnees.py`.

## Fichiers

| Fichier | Contenu |
|---|---|
| `affectation_{S,M,L}.json` | **Fichier d'échange principal** (format de la section 5) : scenario_id, entrepôts, points de vente avec leur entrepôt affecté, paramètres des matrices |
| `affectation_{S,M,L}_points.csv` | Mêmes points de vente au format CSV : scenario_id, id, ville, lat, lon, demande, entrepot |
| `affectation_{S,M,L}_entrepots.csv` | Entrepôts : id, nom, lat, lon, capacite, scenario_id |
| `resume_instances.csv` | Nombre de points de vente, charge et taux d'utilisation par entrepôt |

## Tailles

| Instance | Entrepôts | Points de vente | Points par entrepôt |
|---|---|---|---|
| S | 3 | 20 | 5 à 8 (adaptée à la méthode exacte ε-contrainte) |
| M | 5 | 50 | 5 à 16 |
| L | 10 | 200 | 9 à 29 |

## Construction

- Points de vente : tirés autour de 23 villes tunisiennes (bruit gaussien d'environ 7 km), avec un poids plus fort pour les grandes villes.
- Demande : entier uniforme entre 10 et 100.
- Capacité : identique pour tous les entrepôts, la capacité totale vaut 1,2 à 1,5 fois la demande totale.
- Affectation : glouton par regret (coût = distance × demande), sous contrainte de capacité. Elle **remplace le module 1**.

## Matrices à calculer dans le module 2 (non stockées)

- `d_ij` = distance haversine (km) × 1,25 (facteur de détour routier)
- `t_ij` = d_ij / 60 km/h × U(1,0 ; 1,5) (congestion), tiré avec `graine_matrices`, en heures (×60 pour les minutes)
- Temps de service : 10 min par point de vente, constant. Il s'ajoute au temps total sans changer le classement des tournées.

Limite : les coordonnées sont synthétiques. Quelques points proches de la côte peuvent tomber en mer, ce qui n'a pas d'incidence sur les calculs. Pour plus de réalisme, on peut remplacer d_ij et t_ij par des valeurs OSRM (source C).
