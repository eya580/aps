import type { Methode, ParametresMethodes } from '@aps/shared';

export const METHODES: { id: Methode; sigle: string; nom: string; court: string; nature: string; couleur: string; forme: 'circle' | 'square' | 'triangle' | 'diamond' }[] = [
  { id: 'weighted_sum', sigle: 'M1', nom: 'M1 — Somme pondérée (PPV + 2-opt + Or-opt)', court: 'M1 Somme pondérée', nature: 'Heuristique', couleur: '#1f77b4', forme: 'circle' },
  { id: 'nsga2', sigle: 'M2', nom: 'M2 — NSGA-II', court: 'M2 NSGA-II', nature: 'Métaheuristique évolutionnaire', couleur: '#d62728', forme: 'triangle' },
  { id: 'eps_constraint', sigle: 'M3', nom: 'M3 — ε-contrainte exacte (GLPK)', court: 'M3 ε-contrainte', nature: 'Exacte (petits entrepôts)', couleur: '#2ca02c', forme: 'square' },
  { id: 'pls', sigle: 'M3 bis', nom: 'M3 bis — Recherche locale de Pareto', court: 'M3 bis PLS', nature: 'Métaheuristique (grands entrepôts)', couleur: '#9467bd', forme: 'diamond' },
];

export const methode = (id: Methode) => METHODES.find((m) => m.id === id)!;

export const PARAMS_DEFAUT: ParametresMethodes = {
  weighted_sum: { pas_lambda: 0.05 },
  nsga2: { population: 100, generations: 300, p_croisement: 0.9, p_mutation: 0.2, graine: 2026, part_initiale_m1: 0.2 },
  eps_constraint: { pas_min: 0.01, n_max: 12 },
  pls: { taille_archive_max: 300 },
};

export const LIBELLES_PARAMS: Record<string, string> = {
  pas_lambda: 'Pas de λ',
  population: 'Taille de population',
  generations: 'Générations',
  p_croisement: 'Probabilité de croisement',
  p_mutation: 'Probabilité de mutation',
  graine: 'Graine aléatoire',
  part_initiale_m1: 'Part initiale issue de M1',
  pas_min: 'Pas Δ sur le temps (min)',
  n_max: 'Taille max. d\'entrepôt (n_max)',
  taille_archive_max: 'Taille max. de l\'archive',
};

// 10 couleurs bien distinctes pour les entrepôts
export const COULEURS_ENTREPOTS = ['#1f77b4', '#ff7f0e', '#2ca02c', '#d62728', '#9467bd', '#8c564b', '#e377c2', '#7f7f7f', '#bcbd22', '#17becf'];
export const couleurEntrepot = (index: number) => COULEURS_ENTREPOTS[index % COULEURS_ENTREPOTS.length];

export const fmt = (x: number | null | undefined, d = 1) =>
  x === null || x === undefined || Number.isNaN(x) ? '—' : x.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });

export const STATUTS: Record<string, string> = {
  optimal: 'Optimal',
  limite_temps: 'Limite de temps',
  heuristique: 'Heuristique',
  ignore: 'Non lancée',
  erreur: 'Erreur',
};
