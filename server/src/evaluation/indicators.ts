/**
 * Indicateurs de qualité d'un front bi-objectif (minimisation).
 * Les objectifs sont normalisés entre le point idéal et le point nadir du front de référence,
 * pour que les km et les minutes soient comparables.
 */
import { domine, nonDominees } from '../solvers/common.js';

export interface Pt {
  f1: number;
  f2: number;
}

export interface Bornes {
  min1: number;
  max1: number;
  min2: number;
  max2: number;
}

export function bornesDe(ref: Pt[]): Bornes {
  const b = { min1: Infinity, max1: -Infinity, min2: Infinity, max2: -Infinity };
  for (const p of ref) {
    b.min1 = Math.min(b.min1, p.f1);
    b.max1 = Math.max(b.max1, p.f1);
    b.min2 = Math.min(b.min2, p.f2);
    b.max2 = Math.max(b.max2, p.f2);
  }
  return b;
}

export function normaliser(p: Pt, b: Bornes): Pt {
  const r1 = b.max1 - b.min1 > 1e-12 ? b.max1 - b.min1 : 1;
  const r2 = b.max2 - b.min2 > 1e-12 ? b.max2 - b.min2 : 1;
  return { f1: (p.f1 - b.min1) / r1, f2: (p.f2 - b.min2) / r2 };
}

/** Hypervolume 2D (aire dominée jusqu'au point de référence (1,1 ; 1,1) en espace normalisé). */
export function hypervolume(front: Pt[], b: Bornes, ref = { f1: 1.1, f2: 1.1 }): number {
  const pts = nonDominees(front.map((p) => normaliser(p, b))).filter((p) => p.f1 < ref.f1 && p.f2 < ref.f2);
  let hv = 0;
  let f2Prec = ref.f2;
  for (const p of pts) {
    // trié par f1 croissant, donc f2 décroissant
    hv += (ref.f1 - p.f1) * (f2Prec - p.f2);
    f2Prec = p.f2;
  }
  return hv;
}

/** IGD : distance moyenne de chaque point de référence au point le plus proche du front. */
export function igd(front: Pt[], ref: Pt[], b: Bornes): number {
  if (front.length === 0 || ref.length === 0) return NaN;
  const F = front.map((p) => normaliser(p, b));
  const R = ref.map((p) => normaliser(p, b));
  let s = 0;
  for (const r of R) {
    let dMin = Infinity;
    for (const f of F) dMin = Math.min(dMin, Math.hypot(r.f1 - f.f1, r.f2 - f.f2));
    s += dMin;
  }
  return s / R.length;
}

/** C(A, B) : part des solutions de B dominées (ou égalées) par au moins une solution de A. */
export function couverture(A: Pt[], B: Pt[]): number {
  if (B.length === 0) return NaN;
  const egal = (a: Pt, b: Pt) => Math.abs(a.f1 - b.f1) < 1e-9 && Math.abs(a.f2 - b.f2) < 1e-9;
  const n = B.filter((b) => A.some((a) => domine(a, b) || egal(a, b))).length;
  return n / B.length;
}

/** Front de référence : union non dominée de tous les fronts fournis. */
export function frontReference(fronts: Pt[][]): Pt[] {
  return nonDominees(fronts.flat());
}
