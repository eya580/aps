import seedrandom from 'seedrandom';
import type { Instance, PointDeVente } from '@aps/shared';

export interface DepotMatrices {
  entrepot: string;
  ids: string[];          // ids des points de vente ; l'indice k du tableau = nœud k+1
  points: PointDeVente[];
  D: number[][];          // km, (n+1) x (n+1), nœud 0 = entrepôt
  T: number[][];          // minutes de trajet, (n+1) x (n+1)
  symetrique: boolean;
  service_total_min: number;
}

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const r = 6371;
  const toRad = (x: number) => (x * Math.PI) / 180;
  const dp = toRad(lat2 - lat1);
  const dl = toRad(lon2 - lon1);
  const a = Math.sin(dp / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dl / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(a));
}

/**
 * Facteur de congestion d'un arc, tiré avec une graine propre à la paire de nœuds.
 * Il ne dépend que de (graine, a, b) : modifier l'affectation ne change pas les autres arcs,
 * ce qui permet de ne recalculer que les entrepôts concernés.
 */
function facteurCongestion(graine: number, a: string, b: string, min: number, max: number, symetrique: boolean): number {
  const [x, y] = symetrique && a > b ? [b, a] : [a, b];
  const rng = seedrandom(`${graine}|${x}|${y}`);
  return min + (max - min) * rng();
}

const cache = new Map<string, DepotMatrices>();

export function construireMatrices(instance: Instance, entrepotId: string): DepotMatrices {
  const depot = instance.entrepots.find((e) => e.id === entrepotId);
  if (!depot) throw new Error(`Entrepôt inconnu : ${entrepotId}`);
  const points = instance.points_de_vente
    .filter((p) => p.entrepot === entrepotId)
    .sort((a, b) => a.id.localeCompare(b.id));
  const p = instance.parametres_matrices;
  const cle = JSON.stringify([instance.scenario_id, instance.graine_matrices, p, depot, points.map((q) => [q.id, q.lat, q.lon])]);
  const enCache = cache.get(cle);
  if (enCache) return enCache;

  const noeuds = [{ id: depot.id, lat: depot.lat, lon: depot.lon }, ...points];
  const n = noeuds.length;
  const symetrique = !p.matrice_asymetrique;
  const D: number[][] = Array.from({ length: n }, () => new Array(n).fill(0));
  const T: number[][] = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const d = haversineKm(noeuds[i].lat, noeuds[i].lon, noeuds[j].lat, noeuds[j].lon) * p.facteur_detour;
      const f = facteurCongestion(instance.graine_matrices, noeuds[i].id, noeuds[j].id, p.congestion_min, p.congestion_max, symetrique);
      D[i][j] = d;
      T[i][j] = (d / p.vitesse_kmh) * 60 * f;
    }
  }
  const res: DepotMatrices = {
    entrepot: entrepotId,
    ids: points.map((q) => q.id),
    points,
    D,
    T,
    symetrique,
    service_total_min: points.length * p.temps_service_min,
  };
  if (cache.size > 200) cache.clear();
  cache.set(cle, res);
  return res;
}
