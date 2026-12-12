import { Alert, AlertTitle, Box, Paper, Typography } from '@mui/material';
import { ErreurApi } from '../api/client';

export function Erreur({ erreur }: { erreur: unknown }) {
  if (!erreur) return null;
  const e = erreur as Error;
  const details = erreur instanceof ErreurApi ? erreur.details : [];
  return (
    <Alert severity="error" sx={{ my: 1 }}>
      <AlertTitle>{e.message}</AlertTitle>
      {details.slice(0, 8).map((d) => <div key={d}>{d}</div>)}
    </Alert>
  );
}

export function Section({ titre, action, children }: { titre: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <Paper variant="outlined" sx={{ p: 2, mb: 2 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', mb: 1.5, gap: 1 }}>
        <Typography variant="h6" sx={{ flex: 1, fontSize: 17 }}>{titre}</Typography>
        {action}
      </Box>
      {children}
    </Paper>
  );
}

export function AucunScenario() {
  return <Alert severity="info">Choisir d'abord un scénario sur l'écran « 1. Données ».</Alert>;
}
