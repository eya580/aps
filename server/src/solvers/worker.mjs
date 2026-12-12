// server/src/solvers/worker.ts
import { parentPort, workerData } from "node:worker_threads";

// server/src/solvers/epsConstraint.ts
import GLPK from "glpk.js/node";

// server/src/solvers/common.ts
function coutTour(tour, M) {
  if (tour.length === 0) return 0;
  let c = M[0][tour[0]];
  for (let k = 0; k < tour.length - 1; k++) c += M[tour[k]][tour[k + 1]];
  return c + M[tour[tour.length - 1]][0];
}
function evaluer(tour, inp) {
  return { tour, f1: coutTour(tour, inp.D), f2: coutTour(tour, inp.T) + inp.service_total_min };
}
function domine(a, b, eps = 1e-9) {
  return a.f1 <= b.f1 + eps && a.f2 <= b.f2 + eps && (a.f1 < b.f1 - eps || a.f2 < b.f2 - eps);
}
function nonDominees(sols) {
  const tri = [...sols].sort((a, b) => a.f1 - b.f1 || a.f2 - b.f2);
  const res = [];
  let meilleurF2 = Infinity;
  for (const s of tri) {
    if (s.f2 < meilleurF2 - 1e-9) {
      res.push(s);
      meilleurF2 = s.f2;
    }
  }
  return res;
}
function matricePonderee(D, T, a, b) {
  return D.map((ligne, i) => ligne.map((d, j) => a * d + b * T[i][j]));
}
function plusProcheVoisin(W) {
  const n = W.length - 1;
  const visite = new Array(n + 1).fill(false);
  const tour = [];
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
function tolerance(W) {
  let max = 0;
  for (const l of W) for (const v of l) if (v > max) max = v;
  return Math.max(1e-12, max * W.length * 1e-12);
}
function deuxOpt(tourInit, W, symetrique, deadline = Infinity) {
  const tour = [0, ...tourInit, 0];
  const m = tour.length;
  const tol = tolerance(W);
  let ameliore = true;
  while (ameliore && Date.now() < deadline) {
    ameliore = false;
    for (let i = 1; i < m - 2; i++) {
      for (let k = i + 1; k < m - 1; k++) {
        const a = tour[i - 1], b = tour[i], c = tour[k], d = tour[k + 1];
        let delta;
        if (symetrique) {
          delta = W[a][c] + W[b][d] - W[a][b] - W[c][d];
        } else {
          let avant = W[a][b] + W[c][d];
          let apres = W[a][c] + W[b][d];
          for (let t = i; t < k; t++) {
            avant += W[tour[t]][tour[t + 1]];
            apres += W[tour[t + 1]][tour[t]];
          }
          delta = apres - avant;
        }
        if (delta < -tol) {
          for (let x2 = i, y = k; x2 < y; x2++, y--) [tour[x2], tour[y]] = [tour[y], tour[x2]];
          ameliore = true;
        }
      }
    }
  }
  return tour.slice(1, -1);
}
function orOpt(tourInit, W, deadline = Infinity) {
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
function rechercheLocale(tour, W, symetrique, deadline = Infinity) {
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
function cleTour(t) {
  return t.join(",");
}

// server/src/solvers/epsConstraint.ts
var glpkInstance = null;
async function getGlpk() {
  if (!glpkInstance) glpkInstance = await GLPK();
  return glpkInstance;
}
function x(i, j) {
  return `x_${i}_${j}`;
}
function resoudre(glpk, D, T, objectif, epsT, maxD, tmlimS) {
  const n = D.length - 1;
  const N = n + 1;
  const arcs = [];
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) if (i !== j) arcs.push([i, j]);
  const M = objectif === "D" ? D : T;
  const subjectTo = [];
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
          { name: x(i, j), coef: n }
        ],
        bnds: { type: glpk.GLP_UP, lb: 0, ub: n - 1 }
      });
    }
  }
  if (Number.isFinite(epsT)) {
    subjectTo.push({ name: "eps_temps", vars: arcs.map(([a, b]) => ({ name: x(a, b), coef: T[a][b] })), bnds: { type: glpk.GLP_UP, lb: 0, ub: epsT } });
  }
  if (Number.isFinite(maxD)) {
    subjectTo.push({ name: "max_dist", vars: arcs.map(([a, b]) => ({ name: x(a, b), coef: D[a][b] })), bnds: { type: glpk.GLP_UP, lb: 0, ub: maxD } });
  }
  const lp = {
    name: "tsp_eps",
    objective: { direction: glpk.GLP_MIN, name: "obj", vars: arcs.map(([a, b]) => ({ name: x(a, b), coef: M[a][b] })) },
    subjectTo,
    bounds: Array.from({ length: n }, (_, k) => ({ name: `u_${k + 1}`, type: glpk.GLP_DB, lb: 1, ub: Math.max(1, n) })),
    binaries: arcs.map(([a, b]) => x(a, b))
  };
  const res = glpk.solve(lp, { msglev: glpk.GLP_MSG_OFF, tmlim: Math.max(1, Math.floor(tmlimS)), presol: true });
  const st = res.result.status;
  if (st === glpk.GLP_NOFEAS || st === glpk.GLP_INFEAS) return { statut: "infaisable" };
  if (st !== glpk.GLP_OPT && st !== glpk.GLP_FEAS) return { statut: "echec" };
  const succ = new Array(N).fill(-1);
  for (const [a, b] of arcs) if (res.result.vars[x(a, b)] > 0.5) succ[a] = b;
  const tour = [];
  let c = succ[0];
  while (c > 0 && tour.length <= n) {
    tour.push(c);
    c = succ[c];
  }
  if (tour.length !== n) return { statut: "echec" };
  return { statut: st === glpk.GLP_OPT ? "opt" : "faisable", tour };
}
async function epsConstraint(inp, progress2 = () => {
}) {
  const n = inp.D.length - 1;
  const nMax = inp.params.n_max ?? 12;
  if (n === 0) return { solutions: [], statut: "optimal" };
  if (n > nMax) {
    return { solutions: [], statut: "ignore", message: `Entrep\xF4t de ${n} points : au-del\xE0 de n_max = ${nMax}, la m\xE9thode exacte n'est pas lanc\xE9e (utiliser la recherche locale de Pareto).` };
  }
  if (n === 1) {
    const t = [1];
    return { solutions: [{ tour: t, f1: coutTour(t, inp.D), f2: coutTour(t, inp.T) + inp.service_total_min }], statut: "optimal" };
  }
  const glpk = await getGlpk();
  const pas = inp.params.pas_min > 0 ? inp.params.pas_min : 0.1;
  const sols = [];
  let eps = Infinity;
  let toutOptimal = true;
  let message;
  let tMin = null;
  let tMax = null;
  for (let iter = 0; iter < 500; iter++) {
    const reste = (inp.deadline - Date.now()) / 1e3;
    if (reste <= 0.2) {
      toutOptimal = false;
      message = "Limite de temps atteinte : front exact partiel";
      break;
    }
    const r1 = resoudre(glpk, inp.D, inp.T, "D", eps, Infinity, reste);
    if (r1.statut === "infaisable") break;
    if (r1.statut === "echec" || !r1.tour) {
      toutOptimal = false;
      message = "Le solveur n'a pas trouv\xE9 de solution dans le temps imparti";
      break;
    }
    if (r1.statut !== "opt") toutOptimal = false;
    const f1Star = coutTour(r1.tour, inp.D);
    const reste2 = (inp.deadline - Date.now()) / 1e3;
    let tour = r1.tour;
    if (reste2 > 0.2) {
      const r2 = resoudre(glpk, inp.D, inp.T, "T", eps, f1Star + 1e-6, reste2);
      if (r2.tour && (r2.statut === "opt" || r2.statut === "faisable")) tour = r2.tour;
    }
    const tTrajet = coutTour(tour, inp.T);
    sols.push({ tour, f1: coutTour(tour, inp.D), f2: tTrajet + inp.service_total_min, epsilon: Number.isFinite(eps) ? eps + inp.service_total_min : void 0 });
    if (tMax === null) tMax = tTrajet;
    if (tMin === null) {
      const rT = resoudre(glpk, inp.D, inp.T, "T", Infinity, Infinity, Math.max(1, (inp.deadline - Date.now()) / 1e3));
      tMin = rT.tour ? coutTour(rT.tour, inp.T) : 0;
    }
    if (tMax !== null && tMin !== null && tMax - tMin > 1e-9) progress2(Math.min(0.99, (tMax - tTrajet) / (tMax - tMin)));
    eps = tTrajet - pas;
  }
  progress2(1);
  return {
    solutions: nonDominees(sols),
    statut: toutOptimal ? "optimal" : "limite_temps",
    message
  };
}

// server/src/solvers/nsga2.ts
import seedrandom from "seedrandom";
function triNonDominance(pop) {
  const n = pop.length;
  const domines = Array.from({ length: n }, () => []);
  const compteur = new Array(n).fill(0);
  const fronts = [[]];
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
    const suivant = [];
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
function crowding(pop, front) {
  for (const i of front) pop[i].crowding = 0;
  if (front.length <= 2) {
    for (const i of front) pop[i].crowding = Infinity;
    return;
  }
  for (const obj of ["f1", "f2"]) {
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
function croisementOX(p1, p2, rng) {
  const n = p1.length;
  let a = Math.floor(rng() * n), b = Math.floor(rng() * n);
  if (a > b) [a, b] = [b, a];
  const enfant = new Array(n).fill(-1);
  const pris = /* @__PURE__ */ new Set();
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
function mutationInversion(t, rng) {
  const r = [...t];
  let a = Math.floor(rng() * r.length), b = Math.floor(rng() * r.length);
  if (a > b) [a, b] = [b, a];
  for (; a < b; a++, b--) [r[a], r[b]] = [r[b], r[a]];
  return r;
}
function melanger(n, rng) {
  const t = Array.from({ length: n }, (_, i) => i + 1);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [t[i], t[j]] = [t[j], t[i]];
  }
  return t;
}
async function nsga2(inp, progress2 = () => {
}) {
  const n = inp.D.length - 1;
  if (n === 0) return { solutions: [], statut: "heuristique" };
  const N = Math.max(4, Math.round(inp.params.population ?? 100));
  const G = Math.max(1, Math.round(inp.params.generations ?? 300));
  const pc = inp.params.p_croisement ?? 0.9;
  const pm = inp.params.p_mutation ?? 0.2;
  const partM1 = inp.params.part_initiale_m1 ?? 0.2;
  const rng = seedrandom(String(inp.params.graine ?? 2026));
  const evalue = (tour) => ({
    tour,
    f1: coutTour(tour, inp.D),
    f2: coutTour(tour, inp.T) + inp.service_total_min,
    rang: 0,
    crowding: 0
  });
  const vus = /* @__PURE__ */ new Set();
  let pop = [];
  const ajouter = (t) => {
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
  while (pop.length < N) pop.push(evalue(melanger(n, rng)));
  const classer = (p) => {
    const fronts = triNonDominance(p);
    fronts.forEach((f, r) => {
      for (const i of f) p[i].rang = r;
      crowding(p, f);
    });
    return fronts;
  };
  classer(pop);
  const tournoi = () => {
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
    const enfants = [];
    const clesPop = new Set(pop.map((i) => cleTour(i.tour)));
    let tentatives = 0;
    while (enfants.length < N && tentatives < N * 10) {
      tentatives++;
      const p1 = tournoi(), p2 = tournoi();
      let t = rng() < pc && n > 2 ? croisementOX(p1.tour, p2.tour, rng) : [...p1.tour];
      if (rng() < pm || cleTour(t) === cleTour(p1.tour)) t = mutationInversion(t, rng);
      const k = cleTour(t);
      if (clesPop.has(k)) continue;
      clesPop.add(k);
      enfants.push(evalue(t));
    }
    const union = [...pop, ...enfants];
    const fronts = classer(union);
    const suivante = [];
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
    if (g % 5 === 0) progress2((g + 1) / G);
  }
  progress2(1);
  return {
    solutions: nonDominees(pop.filter((i) => i.rang === 0).map((i) => ({ tour: i.tour, f1: i.f1, f2: i.f2 }))),
    statut: interrompu ? "limite_temps" : "heuristique",
    message: interrompu ? "Limite de temps atteinte avant la derni\xE8re g\xE9n\xE9ration" : void 0
  };
}

// server/src/solvers/pls.ts
async function pls(inp, progress2 = () => {
}) {
  const n = inp.D.length - 1;
  if (n === 0) return { solutions: [], statut: "heuristique" };
  const tailleMax = inp.params.taille_archive_max ?? 300;
  const ev = (t) => ({ f1: coutTour(t, inp.D), f2: coutTour(t, inp.T) + inp.service_total_min });
  let archive = [];
  const cles = /* @__PURE__ */ new Set();
  const inserer = (tour) => {
    const k = cleTour(tour);
    if (cles.has(k)) return false;
    const o = ev(tour);
    if (archive.some((a) => domine(a, o) || Math.abs(a.f1 - o.f1) < 1e-9 && Math.abs(a.f2 - o.f2) < 1e-9)) return false;
    archive = archive.filter((a) => !domine(o, a));
    archive.push({ tour, ...o, explore: false });
    cles.add(k);
    return true;
  };
  const departs = inp.seeds && inp.seeds.length > 0 ? inp.seeds : [rechercheLocale(plusProcheVoisin(inp.D), inp.D, inp.symetrique), rechercheLocale(plusProcheVoisin(inp.T), inp.T, inp.symetrique), rechercheLocale(plusProcheVoisin(matricePonderee(inp.D, inp.T, 0.5, 0.5)), matricePonderee(inp.D, inp.T, 0.5, 0.5), inp.symetrique)];
  for (const s of departs) inserer(s);
  let interrompu = false;
  let explores = 0;
  for (; ; ) {
    const cand = archive.find((a) => !a.explore);
    if (!cand) break;
    if (Date.now() > inp.deadline) {
      interrompu = true;
      break;
    }
    cand.explore = true;
    explores++;
    const t = cand.tour;
    for (let i = 0; i < n - 1; i++) {
      for (let k = i + 1; k < n; k++) {
        const v = [...t.slice(0, i), ...t.slice(i, k + 1).reverse(), ...t.slice(k + 1)];
        inserer(v);
      }
    }
    if (archive.length > tailleMax) {
      archive.sort((a, b) => a.f1 - b.f1);
      const pasK = archive.length / tailleMax;
      archive = Array.from({ length: tailleMax }, (_, k) => archive[Math.floor(k * pasK)]);
    }
    const nonExp = archive.filter((a) => !a.explore).length;
    progress2(Math.min(0.99, explores / (explores + nonExp)));
  }
  progress2(1);
  archive.sort((a, b) => a.f1 - b.f1);
  return {
    solutions: archive.map((a) => ({ tour: a.tour, f1: a.f1, f2: a.f2 })),
    statut: interrompu ? "limite_temps" : "heuristique",
    message: interrompu ? "Limite de temps atteinte : archive non enti\xE8rement explor\xE9e" : void 0
  };
}

// server/src/solvers/weightedSum.ts
function resoudreAvecPoids(inp, a, b) {
  const W = matricePonderee(inp.D, inp.T, a, b);
  const depart = plusProcheVoisin(W);
  return rechercheLocale(depart, W, inp.symetrique, inp.deadline);
}
async function weightedSum(inp, progress2 = () => {
}) {
  const n = inp.D.length - 1;
  if (n === 0) return { solutions: [], statut: "heuristique" };
  const pas = inp.params.pas_lambda > 0 ? inp.params.pas_lambda : 0.05;
  const solDist = evaluer(resoudreAvecPoids(inp, 1, 0), inp);
  const solTemps = evaluer(resoudreAvecPoids(inp, 0, 1), inp);
  const R1 = solTemps.f1 - solDist.f1 > 1e-6 * solDist.f1 ? solTemps.f1 - solDist.f1 : Math.max(solDist.f1, 1e-6);
  const R2 = solDist.f2 - solTemps.f2 > 1e-6 * solTemps.f2 ? solDist.f2 - solTemps.f2 : Math.max(solTemps.f2, 1e-6);
  const lambdas = [];
  for (let l = 0; l <= 1 + 1e-9; l += pas) lambdas.push(Math.min(1, Math.round(l * 1e3) / 1e3));
  const sols = [
    { ...solDist, lambda: 1 },
    { ...solTemps, lambda: 0 }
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
    progress2((k + 1) / lambdas.length);
  }
  return {
    solutions: nonDominees(sols),
    statut: interrompu ? "limite_temps" : "heuristique",
    message: interrompu ? "Limite de temps atteinte avant la fin du balayage de \u03BB" : void 0
  };
}

// server/src/solvers/index.ts
var SOLVEURS = {
  weighted_sum: weightedSum,
  nsga2,
  eps_constraint: epsConstraint,
  pls
};

// server/src/solvers/worker.ts
var { methode, input } = workerData;
var dernier = 0;
var progress = (p) => {
  const maintenant = Date.now();
  if (maintenant - dernier > 200 || p >= 1) {
    dernier = maintenant;
    parentPort?.postMessage({ type: "progress", value: p });
  }
};
SOLVEURS[methode](input, progress).then((result) => parentPort?.postMessage({ type: "result", result })).catch((e) => parentPort?.postMessage({ type: "error", message: e instanceof Error ? e.message : String(e) }));
