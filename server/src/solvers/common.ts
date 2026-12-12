/**
 * Fonctions communes aux solveurs.
 * Une tournée est une permutation des nœuds 1..n ; le nœud 0 (entrepôt) est implicite au départ et à l'arrivée.
 */

export interface SolverInput {
  D: number[][];
  T: number[][];
  symetrique: boolean;
  service_total_min: number;
  deadline: number;                 // horodatage (ms) à ne pas dépasser
  params: Record<string, number>;
  seeds?: number[][];               // tournées de départ (issues de la méthode 1)
}

export interface RawSolution {
  tour: number[];
  f1: number;    // km
  f2: number;    // minutes, services inclus
  lambda?: number;
  epsilon?: number;
}

export interface RawFront {
  solutions: RawSolution[];
  statut: 'optimal' | 'limite_temps' | 'heuristique' | 'ignore';
  message?: string;
}

export type Progress = (p: number) => void;

export function coutTour(tour: number[], M: number[][]): number {
  if (tour.length === 0) return 0;
  let c = M[0][tour[0]];
  for (let k = 0; k < tour.length - 1; k++) c += M[tour[k]][tour[k + 1]];
  return c + M[tour[tour.length - 1]][0];
}

export function evaluer(tour: number[], inp: Pick<SolverInput, 'D' | 'T' | 'service_total_min'>): RawSolution {
  return { tour, f1: coutTour(tour, inp.D), f2: coutTour(tour, inp.T) + inp.service_total_min };
}

/** a domine b (minimisation des deux objectifs) */
export function domine(a: { f1: number; f2: number }, b: { f1: number; f2: number }, eps = 1e-9): boolean {
  return a.f1 <= b.f1 + eps && a.f2 <= b.f2 + eps && (a.f1 < b.f1 - eps || a.f2 < b.f2 - eps);
}

/** Garde les solutions non dominées, sans doublon d'objectifs, triées par f1 croissant. */
export function nonDominees<S extends { f1: number; f2: number }>(sols: S[]): S[] {
  const tri = [...sols].sort((a, b) => a.f1 - b.f1 || a.f2 - b.f2);
  const res: S[] = [];
  let meilleurF2 = Infinity;
  for (const s of tri) {
    if (s.f2 < meilleurF2 - 1e-9) {
      res.push(s);
      meilleurF2 = s.f2;
    }
  }
  return res;
}

/** Matrice pondérée w_ij = a.D_ij + b.T_ij */
export function matricePonderee(D: number[][], T: number[][], a: number, b: number): number[][] {
  return D.map((ligne, i) => ligne.map((d, j) => a * d + b * T[i][j]));
}

export function plusProcheVoisin(W: number[][]): number[] {
  const n = W.length - 1;
  const visite = new Array(n + 1).fill(false);
  const tour: number[] = [];
  let courant = 0;
  visite[0] = true;
  for (let k = 0; k < n; k++) {
    let meilleur = -1;
    let dMin = Infinity;
    for (let j = 1; j <= n; j++) {
      if (!visite[j] && W[courant][j] < dMin) {
        dMin = W[courant][j];
        meilleur = j;
      }
    }
    visite[meilleur] = true;
    tour.push(meilleur);
    courant = meilleur;
  }
  return tour;
}

/** Tolérance d'amélioration relative à l'échelle de la matrice (évite les boucles dues aux arrondis). */
export function tolerance(W: number[][]): number {
  let max = 0;
  for (const l of W) for (const v of l) if (v > max) max = v;
  return Math.max(1e-12, max * W.length * 1e-12);
}

/** 2-opt jusqu'à l'optimum local (premier mouvement améliorant). */
export function deuxOpt(tourInit: number[], W: number[][], symetrique: boolean, deadline = Infinity): number[] {
  const tour = [0, ...tourInit, 0]; // avec l'entrepôt aux deux bouts
  const m = tour.length;
  const tol = tolerance(W);
  let ameliore = true;
  while (ameliore && Date.now() < deadline) {
    ameliore = false;
    for (let i = 1; i < m - 2; i++) {
      for (let k = i + 1; k < m - 1; k++) {
        const a = tour[i - 1], b = tour[i], c = tour[k], d = tour[k + 1];
        let delta: number;
        if (symetrique) {
          delta = W[a][c] + W[b][d] - W[a][b] - W[c][d];
        } else {
          // l'inversion change le sens des arcs internes : on recalcule le segment
          let avant = W[a][b] + W[c][d];
          let apres = W[a][c] + W[b][d];
          for (let t = i; t < k; t++) {
            avant += W[tour[t]][tour[t + 1]];
            apres += W[tour[t + 1]][tour[t]];
          }
          delta = apres - avant;
        }
        if (delta < -tol) {
          for (let x = i, y = k; x < y; x++, y--) [tour[x], tour[y]] = [tour[y], tour[x]];
          ameliore = true;
        }
      }
    }
  }
  return tour.slice(1, -1);
}

/** Or-opt : déplace des segments de 1 à 3 points vers une autre position. */
export function orOpt(tourInit: number[], W: number[][], deadline = Infinity): number[] {
  let tour = [...tourInit];
  let cout = coutTour(tour, W);
  const tol = tolerance(W);
  let ameliore = true;
  while (ameliore && Date.now() < deadline) {
    ameliore = false;
    for (let len = 1; len <= 3 && !ameliore; len++) {
      for (let i = 0; i + len <= tour.length && !ameliore; i++) {
        const seg = tour.slice(i, i + len);
        const reste = [...tour.slice(0, i), ...tour.slice(i + len)];
        for (let pos = 0; pos <= reste.length; pos++) {
          if (pos === i) continue;
          for (const s of [seg, [...seg].reverse()]) {
            const cand = [...reste.slice(0, pos), ...s, ...reste.slice(pos)];
            const c = coutTour(cand, W);
            if (c < cout - tol) {
              tour = cand;
              cout = c;
              ameliore = true;
              break;
            }
          }
          if (ameliore) break;
        }
      }
    }
  }
  return tour;
}

/** Recherche locale complète : 2-opt puis Or-opt, répétés tant qu'il y a amélioration. */
export function rechercheLocale(tour: number[], W: number[][], symetrique: boolean, deadline = Infinity): number[] {
  let t = tour;
  let c = coutTour(t, W);
  const tol = tolerance(W);
  for (let it = 0; it < 20 && Date.now() < deadline; it++) {
    t = deuxOpt(t, W, symetrique, deadline);
    t = orOpt(t, W, deadline);
    const c2 = coutTour(t, W);
    if (c2 >= c - tol) break;
    c = c2;
  }
  return t;
}

export function cleTour(t: number[]): string {
  return t.join(',');
}
