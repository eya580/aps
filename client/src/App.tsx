import { AppBar, Box, Chip, Container, Tab, Tabs, Toolbar, Typography } from '@mui/material';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { DataPage } from './pages/DataPage';
import { ParetoPage } from './pages/ParetoPage';
import { SolvePage } from './pages/SolvePage';
import { SummaryPage } from './pages/SummaryPage';
import { useStore } from './store/store';

const ECRANS = [
  { chemin: '/donnees', titre: '1. Données' },
  { chemin: '/resolution', titre: '2. Résolution' },
  { chemin: '/front', titre: '3. Front et choix' },
  { chemin: '/synthese', titre: '4. Synthèse et export' },
];

export default function App() {
  const location = useLocation();
  const navigate = useNavigate();
  const scenarioId = useStore((s) => s.scenarioId);
  const courant = ECRANS.find((e) => location.pathname.startsWith(e.chemin))?.chemin ?? false;
  return (
    <Box sx={{ minHeight: '100vh', bgcolor: '#f5f6f8' }}>
      <AppBar position="sticky" color="default" elevation={1} sx={{ bgcolor: '#fff' }}>
        <Toolbar sx={{ gap: 3 }}>
          <Typography variant="h6" sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}>APS · Tournées bi-objectif</Typography>
          <Tabs value={courant} onChange={(_, v: string) => navigate(v)} sx={{ flex: 1 }}>
            {ECRANS.map((e) => <Tab key={e.chemin} value={e.chemin} label={e.titre} />)}
          </Tabs>
          {scenarioId && <Chip label={scenarioId} variant="outlined" />}
        </Toolbar>
      </AppBar>
      <Container maxWidth="xl" sx={{ py: 3 }}>
        <Routes>
          <Route path="/donnees" element={<DataPage />} />
          <Route path="/resolution" element={<SolvePage />} />
          <Route path="/front" element={<ParetoPage />} />
          <Route path="/synthese" element={<SummaryPage />} />
          <Route path="*" element={<Navigate to="/donnees" replace />} />
        </Routes>
      </Container>
    </Box>
  );
}
