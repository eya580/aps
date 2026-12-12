import { useEffect, useMemo } from 'react';
import { CircleMarker, MapContainer, Marker, Polyline, Popup, TileLayer, Tooltip, useMap } from 'react-leaflet';
import L, { type LatLngExpression } from 'leaflet';
import { Box, Button, MenuItem, TextField, Typography } from '@mui/material';
import { useState } from 'react';
import type { Depot, Instance, PointDeVente } from '@aps/shared';
import { couleurEntrepot } from '../constants';

const TUILES = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATTRIBUTION = '&copy; contributeurs OpenStreetMap';

function Cadrer({ points }: { points: [number, number][] }) {
  const map = useMap();
  const cle = points.map((p) => p.join(',')).join('|');
  useEffect(() => {
    if (points.length > 0) map.fitBounds(L.latLngBounds(points), { padding: [30, 30], maxZoom: 12 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cle, map]);
  return null;
}

function iconeEntrepot(couleur: string, texte: string) {
  return L.divIcon({
    className: '',
    html: `<div style="background:${couleur};color:#fff;border:2px solid #fff;box-shadow:0 0 0 1px #333;border-radius:4px;padding:1px 4px;font:600 11px sans-serif;white-space:nowrap">${texte}</div>`,
    iconAnchor: [14, 10],
  });
}

function Carte({ hauteur = 460, children, points }: { hauteur?: number; children: React.ReactNode; points: [number, number][] }) {
  return (
    <Box sx={{ height: hauteur, borderRadius: 1, overflow: 'hidden', border: '1px solid', borderColor: 'divider' }}>
      <MapContainer center={[34.5, 9.8]} zoom={6} style={{ height: '100%', width: '100%' }} scrollWheelZoom>
        <TileLayer url={TUILES} attribution={ATTRIBUTION} />
        <Cadrer points={points} />
        {children}
      </MapContainer>
    </Box>
  );
}

/** Écran 1 : points colorés par entrepôt, liens d'affectation, réaffectation au clic. */
export function CarteAffectation({ instance, onReaffecter }: { instance: Instance; onReaffecter?: (pdv: string, entrepot: string) => void }) {
  const index = useMemo(() => new Map(instance.entrepots.map((e, i) => [e.id, i])), [instance]);
  const depots = useMemo(() => new Map(instance.entrepots.map((e) => [e.id, e])), [instance]);
  const tous: [number, number][] = [...instance.entrepots.map((e) => [e.lat, e.lon] as [number, number]), ...instance.points_de_vente.map((p) => [p.lat, p.lon] as [number, number])];
  return (
    <Carte points={tous}>
      {instance.points_de_vente.map((p) => {
        const e = depots.get(p.entrepot)!;
        return <Polyline key={`l-${p.id}`} positions={[[p.lat, p.lon], [e.lat, e.lon]]} pathOptions={{ color: couleurEntrepot(index.get(p.entrepot) ?? 0), weight: 1, opacity: 0.45 }} />;
      })}
      {instance.points_de_vente.map((p) => (
        <CircleMarker key={p.id} center={[p.lat, p.lon]} radius={5 + p.demande / 40} pathOptions={{ color: '#fff', weight: 1, fillColor: couleurEntrepot(index.get(p.entrepot) ?? 0), fillOpacity: 0.9 }}>
          <Popup>
            <PopupPoint p={p} entrepots={instance.entrepots} onReaffecter={onReaffecter} />
          </Popup>
        </CircleMarker>
      ))}
      {instance.entrepots.map((e, i) => (
        <Marker key={e.id} position={[e.lat, e.lon]} icon={iconeEntrepot(couleurEntrepot(i), `${e.id} ${e.nom}`)} />
      ))}
    </Carte>
  );
}

function PopupPoint({ p, entrepots, onReaffecter }: { p: PointDeVente; entrepots: Depot[]; onReaffecter?: (pdv: string, entrepot: string) => void }) {
  const [cible, setCible] = useState(p.entrepot);
  return (
    <Box sx={{ minWidth: 190 }}>
      <Typography variant="subtitle2">{p.id}{p.ville ? ` — ${p.ville}` : ''}</Typography>
      <Typography variant="body2">Demande : {p.demande} · Entrepôt : {p.entrepot}</Typography>
      {onReaffecter && (
        <Box sx={{ mt: 1, display: 'flex', gap: 1, alignItems: 'center' }}>
          <TextField select size="small" label="Réaffecter à" value={cible} onChange={(e) => setCible(e.target.value)} sx={{ minWidth: 120 }}>
            {entrepots.map((e) => <MenuItem key={e.id} value={e.id}>{e.id} {e.nom}</MenuItem>)}
          </TextField>
          <Button size="small" variant="contained" disabled={cible === p.entrepot} onClick={() => onReaffecter(p.id, cible)}>OK</Button>
        </Box>
      )}
    </Box>
  );
}

/** Écran 3 : tournée d'un entrepôt, avec l'ordre de visite. */
export function CarteTournee({ instance, entrepot, tour, couleur = '#d62728' }: { instance: Instance; entrepot: string; tour: string[] | null; couleur?: string }) {
  const e = instance.entrepots.find((x) => x.id === entrepot);
  const points = instance.points_de_vente.filter((p) => p.entrepot === entrepot);
  const parId = new Map(points.map((p) => [p.id, p]));
  if (!e) return null;
  const chemin: LatLngExpression[] = tour ? [[e.lat, e.lon], ...tour.map((id) => [parId.get(id)!.lat, parId.get(id)!.lon] as [number, number]), [e.lat, e.lon]] : [];
  const rang = new Map((tour ?? []).map((id, k) => [id, k + 1]));
  return (
    <Carte hauteur={420} points={[[e.lat, e.lon], ...points.map((p) => [p.lat, p.lon] as [number, number])]}>
      {tour && <Polyline positions={chemin} pathOptions={{ color: couleur, weight: 3 }} />}
      {points.map((p) => (
        <CircleMarker key={p.id} center={[p.lat, p.lon]} radius={9} pathOptions={{ color: '#fff', weight: 1.5, fillColor: couleur, fillOpacity: 0.9 }}>
          <Tooltip permanent direction="center" className="numero">{rang.get(p.id) ?? ''}</Tooltip>
          <Popup>{p.id}{p.ville ? ` — ${p.ville}` : ''} · demande {p.demande}{rang.get(p.id) ? ` · arrêt n°${rang.get(p.id)}` : ''}</Popup>
        </CircleMarker>
      ))}
      <Marker position={[e.lat, e.lon]} icon={iconeEntrepot('#222', `${e.id} ${e.nom}`)} />
    </Carte>
  );
}

/** Écran 4 : toutes les tournées choisies. */
export function CarteReseau({ instance, tours }: { instance: Instance; tours: Record<string, string[]> }) {
  const parId = new Map(instance.points_de_vente.map((p) => [p.id, p]));
  return (
    <Carte points={[...instance.entrepots.map((e) => [e.lat, e.lon] as [number, number]), ...instance.points_de_vente.map((p) => [p.lat, p.lon] as [number, number])]}>
      {instance.entrepots.map((e, i) => {
        const t = tours[e.id];
        if (!t) return null;
        const chemin: LatLngExpression[] = [[e.lat, e.lon], ...t.map((id) => [parId.get(id)!.lat, parId.get(id)!.lon] as [number, number]), [e.lat, e.lon]];
        return <Polyline key={e.id} positions={chemin} pathOptions={{ color: couleurEntrepot(i), weight: 3 }} />;
      })}
      {instance.points_de_vente.map((p) => {
        const i = instance.entrepots.findIndex((e) => e.id === p.entrepot);
        return <CircleMarker key={p.id} center={[p.lat, p.lon]} radius={4} pathOptions={{ color: '#fff', weight: 1, fillColor: couleurEntrepot(i), fillOpacity: tours[p.entrepot] ? 1 : 0.35 }} />;
      })}
      {instance.entrepots.map((e, i) => <Marker key={e.id} position={[e.lat, e.lon]} icon={iconeEntrepot(couleurEntrepot(i), `${e.id} ${e.nom}`)} />)}
    </Carte>
  );
}
