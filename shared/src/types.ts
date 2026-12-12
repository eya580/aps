// Types partagés entre le serveur (Node.js) et le client (React).
// Uniquement des types : aucun code exécuté.

export type Methode = 'weighted_sum' | 'nsga2' | 'eps_constraint' | 'pls';

export interface Depot {
  id: string;
  nom: string;
  lat: number;
  lon: number;
  capacite: number;
}

export interface PointDeVente {
  id: string;
  ville?: string;
  lat: number;
  lon: number;
  demande: number;
  entrepot: string;
}

export interface ParametresMatrices {
  facteur_detour: number;      // distance routière = haversine x facteur
  vitesse_kmh: number;
  congestion_min: number;      // t_ij = d_ij / vitesse x U(congestion_min, congestion_max)
  congestion_max: number;
  matrice_asymetrique: boolean;
  temps_service_min: number;   // temps de service constant par point de vente
}

/** Fichier d'échange (section 5 du cahier des charges) */
export interface Instance {
  scenario_id: string;
  source?: string;
  graine: number;
  graine_matrices: number;
  methode_affectation?: string;
  cout_affectation?: number;
  parametres_matrices: ParametresMatrices;
  entrepots: Depot[];
  points_de_vente: PointDeVente[];
}

export interface Solution {
  tour: string[];      // ids des points de vente dans l'ordre (départ et retour à l'entrepôt implicites)
  f1_km: number;       // distance totale
  f2_min: number;      // temps total = trajets + services
  methode: Methode;
  lambda?: number;     // méthode 1
  epsilon?: number;    // méthode 3
}

export type StatutFront = 'optimal' | 'limite_temps' | 'heuristique' | 'ignore' | 'erreur';

export interface Front {
  scenario_id: string;
  entrepot: string;
  methode: Methode;
  solutions: Solution[];   // non dominées, triées par f1 croissant
  temps_s: number;
  graine?: number;
  statut: StatutFront;
  message?: string;
  run_id?: string;
}

export interface ParametresMethodes {
  weighted_sum: { pas_lambda: number };
  nsga2: { population: number; generations: number; p_croisement: number; p_mutation: number; graine: number; part_initiale_m1: number };
  eps_constraint: { pas_min: number; n_max: number };
  pls: { taille_archive_max: number };
}

export interface RunRequest {
  scenario_id: string;
  entrepots: string[];
  methodes: Methode[];
  parametres: ParametresMethodes;
  limite_temps_s: number;   // par méthode et par entrepôt
}

export interface Indicateurs {
  entrepot: string;
  methode: Methode;
  hv: number;            // hypervolume normalisé (plus grand = meilleur)
  igd: number;           // distance au front de référence (plus petit = meilleur)
  nb_solutions: number;
  temps_s: number;
  couverture: Partial<Record<Methode, number>>;  // C(cette méthode, autre méthode)
}

export type StatutRun = 'en_attente' | 'en_cours' | 'termine' | 'erreur' | 'annule';

export interface Run {
  id: string;
  requete: RunRequest;
  statut: StatutRun;
  progression: number;   // 0 à 1
  fronts: Front[];
  indicateurs: Indicateurs[];
  erreurs: string[];
  debut: string;
  fin?: string;
}

export interface Choice {
  scenario_id: string;
  entrepot: string;
  solution: Solution;
  date: string;
}

export interface DepotResume {
  entrepot: string;
  nom: string;
  nb_pdv: number;
  charge: number;
  capacite: number;
  taux_utilisation: number;
}

export interface ScenarioInfo {
  scenario_id: string;
  source: string;           // 'fourni' | 'importe' | 'modifie'
  nb_entrepots: number;
  nb_pdv: number;
}

export interface ScenarioDetail {
  instance: Instance;
  resume: DepotResume[];
  source: string;
}

export interface LigneSynthese {
  entrepot: string;
  nom: string;
  nb_arrets: number;
  distance_km: number | null;
  temps_min: number | null;
  methode: Methode | null;
}

export interface Synthese {
  scenario_id: string;
  lignes: LigneSynthese[];
  total_distance_km: number;
  total_temps_min: number;
  total_arrets: number;
  entrepots_sans_choix: string[];
}
