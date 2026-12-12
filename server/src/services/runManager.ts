/**
 * Gestion des calculs : file de tâches (entrepôt × méthode), exécutées dans des worker_threads
 * avec limite de temps. La méthode 1 passe en premier pour chaque entrepôt : ses tournées servent
 * de point de départ à NSGA-II et à la recherche locale de Pareto.
 */
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { cpus } from 'node:os';
import { Worker } from 'node:worker_threads';
import type { Front, Methode, Run, RunRequest } from '@aps/shared';
import type { RawFront, SolverInput } from '../solvers/common.js';
import { indicateursEntrepot } from '../evaluation/compare.js';
import { construireMatrices, type DepotMatrices } from './matrices.js';
import { chargerScenario, enregistrerFront, enregistrerRun } from './storage.js';

const _require = createRequire(import.meta.url);
const EXT = import.meta.url.endsWith('.ts') ? '.ts' : '.js';
const URL_WORKER = new URL(`../solvers/worker${EXT}`, import.meta.url);
const WORKER_EXEC_ARGV: string[] = EXT === '.ts'
  ? [`--import=file://${_require.resolve('tsx/esm')}`]
  : [];
const NB_SLOTS = Math.max(1, Math.min(4, cpus().length - 1));
const ORDRE: Methode[] = ['weighted_sum', 'eps_constraint', 'pls', 'nsga2'];

interface Tache {
  entrepot: string;
  methode: Methode;
  progression: number;
  etat: 'attente' | 'cours' | 'fini';
}

interface RunInterne {
  run: Run;
  workers: Set<Worker>;
  annule: boolean;
}

const runs = new Map<string, RunInterne>();

export function obtenirRun(id: string): Run | undefined {
  return runs.get(id)?.run;
}

export function annulerRun(id: string): boolean {
  const r = runs.get(id);
  if (!r || r.run.statut !== 'en_cours') return false;
  r.annule = true;
  for (const w of r.workers) void w.terminate();
  r.run.statut = 'annule';
  r.run.fin = new Date().toISOString();
  enregistrerRun(r.run);
  return true;
}

function versFront(raw: RawFront, m: DepotMatrices, req: RunRequest, methode: Methode, temps_s: number, runId: string): Front {
  return {
    scenario_id: req.scenario_id,
    entrepot: m.entrepot,
    methode,
    solutions: raw.solutions.map((s) => ({
      tour: s.tour.map((k) => m.ids[k - 1]),
      f1_km: s.f1,
      f2_min: s.f2,
      methode,
      lambda: s.lambda,
      epsilon: s.epsilon,
    })),
    temps_s,
    graine: methode === 'nsga2' ? req.parametres.nsga2.graine : undefined,
    statut: raw.statut,
    message: raw.message,
    run_id: runId,
  };
}

function executerTache(ri: RunInterne, t: Tache, m: DepotMatrices, seeds: number[][] | undefined): Promise<Front> {
  const req = ri.run.requete;
  const limiteMs = req.limite_temps_s * 1000;
  const debut = Date.now();
  const input: SolverInput = {
    D: m.D,
    T: m.T,
    symetrique: m.symetrique,
    service_total_min: m.service_total_min,
    deadline: debut + limiteMs,
    params: req.parametres[t.methode] as unknown as Record<string, number>,
    seeds,
  };
  return new Promise((resolve) => {
    const w = new Worker(URL_WORKER, { workerData: { methode: t.methode, input }, execArgv: WORKER_EXEC_ARGV });
    ri.workers.add(w);
    let fini = false;
    const terminer = (f: Front) => {
      if (fini) return;
      fini = true;
      clearTimeout(garde);
      ri.workers.delete(w);
      void w.terminate();
      resolve(f);
    };
    const erreur = (message: string): Front => ({
      scenario_id: req.scenario_id, entrepot: t.entrepot, methode: t.methode, solutions: [],
      temps_s: (Date.now() - debut) / 1000, statut: 'erreur', message, run_id: ri.run.id,
    });
    // filet de sécurité : le solveur respecte normalement sa limite ; on l'arrête de force 5 s après
    const garde = setTimeout(() => terminer(erreur('Arrêt forcé : limite de temps largement dépassée')), limiteMs + 5000);
    w.on('message', (msg: { type: string; value?: number; result?: RawFront; message?: string }) => {
      if (msg.type === 'progress') t.progression = msg.value ?? 0;
      else if (msg.type === 'result' && msg.result) terminer(versFront(msg.result, m, req, t.methode, (Date.now() - debut) / 1000, ri.run.id));
      else if (msg.type === 'error') terminer(erreur(msg.message ?? 'Erreur du solveur'));
    });
    w.on('error', (e) => terminer(erreur(e.message)));
    w.on('exit', () => terminer(erreur(ri.annule ? 'Calcul annulé' : 'Le thread de calcul s\'est arrêté')));
  });
}

async function executer(ri: RunInterne) {
  const req = ri.run.requete;
  const sc = chargerScenario(req.scenario_id)!;
  const matrices = new Map<string, DepotMatrices>();
  for (const e of req.entrepots) matrices.set(e, construireMatrices(sc.instance, e));

  const methodes = ORDRE.filter((x) => req.methodes.includes(x));
  const taches: Tache[] = req.entrepots.flatMap((e) => methodes.map((methode) => ({ entrepot: e, methode, progression: 0, etat: 'attente' as const })));
  const seedsParEntrepot = new Map<string, number[][]>();
  const frontsParEntrepot = new Map<string, Front[]>();
  const enCours = new Set<Promise<void>>();

  const prete = (t: Tache) => t.etat === 'attente' && (t.methode === 'weighted_sum' || !req.methodes.includes('weighted_sum') ||
    taches.some((u) => u.entrepot === t.entrepot && u.methode === 'weighted_sum' && u.etat === 'fini'));

  const majProgression = () => {
    ri.run.progression = taches.reduce((s, t) => s + (t.etat === 'fini' ? 1 : t.progression), 0) / Math.max(1, taches.length);
  };

  while (!ri.annule && taches.some((t) => t.etat !== 'fini')) {
    const t = taches.find(prete);
    if (t && enCours.size < NB_SLOTS) {
      t.etat = 'cours';
      const m = matrices.get(t.entrepot)!;
      const p = executerTache(ri, t, m, seedsParEntrepot.get(t.entrepot)).then((front) => {
        t.etat = 'fini';
        t.progression = 1;
        if (ri.annule) return;
        if (t.methode === 'weighted_sum') {
          const idx = new Map(m.ids.map((id, k) => [id, k + 1]));
          seedsParEntrepot.set(t.entrepot, front.solutions.map((s) => s.tour.map((id) => idx.get(id)!)));
        }
        ri.run.fronts.push(front);
        if (front.statut === 'erreur') ri.run.erreurs.push(`${t.entrepot} / ${t.methode} : ${front.message}`);
        else enregistrerFront(front);
        const liste = [...(frontsParEntrepot.get(t.entrepot) ?? []), front];
        frontsParEntrepot.set(t.entrepot, liste);
        if (liste.length === methodes.length) {
          ri.run.indicateurs = ri.run.indicateurs.filter((i) => i.entrepot !== t.entrepot).concat(indicateursEntrepot(liste));
        }
        majProgression();
      });
      enCours.add(p);
      void p.finally(() => enCours.delete(p));
    } else if (enCours.size > 0) {
      await Promise.race([...enCours, new Promise((r) => setTimeout(r, 250))]);
      majProgression();
    } else {
      break; // ne devrait pas arriver
    }
  }
  await Promise.all([...enCours]);
  if (!ri.annule) {
    ri.run.statut = 'termine';
    ri.run.progression = 1;
    ri.run.fin = new Date().toISOString();
    enregistrerRun(ri.run);
  }
}

export function lancerRun(req: RunRequest): Run {
  const run: Run = {
    id: randomUUID(),
    requete: req,
    statut: 'en_cours',
    progression: 0,
    fronts: [],
    indicateurs: [],
    erreurs: [],
    debut: new Date().toISOString(),
  };
  const ri: RunInterne = { run, workers: new Set(), annule: false };
  runs.set(run.id, ri);
  executer(ri).catch((e: unknown) => {
    run.statut = 'erreur';
    run.erreurs.push(e instanceof Error ? e.message : String(e));
    run.fin = new Date().toISOString();
    enregistrerRun(run);
  });
  return run;
}
