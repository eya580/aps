import { CartesianGrid, Legend, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis } from 'recharts';
import { Box, Paper, Typography } from '@mui/material';
import type { Front, Methode, Solution } from '@aps/shared';
import { fmt, methode } from '../constants';

interface Pt {
  x: number;
  y: number;
  sol: Solution;
}

function InfoBulle({ active, payload }: { active?: boolean; payload?: { payload: Pt }[] }) {
  if (!active || !payload?.length) return null;
  const s = payload[0].payload.sol;
  return (
    <Paper sx={{ p: 1 }} elevation={3}>
      <Typography variant="caption" display="block"><b>{methode(s.methode).court}</b></Typography>
      <Typography variant="caption" display="block">Distance : {fmt(s.f1_km)} km</Typography>
      <Typography variant="caption" display="block">Temps : {fmt(s.f2_min)} min</Typography>
      {s.lambda !== undefined && <Typography variant="caption" display="block">λ = {s.lambda}</Typography>}
      <Typography variant="caption" color="text.secondary">Cliquer pour afficher la tournée</Typography>
    </Paper>
  );
}

/** Front de Pareto distance/temps, méthodes superposées. Un clic sur un point le sélectionne. */
export function ParetoChart({ fronts, selection, choisie, onSelect }: {
  fronts: Front[];
  selection: Solution | null;
  choisie: Solution | null;
  onSelect: (s: Solution) => void;
}) {
  const series = fronts.filter((f) => f.solutions.length > 0);
  const pts = (sols: Solution[]): Pt[] => sols.map((s) => ({ x: s.f1_km, y: s.f2_min, sol: s }));
  if (series.length === 0) {
    return <Box sx={{ p: 4, textAlign: 'center', color: 'text.secondary' }}>Aucun front calculé pour cet entrepôt : lancer une résolution.</Box>;
  }
  return (
    <ResponsiveContainer width="100%" height={420}>
      <ScatterChart margin={{ top: 10, right: 20, bottom: 30, left: 20 }}>
        <CartesianGrid strokeDasharray="3 3" />
        <XAxis type="number" dataKey="x" name="Distance" unit=" km" domain={['auto', 'auto']} tickFormatter={(v: number) => fmt(v, 0)}
          label={{ value: 'Distance totale f1 (km)', position: 'insideBottom', offset: -15 }} />
        <YAxis type="number" dataKey="y" name="Temps" unit=" min" domain={['auto', 'auto']} tickFormatter={(v: number) => fmt(v, 0)}
          label={{ value: 'Temps total f2 (min)', angle: -90, position: 'insideLeft', offset: -5 }} width={80} />
        <ZAxis range={[80, 80]} />
        <Tooltip content={<InfoBulle />} />
        <Legend verticalAlign="top" />
        {series.map((f) => {
          const m = methode(f.methode as Methode);
          return (
            <Scatter key={f.methode} name={`${m.court} (${f.solutions.length})`} data={pts(f.solutions)} fill={m.couleur} shape={m.forme}
              line={{ stroke: m.couleur, strokeOpacity: 0.35 }} cursor="pointer" isAnimationActive={false}
              onClick={(d: unknown) => onSelect((d as { payload: Pt }).payload.sol)} />
          );
        })}
        {choisie && <Scatter name="Compromis validé" data={pts([choisie])} fill="#000" shape="star" legendType="star" isAnimationActive={false} />}
        {selection && <Scatter name="Sélection" data={pts([selection])} fill="none" stroke="#000" strokeWidth={2} shape="circle" legendType="circle" isAnimationActive={false} />}
      </ScatterChart>
    </ResponsiveContainer>
  );
}
