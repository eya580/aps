/**
 * Recherche locale de Pareto (Pareto Local Search, Lust et Teghem 2010) — alternative à la méthode 3
 * pour les entrepôts trop grands pour la méthode exacte (cahier des charges, section 4.3).
 * Archive de solutions non dominées ; chaque solution non explorée génère tous ses voisins 2-opt,
 * et les voisins non dominés entrent dans l'archive. Arrêt quand tout est exploré ou à la limite de temps.
 */
import { cleTour, coutTour, domine, matricePonderee, plusProcheVoisin, rechercheLocale, type Progress, type RawFront, type SolverInput } from './common.js';

interface Elem {
  tour: number[];
  f1: number;
  f2: number;
  explore: boolean;
}

export async function pls(inp: SolverInput, progress: Progress = () => {}): Promise<RawFront> {
  const n = inp.D.length - 1;
  if (n === 0) return { solutions: [], statut: 'heuristique' };
  const tailleMax = inp.params.taille_archive_max ?? 300;
  const ev = (t: number[]) => ({ f1: coutTour(t, inp.D), f2: coutTour(t, inp.T) + inp.service_total_min });

  let archive: Elem[] = [];
  const cles = new Set<string>();
  const inserer = (tour: number[]): boolean => {
    const k = cleTour(tour);
    if (cles.has(k)) return false;
    const o = ev(tour);
    if (archive.some((a) => domine(a, o) || (Math.abs(a.f1 - o.f1) < 1e-9 && Math.abs(a.f2 - o.f2) < 1e-9))) return false;
    archive = archive.filter((a) => !domine(o, a));
    archive.push({ tour, ...o, explore: false });
    cles.add(k);
    return true;
  };

  const departs = inp.seeds && inp.seeds.length > 0
    ? inp.seeds
    : [rechercheLocale(plusProcheVoisin(inp.D), inp.D, inp.symetrique), rechercheLocale(plusProcheVoisin(inp.T), inp.T, inp.symetrique), rechercheLocale(plusProcheVoisin(matricePonderee(inp.D, inp.T, 0.5, 0.5)), matricePonderee(inp.D, inp.T, 0.5, 0.5), inp.symetrique)];
  for (const s of departs) inserer(s);

  let interrompu = false;
  let explores = 0;
  for (;;) {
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
      // réduction : on garde des solutions régulièrement espacées le long de f1
      archive.sort((a, b) => a.f1 - b.f1);
      const pasK = archive.length / tailleMax;
      archive = Array.from({ length: tailleMax }, (_, k) => archive[Math.floor(k * pasK)]);
    }
    const nonExp = archive.filter((a) => !a.explore).length;
    progress(Math.min(0.99, explores / (explores + nonExp)));
  }
  progress(1);
  archive.sort((a, b) => a.f1 - b.f1);
  return {
    solutions: archive.map((a) => ({ tour: a.tour, f1: a.f1, f2: a.f2 })),
    statut: interrompu ? 'limite_temps' : 'heuristique',
    message: interrompu ? 'Limite de temps atteinte : archive non entièrement explorée' : undefined,
  };
}
