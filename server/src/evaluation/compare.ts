import type { Front, Indicateurs, Methode } from '@aps/shared';
import { bornesDe, couverture, frontReference, hypervolume, igd, type Pt } from './indicators.js';

const pts = (f: Front): Pt[] => f.solutions.map((s) => ({ f1: s.f1_km, f2: s.f2_min }));

/**
 * Indicateurs pour les fronts d'UN entrepôt.
 * Front de référence = union non dominée de tous les fronts (contient le front exact quand il existe).
 */
export function indicateursEntrepot(fronts: Front[]): Indicateurs[] {
  const utiles = fronts.filter((f) => f.solutions.length > 0);
  if (utiles.length === 0) return [];
  const ref = frontReference(utiles.map(pts));
  const b = bornesDe(ref);
  return utiles.map((f) => {
    const cov: Partial<Record<Methode, number>> = {};
    for (const autre of utiles) if (autre.methode !== f.methode) cov[autre.methode] = couverture(pts(f), pts(autre));
    return {
      entrepot: f.entrepot,
      methode: f.methode,
      hv: hypervolume(pts(f), b),
      igd: igd(pts(f), ref, b),
      nb_solutions: f.solutions.length,
      temps_s: f.temps_s,
      couverture: cov,
    };
  });
}
