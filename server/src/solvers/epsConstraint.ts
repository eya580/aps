/**
 * Méthode 3 — ε-contrainte exacte (section 4.3, méthode 3), solveur GLPK (glpk.js).
 * Modèle de la section 4.2 (MTZ) :
 *   min f1 = Σ d_ij x_ij
 *   Σ_j x_ij = 1 ; Σ_i x_ij = 1 ; u_i − u_j + n x_ij ≤ n − 1 (i ≠ j, i, j ≥ 1) ; Σ t_ij x_ij ≤ ε
 * Boucle : résoudre, noter le temps de trajet t*, poser ε = t* − Δ, recommencer jusqu'à l'infaisabilité.
 * Une seconde résolution lexicographique (min f2 à f1 fixé) élimine les solutions faiblement dominées.
 * Réservée aux petits entrepôts (n ≤ n_max).
 */
import GLPK from 'glpk.js/node';
import { coutTour, nonDominees, type Progress, type RawFront, type RawSolution, type SolverInput } from './common.js';

type Glpk = Awaited<ReturnType<typeof GLPK>>;
let glpkInstance: Glpk | null = null;
async function getGlpk(): Promise<Glpk> {
  if (!glpkInstance) glpkInstance = await GLPK();
  return glpkInstance;
}

interface Resultat {
  statut: 'opt' | 'faisable' | 'infaisable' | 'echec';
  tour?: number[];
}

function x(i: number, j: number) {
  return `x_${i}_${j}`;
}

function resoudre(glpk: Glpk, D: number[][], T: number[][], objectif: 'D' | 'T', epsT: number, maxD: number, tmlimS: number): Resultat {
  const n = D.length - 1; // nombre de points de vente
  const N = n + 1;
  const arcs: [number, number][] = [];
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) if (i !== j) arcs.push([i, j]);
  const M = objectif === 'D' ? D : T;
  const subjectTo: { name: string; vars: { name: string; coef: number }[]; bnds: { type: number; ub: number; lb: number } }[] = [];
  for (let i = 0; i < N; i++) {
    subjectTo.push({ name: `out_${i}`, vars: arcs.filter(([a]) => a === i).map(([a, b]) => ({ name: x(a, b), coef: 1 })), bnds: { type: glpk.GLP_FX, lb: 1, ub: 1 } });
    subjectTo.push({ name: `in_${i}`, vars: arcs.filter(([, b]) => b === i).map(([a, b]) => ({ name: x(a, b), coef: 1 })), bnds: { type: glpk.GLP_FX, lb: 1, ub: 1 } });
  }
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= n; j++) {
      if (i === j) continue;
      subjectTo.push({
        name: `mtz_${i}_${j}`,
        vars: [
          { name: `u_${i}`, coef: 1 },
          { name: `u_${j}`, coef: -1 },
          { name: x(i, j), coef: n },
        ],
        bnds: { type: glpk.GLP_UP, lb: 0, ub: n - 1 },
      });
    }
  }
  if (Number.isFinite(epsT)) {
    subjectTo.push({ name: 'eps_temps', vars: arcs.map(([a, b]) => ({ name: x(a, b), coef: T[a][b] })), bnds: { type: glpk.GLP_UP, lb: 0, ub: epsT } });
  }
  if (Number.isFinite(maxD)) {
    subjectTo.push({ name: 'max_dist', vars: arcs.map(([a, b]) => ({ name: x(a, b), coef: D[a][b] })), bnds: { type: glpk.GLP_UP, lb: 0, ub: maxD } });
  }
  const lp = {
    name: 'tsp_eps',
    objective: { direction: glpk.GLP_MIN, name: 'obj', vars: arcs.map(([a, b]) => ({ name: x(a, b), coef: M[a][b] })) },
    subjectTo,
    bounds: Array.from({ length: n }, (_, k) => ({ name: `u_${k + 1}`, type: glpk.GLP_DB, lb: 1, ub: Math.max(1, n) })),
    binaries: arcs.map(([a, b]) => x(a, b)),
  };
  const res = glpk.solve(lp, { msglev: glpk.GLP_MSG_OFF, tmlim: Math.max(1, Math.floor(tmlimS)), presol: true });
  const st = res.result.status;
  if (st === glpk.GLP_NOFEAS || st === glpk.GLP_INFEAS) return { statut: 'infaisable' };
  if (st !== glpk.GLP_OPT && st !== glpk.GLP_FEAS) return { statut: 'echec' };
  // Reconstruction de la tournée à partir des x_ij
  const succ = new Array(N).fill(-1);
  for (const [a, b] of arcs) if (res.result.vars[x(a, b)] > 0.5) succ[a] = b;
  const tour: number[] = [];
  let c = succ[0];
  while (c > 0 && tour.length <= n) {
    tour.push(c);
    c = succ[c];
  }
  if (tour.length !== n) return { statut: 'echec' };
  return { statut: st === glpk.GLP_OPT ? 'opt' : 'faisable', tour };
}

export async function epsConstraint(inp: SolverInput, progress: Progress = () => {}): Promise<RawFront> {
  const n = inp.D.length - 1;
  const nMax = inp.params.n_max ?? 12;
  if (n === 0) return { solutions: [], statut: 'optimal' };
  if (n > nMax) {
    return { solutions: [], statut: 'ignore', message: `Entrepôt de ${n} points : au-delà de n_max = ${nMax}, la méthode exacte n'est pas lancée (utiliser la recherche locale de Pareto).` };
  }
  if (n === 1) {
    const t = [1];
    return { solutions: [{ tour: t, f1: coutTour(t, inp.D), f2: coutTour(t, inp.T) + inp.service_total_min }], statut: 'optimal' };
  }
  const glpk = await getGlpk();
  const pas = inp.params.pas_min > 0 ? inp.params.pas_min : 0.1;
  const sols: RawSolution[] = [];
  let eps = Infinity;
  let toutOptimal = true;
  let message: string | undefined;
  // borne basse du temps : sert à estimer la progression
  let tMin: number | null = null;
  let tMax: number | null = null;

  for (let iter = 0; iter < 500; iter++) {
    const reste = (inp.deadline - Date.now()) / 1000;
    if (reste <= 0.2) {
      toutOptimal = false;
      message = 'Limite de temps atteinte : front exact partiel';
      break;
    }
    const r1 = resoudre(glpk, inp.D, inp.T, 'D', eps, Infinity, reste);
    if (r1.statut === 'infaisable') break;
    if (r1.statut === 'echec' || !r1.tour) {
      toutOptimal = false;
      message = 'Le solveur n\'a pas trouvé de solution dans le temps imparti';
      break;
    }
    if (r1.statut !== 'opt') toutOptimal = false;
    const f1Star = coutTour(r1.tour, inp.D);
    // Passe lexicographique : meilleur temps à distance minimale
    const reste2 = (inp.deadline - Date.now()) / 1000;
    let tour = r1.tour;
    if (reste2 > 0.2) {
      const r2 = resoudre(glpk, inp.D, inp.T, 'T', eps, f1Star + 1e-6, reste2);
      if (r2.tour && (r2.statut === 'opt' || r2.statut === 'faisable')) tour = r2.tour;
    }
    const tTrajet = coutTour(tour, inp.T);
    sols.push({ tour, f1: coutTour(tour, inp.D), f2: tTrajet + inp.service_total_min, epsilon: Number.isFinite(eps) ? eps + inp.service_total_min : undefined });
    if (tMax === null) tMax = tTrajet;
    if (tMin === null) {
      // estimation du temps minimal par la méthode exacte sur T (une seule fois)
      const rT = resoudre(glpk, inp.D, inp.T, 'T', Infinity, Infinity, Math.max(1, (inp.deadline - Date.now()) / 1000));
      tMin = rT.tour ? coutTour(rT.tour, inp.T) : 0;
    }
    if (tMax !== null && tMin !== null && tMax - tMin > 1e-9) progress(Math.min(0.99, (tMax - tTrajet) / (tMax - tMin)));
    eps = tTrajet - pas;
  }
  progress(1);
  return {
    solutions: nonDominees(sols),
    statut: toutOptimal ? 'optimal' : 'limite_temps',
    message,
  };
}
