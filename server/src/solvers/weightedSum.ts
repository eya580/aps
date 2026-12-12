/**
 * Méthode 1 — Heuristique à somme pondérée (cahier des charges, section 4.3).
 * Pour chaque λ : plus proche voisin, puis 2-opt et Or-opt sur
 *   f_λ = λ·(f1 − f1min)/R1 + (1 − λ)·(f2 − f2min)/R2   (objectifs normalisés)
 * puis filtre de non-dominance. Ne trouve que les points supportés du front.
 */
import { evaluer, matricePonderee, nonDominees, plusProcheVoisin, rechercheLocale, type Progress, type RawFront, type RawSolution, type SolverInput } from './common.js';

function resoudreAvecPoids(inp: SolverInput, a: number, b: number): number[] {
  const W = matricePonderee(inp.D, inp.T, a, b);
  const depart = plusProcheVoisin(W);
  return rechercheLocale(depart, W, inp.symetrique, inp.deadline);
}

export async function weightedSum(inp: SolverInput, progress: Progress = () => {}): Promise<RawFront> {
  const n = inp.D.length - 1;
  if (n === 0) return { solutions: [], statut: 'heuristique' };
  const pas = inp.params.pas_lambda > 0 ? inp.params.pas_lambda : 0.05;

  // 1. Points extrêmes pour normaliser
  const solDist = evaluer(resoudreAvecPoids(inp, 1, 0), inp);
  const solTemps = evaluer(resoudreAvecPoids(inp, 0, 1), inp);
  // amplitudes du front ; si les deux extrêmes coïncident, on normalise par la valeur elle-même
  const R1 = solTemps.f1 - solDist.f1 > 1e-6 * solDist.f1 ? solTemps.f1 - solDist.f1 : Math.max(solDist.f1, 1e-6);
  const R2 = solDist.f2 - solTemps.f2 > 1e-6 * solTemps.f2 ? solDist.f2 - solTemps.f2 : Math.max(solTemps.f2, 1e-6);

  // 2. Balayage de λ
  const lambdas: number[] = [];
  for (let l = 0; l <= 1 + 1e-9; l += pas) lambdas.push(Math.min(1, Math.round(l * 1000) / 1000));
  const sols: RawSolution[] = [
    { ...solDist, lambda: 1 },
    { ...solTemps, lambda: 0 },
  ];
  let interrompu = false;
  for (let k = 0; k < lambdas.length; k++) {
    if (Date.now() > inp.deadline) {
      interrompu = true;
      break;
    }
    const l = lambdas[k];
    const tour = resoudreAvecPoids(inp, l / R1, (1 - l) / R2);
    sols.push({ ...evaluer(tour, inp), lambda: l });
    progress((k + 1) / lambdas.length);
  }
  return {
    solutions: nonDominees(sols),
    statut: interrompu ? 'limite_temps' : 'heuristique',
    message: interrompu ? 'Limite de temps atteinte avant la fin du balayage de λ' : undefined,
  };
}
