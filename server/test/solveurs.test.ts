import { describe, expect, it } from 'vitest';
import { coutTour, deuxOpt, domine, evaluer, nonDominees, plusProcheVoisin } from '../src/solvers/common.js';
import { croisementOX, triNonDominance } from '../src/solvers/nsga2.js';
import { weightedSum } from '../src/solvers/weightedSum.js';
import { nsga2 } from '../src/solvers/nsga2.js';
import { epsConstraint } from '../src/solvers/epsConstraint.js';
import { pls } from '../src/solvers/pls.js';
import { couverture, hypervolume, igd } from '../src/evaluation/indicators.js';
import { haversineKm } from '../src/services/matrices.js';
import seedrandom from 'seedrandom';

// Petit exemple fait à la main : entrepôt 0 et 4 points sur un carré de côté 10
//   1 (0,10)   2 (10,10)
//   0 (0,0)    3 (10,0)     4 (5,5)
const coords = [[0, 0], [0, 10], [10, 10], [10, 0], [5, 5]];
const D = coords.map((a) => coords.map((b) => Math.hypot(a[0] - b[0], a[1] - b[1])));

describe('fonctions communes', () => {
  it('coût d\'une tournée calculé à la main', () => {
    // 0 → 1 → 2 → 3 → 0 = 10 + 10 + 10 + 10 = 40 (sans le point 4 : on utilise une sous-matrice)
    const D4 = D.slice(0, 4).map((l) => l.slice(0, 4));
    expect(coutTour([1, 2, 3], D4)).toBeCloseTo(40);
  });

  it('2-opt supprime un croisement', () => {
    const D4 = D.slice(0, 4).map((l) => l.slice(0, 4));
    const croisee = [2, 1, 3]; // 0→2→1→3→0 se croise
    expect(coutTour(croisee, D4)).toBeGreaterThan(40);
    expect(coutTour(deuxOpt(croisee, D4, true), D4)).toBeCloseTo(40);
  });

  it('plus proche voisin visite chaque point une fois', () => {
    const t = plusProcheVoisin(D);
    expect([...t].sort()).toEqual([1, 2, 3, 4]);
  });

  it('dominance et filtre non dominé', () => {
    expect(domine({ f1: 1, f2: 1 }, { f1: 2, f2: 1 })).toBe(true);
    expect(domine({ f1: 1, f2: 2 }, { f1: 2, f2: 1 })).toBe(false);
    const f = nonDominees([{ f1: 1, f2: 5 }, { f1: 2, f2: 3 }, { f1: 3, f2: 4 }, { f1: 4, f2: 1 }]);
    expect(f.map((p) => p.f1)).toEqual([1, 2, 4]);
  });

  it('distance haversine Tunis–Sfax ≈ 230 km', () => {
    expect(haversineKm(36.806, 10.181, 34.74, 10.76)).toBeGreaterThan(220);
    expect(haversineKm(36.806, 10.181, 34.74, 10.76)).toBeLessThan(240);
  });
});

describe('NSGA-II', () => {
  it('croisement OX donne une permutation', () => {
    const rng = seedrandom('1');
    for (let k = 0; k < 50; k++) {
      const e = croisementOX([1, 2, 3, 4, 5, 6], [6, 4, 2, 1, 3, 5], rng);
      expect([...e].sort()).toEqual([1, 2, 3, 4, 5, 6]);
    }
  });

  it('tri de non-dominance', () => {
    const fronts = triNonDominance([{ f1: 1, f2: 3 }, { f1: 2, f2: 2 }, { f1: 3, f2: 3 }, { f1: 4, f2: 4 }]);
    expect(fronts[0].sort()).toEqual([0, 1]);
    expect(fronts[1]).toEqual([2]);
    expect(fronts[2]).toEqual([3]);
  });
});

// Instance aléatoire de 9 points avec temps ≠ distances
function instanceAleatoire(n: number, graine: string) {
  const rng = seedrandom(graine);
  const c = Array.from({ length: n + 1 }, () => [rng() * 100, rng() * 100]);
  const Dm = c.map((a) => c.map((b) => Math.hypot(a[0] - b[0], a[1] - b[1])));
  const f = c.map((_, i) => c.map((_, j) => (i < j ? 1 + rng() : 0)));
  const Tm = Dm.map((l, i) => l.map((d, j) => d * (i < j ? f[i][j] : f[j][i])));
  return { D: Dm, T: Tm, symetrique: true, service_total_min: 0, deadline: Date.now() + 60000 };
}

describe('méthodes de résolution', () => {
  const inp = instanceAleatoire(8, 'test');

  it('la méthode exacte domine ou égale les trois autres', async () => {
    const exact = await epsConstraint({ ...inp, params: { pas_min: 0.001, n_max: 12 } });
    expect(exact.statut).toBe('optimal');
    const ws = await weightedSum({ ...inp, params: { pas_lambda: 0.05 } });
    const ga = await nsga2({ ...inp, params: { population: 60, generations: 200, graine: 1 } });
    const ls = await pls({ ...inp, params: {} });
    for (const autre of [ws, ga, ls]) {
      // aucune solution heuristique ne domine strictement une solution exacte
      for (const s of autre.solutions) for (const e of exact.solutions) expect(domine(s, e, 1e-6)).toBe(false);
    }
    // les objectifs annoncés correspondent à la tournée
    for (const s of exact.solutions) {
      const ev = evaluer(s.tour, inp);
      expect(ev.f1).toBeCloseTo(s.f1);
      expect(ev.f2).toBeCloseTo(s.f2);
    }
  }, 60000);

  it('NSGA-II est reproductible avec la même graine', async () => {
    const a = await nsga2({ ...inp, params: { population: 40, generations: 50, graine: 7 } });
    const b = await nsga2({ ...inp, params: { population: 40, generations: 50, graine: 7 } });
    expect(a.solutions.map((s) => s.f1)).toEqual(b.solutions.map((s) => s.f1));
  });
});

describe('indicateurs', () => {
  const b = { min1: 0, max1: 1, min2: 0, max2: 1 };
  it('hypervolume d\'un point (0,0) = 1,1 × 1,1', () => {
    expect(hypervolume([{ f1: 0, f2: 0 }], b)).toBeCloseTo(1.21);
  });
  it('IGD nul quand le front est la référence', () => {
    const r = [{ f1: 0, f2: 1 }, { f1: 1, f2: 0 }];
    expect(igd(r, r, b)).toBeCloseTo(0);
  });
  it('couverture C(A,B)', () => {
    expect(couverture([{ f1: 0, f2: 0 }], [{ f1: 1, f2: 1 }, { f1: 0.5, f2: 2 }])).toBe(1);
    expect(couverture([{ f1: 1, f2: 1 }], [{ f1: 0, f2: 0 }])).toBe(0);
  });
});
