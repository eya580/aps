/**
 * Campagne d'expérimentation (livrable T5), hors interface.
 *
 *   npm run experiment -- --instances TN-S-seed2026,TN-M-seed2026,TN-L-seed2026 --runs 10 --time 20
 *
 * Protocole : pour chaque instance et chaque entrepôt,
 *   - méthode 1 (déterministe) : 1 exécution
 *   - méthode 3 : ε-contrainte exacte si n ≤ n_max, sinon recherche locale de Pareto ; 1 exécution
 *   - NSGA-II (stochastique) : --runs exécutions, graines 2026, 2027, ...
 * Front de référence = union non dominée de toutes les exécutions de l'entrepôt.
 * Sorties dans results/ : résultats bruts (une ligne par exécution) et résumé moyenne ± écart type.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Methode } from '@aps/shared';
import { bornesDe, couverture, frontReference, hypervolume, igd, type Pt } from '../evaluation/indicators.js';
import type { RawFront, SolverInput } from '../solvers/common.js';
import { SOLVEURS } from '../solvers/index.js';
import { construireMatrices } from '../services/matrices.js';
import { chargerScenario, DOSSIER_RESULTATS, listerScenarios } from '../services/storage.js';

function arg(nom: string, defaut: string): string {
  const i = process.argv.indexOf(`--${nom}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : defaut;
}

const instances = arg('instances', listerScenarios().filter((s) => s.source === 'fourni').map((s) => s.scenario_id).join(',')).split(',').filter(Boolean);
const nbRuns = Number(arg('runs', '10'));
const limite = Number(arg('time', '20'));
const nMax = Number(arg('nmax', '12'));
const population = Number(arg('population', '100'));
const generations = Number(arg('generations', '300'));

interface Ligne {
  instance: string;
  entrepot: string;
  n: number;
  methode: Methode;
  graine: number | '';
  statut: string;
  nb_solutions: number;
  hv: number;
  igd: number;
  temps_s: number;
  c_m1_couvre: number;     // C(M1, cette méthode)
  c_couvre_m1: number;     // C(cette méthode, M1)
}

const pts = (r: RawFront): Pt[] => r.solutions.map((s) => ({ f1: s.f1, f2: s.f2 }));
const lignes: Ligne[] = [];
const machine = `${process.platform} ${process.arch}, Node ${process.version}`;

console.log(`Expérimentation : ${instances.join(', ')} | ${nbRuns} exécutions NSGA-II | limite ${limite} s | ${machine}`);

for (const id of instances) {
  const sc = chargerScenario(id);
  if (!sc) {
    console.error(`Scénario introuvable : ${id}`);
    continue;
  }
  for (const e of sc.instance.entrepots) {
    const m = construireMatrices(sc.instance, e.id);
    const n = m.ids.length;
    if (n < 2) continue;
    const base = (params: Record<string, number>, seeds?: number[][]): SolverInput => ({
      D: m.D, T: m.T, symetrique: m.symetrique, service_total_min: m.service_total_min,
      deadline: Date.now() + limite * 1000, params, seeds,
    });
    const execs: { methode: Methode; graine: number | ''; r: RawFront; t: number }[] = [];
    const chrono = async (methode: Methode, inp: SolverInput, graine: number | '') => {
      const t0 = performance.now();
      const r = await SOLVEURS[methode](inp);
      execs.push({ methode, graine, r, t: (performance.now() - t0) / 1000 });
      return r;
    };
    const m1 = await chrono('weighted_sum', base({ pas_lambda: 0.05 }), '');
    const seeds = m1.solutions.map((s) => s.tour);
    if (n <= nMax) await chrono('eps_constraint', base({ pas_min: 0.01, n_max: nMax }), '');
    else await chrono('pls', base({ taille_archive_max: 300 }, seeds), '');
    for (let k = 0; k < nbRuns; k++) {
      await chrono('nsga2', base({ population, generations, p_croisement: 0.9, p_mutation: 0.2, graine: 2026 + k, part_initiale_m1: 0.2 }, seeds), 2026 + k);
    }
    const ref = frontReference(execs.map((x) => pts(x.r)));
    const b = bornesDe(ref);
    for (const x of execs) {
      lignes.push({
        instance: id, entrepot: e.id, n, methode: x.methode, graine: x.graine, statut: x.r.statut,
        nb_solutions: x.r.solutions.length,
        hv: hypervolume(pts(x.r), b),
        igd: igd(pts(x.r), ref, b),
        temps_s: x.t,
        c_m1_couvre: couverture(pts(m1), pts(x.r)),
        c_couvre_m1: couverture(pts(x.r), pts(m1)),
      });
    }
    console.log(`  ${id} ${e.id} (n=${n}) : référence ${ref.length} points`);
  }
}

// Résumé 1 : par instance, entrepôt et méthode — moyenne ± écart type sur les exécutions (graines)
const moy = (v: number[]) => (v.length ? v.reduce((a, x) => a + x, 0) / v.length : NaN);
const et = (v: number[]) => (v.length > 1 ? Math.sqrt(v.reduce((a, x) => a + (x - moy(v)) ** 2, 0) / (v.length - 1)) : 0);
const grouper = <K extends string>(cle: (l: Ligne) => K) => {
  const g = new Map<K, Ligne[]>();
  for (const l of lignes) g.set(cle(l), [...(g.get(cle(l)) ?? []), l]);
  return g;
};
const fini = (v: number[]) => v.filter((x) => Number.isFinite(x));
const resumeEntrepot = [...grouper((l) => `${l.instance}|${l.entrepot}|${l.methode}`).entries()].map(([k, ls]) => {
  const [instance, entrepot, methode] = k.split('|');
  return {
    instance, entrepot, n: ls[0].n, methode, executions: ls.length,
    hv_moy: moy(fini(ls.map((l) => l.hv))), hv_et: et(fini(ls.map((l) => l.hv))),
    igd_moy: moy(fini(ls.map((l) => l.igd))), igd_et: et(fini(ls.map((l) => l.igd))),
    nb_sol_moy: moy(ls.map((l) => l.nb_solutions)),
    temps_moy_s: moy(ls.map((l) => l.temps_s)),
  };
});
// Résumé 2 : par instance et méthode — moyenne sur les entrepôts des moyennes par entrepôt
const resume = [...new Set(resumeEntrepot.map((r) => `${r.instance}|${r.methode}`))].map((k) => {
  const [instance, methode] = k.split('|');
  const rs = resumeEntrepot.filter((r) => r.instance === instance && r.methode === methode);
  return {
    instance, methode, entrepots: rs.length,
    hv_moy: moy(fini(rs.map((r) => r.hv_moy))),
    igd_moy: moy(fini(rs.map((r) => r.igd_moy))),
    hv_et_graines_moy: moy(rs.map((r) => r.hv_et)),
    nb_sol_moy: moy(rs.map((r) => r.nb_sol_moy)),
    temps_moy_s: moy(rs.map((r) => r.temps_moy_s)),
  };
});

const versCsv = (rows: Record<string, unknown>[]) => {
  if (!rows.length) return '';
  const cols = Object.keys(rows[0]);
  const f = (v: unknown) => (typeof v === 'number' ? (Number.isFinite(v) ? v.toFixed(4) : '') : String(v));
  return [cols.join(','), ...rows.map((r) => cols.map((c) => f(r[c])).join(','))].join('\n');
};

mkdirSync(DOSSIER_RESULTATS, { recursive: true });
const horo = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const fBrut = join(DOSSIER_RESULTATS, `experiment_${horo}_brut.csv`);
const fRes = join(DOSSIER_RESULTATS, `experiment_${horo}_resume.csv`);
const fEnt = join(DOSSIER_RESULTATS, `experiment_${horo}_par_entrepot.csv`);
writeFileSync(fBrut, versCsv(lignes as unknown as Record<string, unknown>[]));
writeFileSync(fRes, versCsv(resume));
writeFileSync(fEnt, versCsv(resumeEntrepot));
console.table(resume.map((r) => ({
  instance: r.instance, methode: r.methode, entrepots: r.entrepots,
  'HV moyen': r.hv_moy.toFixed(3), 'IGD moyen': r.igd_moy.toFixed(4),
  'écart type HV (graines)': r.hv_et_graines_moy.toFixed(4), '|PF| moyen': r.nb_sol_moy.toFixed(1), 'temps moyen (s)': r.temps_moy_s.toFixed(3),
})));
console.log(`Résultats : ${fBrut}\n           ${fEnt}\n           ${fRes}\nMachine : ${machine}`);
