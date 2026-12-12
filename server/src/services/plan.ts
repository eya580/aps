/**
 * Synthèse du réseau et export du plan de tournées (cahier des charges, section 4.4 et section 5).
 */
import ExcelJS from 'exceljs';
import type { Instance, LigneSynthese, Synthese } from '@aps/shared';
import { construireMatrices } from './matrices.js';
import { lireChoix } from './storage.js';

export function synthese(instance: Instance): Synthese {
  const choix = lireChoix(instance.scenario_id);
  const lignes: LigneSynthese[] = instance.entrepots.map((e) => {
    const nb = instance.points_de_vente.filter((p) => p.entrepot === e.id).length;
    const c = choix[e.id];
    if (nb === 0) return { entrepot: e.id, nom: e.nom, nb_arrets: 0, distance_km: 0, temps_min: 0, methode: null };
    return {
      entrepot: e.id,
      nom: e.nom,
      nb_arrets: nb,
      distance_km: c ? c.solution.f1_km : null,
      temps_min: c ? c.solution.f2_min : null,
      methode: c ? c.solution.methode : null,
    };
  });
  return {
    scenario_id: instance.scenario_id,
    lignes,
    total_distance_km: lignes.reduce((s, l) => s + (l.distance_km ?? 0), 0),
    total_temps_min: lignes.reduce((s, l) => s + (l.temps_min ?? 0), 0),
    total_arrets: lignes.reduce((s, l) => s + l.nb_arrets, 0),
    entrepots_sans_choix: lignes.filter((l) => l.nb_arrets > 0 && l.distance_km === null).map((l) => l.entrepot),
  };
}

export interface LignePlan {
  scenario_id: string;
  entrepot: string;
  nom_entrepot: string;
  methode: string;
  rang: number;
  noeud: string;
  type: 'depart' | 'point_de_vente' | 'retour';
  lat: number;
  lon: number;
  demande: number;
  distance_troncon_km: number;
  temps_troncon_min: number;
  distance_cumulee_km: number;
  temps_cumule_min: number;
}

export function plan(instance: Instance): LignePlan[] {
  const choix = lireChoix(instance.scenario_id);
  const service = instance.parametres_matrices.temps_service_min;
  const res: LignePlan[] = [];
  for (const e of instance.entrepots) {
    const c = choix[e.id];
    if (!c) continue;
    const m = construireMatrices(instance, e.id);
    const idx = new Map(m.ids.map((id, k) => [id, k + 1]));
    const base = { scenario_id: instance.scenario_id, entrepot: e.id, nom_entrepot: e.nom, methode: c.solution.methode };
    res.push({ ...base, rang: 0, noeud: e.id, type: 'depart', lat: e.lat, lon: e.lon, demande: 0, distance_troncon_km: 0, temps_troncon_min: 0, distance_cumulee_km: 0, temps_cumule_min: 0 });
    let prec = 0, dCum = 0, tCum = 0;
    c.solution.tour.forEach((id, k) => {
      const j = idx.get(id)!;
      const p = m.points[j - 1];
      const d = m.D[prec][j], t = m.T[prec][j] + service;
      dCum += d;
      tCum += t;
      res.push({ ...base, rang: k + 1, noeud: id, type: 'point_de_vente', lat: p.lat, lon: p.lon, demande: p.demande, distance_troncon_km: d, temps_troncon_min: t, distance_cumulee_km: dCum, temps_cumule_min: tCum });
      prec = j;
    });
    const d = m.D[prec][0], t = m.T[prec][0];
    res.push({ ...base, rang: c.solution.tour.length + 1, noeud: e.id, type: 'retour', lat: e.lat, lon: e.lon, demande: 0, distance_troncon_km: d, temps_troncon_min: t, distance_cumulee_km: dCum + d, temps_cumule_min: tCum + t });
  }
  return res;
}

const arrondi = (x: number) => Math.round(x * 100) / 100;

export function planCsv(instance: Instance): string {
  const lignes = plan(instance);
  const cols: (keyof LignePlan)[] = ['scenario_id', 'entrepot', 'nom_entrepot', 'methode', 'rang', 'noeud', 'type', 'lat', 'lon', 'demande', 'distance_troncon_km', 'temps_troncon_min', 'distance_cumulee_km', 'temps_cumule_min'];
  const fmt = (v: unknown) => (typeof v === 'number' ? String(arrondi(v)).replace('.', ',') : String(v));
  // séparateur « ; » et virgule décimale : s'ouvre directement dans Excel en français
  return '﻿' + [cols.join(';'), ...lignes.map((l) => cols.map((c) => fmt(l[c])).join(';'))].join('\r\n');
}

export async function planXlsx(instance: Instance): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'APS Module 2';
  const s = synthese(instance);
  const ws1 = wb.addWorksheet('Synthèse');
  ws1.columns = [
    { header: 'Entrepôt', key: 'entrepot', width: 12 },
    { header: 'Nom', key: 'nom', width: 16 },
    { header: 'Arrêts', key: 'nb_arrets', width: 10 },
    { header: 'Distance (km)', key: 'distance_km', width: 15 },
    { header: 'Temps (min)', key: 'temps_min', width: 14 },
    { header: 'Méthode retenue', key: 'methode', width: 18 },
  ];
  s.lignes.forEach((l) => ws1.addRow({ ...l, distance_km: l.distance_km === null ? '' : arrondi(l.distance_km), temps_min: l.temps_min === null ? '' : arrondi(l.temps_min), methode: l.methode ?? 'non choisi' }));
  const tot = ws1.addRow({ entrepot: 'TOTAL', nb_arrets: s.total_arrets, distance_km: arrondi(s.total_distance_km), temps_min: arrondi(s.total_temps_min) });
  tot.font = { bold: true };
  ws1.getRow(1).font = { bold: true };

  const ws2 = wb.addWorksheet('Plan de tournées');
  const lignes = plan(instance);
  ws2.columns = Object.keys(lignes[0] ?? { scenario_id: '' }).map((k) => ({ header: k, key: k, width: 16 }));
  lignes.forEach((l) => ws2.addRow(Object.fromEntries(Object.entries(l).map(([k, v]) => [k, typeof v === 'number' ? arrondi(v) : v]))));
  ws2.getRow(1).font = { bold: true };

  const ws3 = wb.addWorksheet('Paramètres');
  ws3.addRow(['scenario_id', instance.scenario_id]);
  ws3.addRow(['graine', instance.graine]);
  ws3.addRow(['graine_matrices', instance.graine_matrices]);
  for (const [k, v] of Object.entries(instance.parametres_matrices)) ws3.addRow([k, String(v)]);
  ws3.addRow(['exporté le', new Date().toISOString()]);
  return Buffer.from(await wb.xlsx.writeBuffer());
}
