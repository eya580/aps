/**
 * Méthode 2 — NSGA-II (Deb et al., 2002) pour le TSP bi-objectif.
 * Codage : permutation des points de vente. Croisement OX. Mutation par inversion (mouvement 2-opt aléatoire).
 * Sélection : tournoi binaire sur (rang, distance de crowding). Élitisme par tri de non-dominance.
 */
import seedrandom from 'seedrandom';
import { cleTour, coutTour, nonDominees, type Progress, type RawFront, type SolverInput } from './common.js';

interface Individu {
  tour: number[];
  f1: number;
  f2: number;
  rang: number;
  crowding: number;
}

/** Tri rapide de non-dominance : renvoie les fronts successifs (indices). */
export function triNonDominance(pop: { f1: number; f2: number }[]): number[][] {
  const n = pop.length;
  const domines: number[][] = Array.from({ length: n }, () => []);
  const compteur = new Array(n).fill(0);
  const fronts: number[][] = [[]];
  for (let p = 0; p < n; p++) {
    for (let q = 0; q < n; q++) {
      if (p === q) continue;
      const a = pop[p], b = pop[q];
      if (a.f1 <= b.f1 && a.f2 <= b.f2 && (a.f1 < b.f1 || a.f2 < b.f2)) domines[p].push(q);
      else if (b.f1 <= a.f1 && b.f2 <= a.f2 && (b.f1 < a.f1 || b.f2 < a.f2)) compteur[p]++;
    }
    if (compteur[p] === 0) fronts[0].push(p);
  }
  let i = 0;
  while (fronts[i].length > 0) {
    const suivant: number[] = [];
    for (const p of fronts[i]) {
      for (const q of domines[p]) {
        compteur[q]--;
        if (compteur[q] === 0) suivant.push(q);
      }
    }
    i++;
    fronts.push(suivant);
  }
  fronts.pop();
  return fronts;
}

function crowding(pop: Individu[], front: number[]): void {
  for (const i of front) pop[i].crowding = 0;
  if (front.length <= 2) {
    for (const i of front) pop[i].crowding = Infinity;
    return;
  }
  for (const obj of ['f1', 'f2'] as const) {
    const tri = [...front].sort((a, b) => pop[a][obj] - pop[b][obj]);
    const min = pop[tri[0]][obj], max = pop[tri[tri.length - 1]][obj];
    pop[tri[0]].crowding = Infinity;
    pop[tri[tri.length - 1]].crowding = Infinity;
    if (max - min < 1e-12) continue;
    for (let k = 1; k < tri.length - 1; k++) {
      pop[tri[k]].crowding += (pop[tri[k + 1]][obj] - pop[tri[k - 1]][obj]) / (max - min);
    }
  }
}

/** Croisement OX (order crossover) */
export function croisementOX(p1: number[], p2: number[], rng: () => number): number[] {
  const n = p1.length;
  let a = Math.floor(rng() * n), b = Math.floor(rng() * n);
  if (a > b) [a, b] = [b, a];
  const enfant = new Array<number>(n).fill(-1);
  const pris = new Set<number>();
  for (let i = a; i <= b; i++) {
    enfant[i] = p1[i];
    pris.add(p1[i]);
  }
  let pos = (b + 1) % n;
  for (let k = 0; k < n; k++) {
    const g = p2[(b + 1 + k) % n];
    if (!pris.has(g)) {
      enfant[pos] = g;
      pos = (pos + 1) % n;
    }
  }
  return enfant;
}

function mutationInversion(t: number[], rng: () => number): number[] {
  const r = [...t];
  let a = Math.floor(rng() * r.length), b = Math.floor(rng() * r.length);
  if (a > b) [a, b] = [b, a];
  for (; a < b; a++, b--) [r[a], r[b]] = [r[b], r[a]];
  return r;
}

function melanger(n: number, rng: () => number): number[] {
  const t = Array.from({ length: n }, (_, i) => i + 1);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [t[i], t[j]] = [t[j], t[i]];
  }
  return t;
}

export async function nsga2(inp: SolverInput, progress: Progress = () => {}): Promise<RawFront> {
  const n = inp.D.length - 1;
  if (n === 0) return { solutions: [], statut: 'heuristique' };
  const N = Math.max(4, Math.round(inp.params.population ?? 100));
  const G = Math.max(1, Math.round(inp.params.generations ?? 300));
  const pc = inp.params.p_croisement ?? 0.9;
  const pm = inp.params.p_mutation ?? 0.2;
  const partM1 = inp.params.part_initiale_m1 ?? 0.2;
  const rng = seedrandom(String(inp.params.graine ?? 2026));

  const evalue = (tour: number[]): Individu => ({
    tour,
    f1: coutTour(tour, inp.D),
    f2: coutTour(tour, inp.T) + inp.service_total_min,
    rang: 0,
    crowding: 0,
  });

  // Population initiale : une part issue de la méthode 1, le reste aléatoire
  const vus = new Set<string>();
  let pop: Individu[] = [];
  const ajouter = (t: number[]) => {
    const k = cleTour(t);
    if (!vus.has(k)) {
      vus.add(k);
      pop.push(evalue(t));
    }
  };
  for (const s of (inp.seeds ?? []).slice(0, Math.round(N * partM1))) ajouter(s);
  let essais = 0;
  while (pop.length < N && essais < N * 20) {
    ajouter(melanger(n, rng));
    essais++;
  }
  while (pop.length < N) pop.push(evalue(melanger(n, rng))); // très petites instances : doublons acceptés

  const classer = (p: Individu[]) => {
    const fronts = triNonDominance(p);
    fronts.forEach((f, r) => {
      for (const i of f) p[i].rang = r;
      crowding(p, f);
    });
    return fronts;
  };
  classer(pop);

  const tournoi = (): Individu => {
    const a = pop[Math.floor(rng() * pop.length)], b = pop[Math.floor(rng() * pop.length)];
    if (a.rang !== b.rang) return a.rang < b.rang ? a : b;
    return a.crowding >= b.crowding ? a : b;
  };

  let interrompu = false;
  for (let g = 0; g < G; g++) {
    if (Date.now() > inp.deadline) {
      interrompu = true;
      break;
    }
    const enfants: Individu[] = [];
    const clesPop = new Set(pop.map((i) => cleTour(i.tour)));
    let tentatives = 0;
    while (enfants.length < N && tentatives < N * 10) {
      tentatives++;
      const p1 = tournoi(), p2 = tournoi();
      let t = rng() < pc && n > 2 ? croisementOX(p1.tour, p2.tour, rng) : [...p1.tour];
      if (rng() < pm || cleTour(t) === cleTour(p1.tour)) t = mutationInversion(t, rng);
      const k = cleTour(t);
      if (clesPop.has(k)) continue; // élimination des doublons
      clesPop.add(k);
      enfants.push(evalue(t));
    }
    const union = [...pop, ...enfants];
    const fronts = classer(union);
    const suivante: Individu[] = [];
    for (const f of fronts) {
      if (suivante.length + f.length <= N) {
        for (const i of f) suivante.push(union[i]);
      } else {
        const tri = [...f].sort((a, b) => union[b].crowding - union[a].crowding);
        for (const i of tri.slice(0, N - suivante.length)) suivante.push(union[i]);
        break;
      }
    }
    pop = suivante;
    classer(pop);
    if (g % 5 === 0) progress((g + 1) / G);
  }
  progress(1);
  return {
    solutions: nonDominees(pop.filter((i) => i.rang === 0).map((i) => ({ tour: i.tour, f1: i.f1, f2: i.f2 }))),
    statut: interrompu ? 'limite_temps' : 'heuristique',
    message: interrompu ? 'Limite de temps atteinte avant la dernière génération' : undefined,
  };
}
