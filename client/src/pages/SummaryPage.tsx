import { useQuery } from '@tanstack/react-query';
import { Alert, Box, Button, Stack, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material';
import Grid from '@mui/material/Grid2';
import { api } from '../api/client';
import { useChoix, useScenario, useSynthese } from '../api/hooks';
import { AucunScenario, Erreur, Section } from '../components/common';
import { CarteReseau } from '../components/Maps';
import { fmt, methode } from '../constants';
import { useStore } from '../store/store';

export function SummaryPage() {
  const scenarioId = useStore((s) => s.scenarioId);
  const scenario = useScenario();
  const synthese = useSynthese();
  const choix = useChoix();
  const comparaison = useQuery({ queryKey: ['comparaison'], queryFn: api.comparer, refetchOnMount: 'always' });

  if (!scenarioId) return <AucunScenario />;
  const s = synthese.data;
  const tours = Object.fromEntries(Object.entries(choix.data ?? {}).map(([e, c]) => [e, c.solution.tour]));

  return (
    <Grid container spacing={2}>
      <Grid size={{ xs: 12, lg: 6 }}>
        <Section titre={`Synthèse du réseau — ${scenarioId}`} action={
          <Stack direction="row" spacing={1}>
            <Button variant="outlined" href={api.urlExport(scenarioId, 'csv')} disabled={!s || Object.keys(tours).length === 0}>Export CSV</Button>
            <Button variant="contained" href={api.urlExport(scenarioId, 'xlsx')} disabled={!s || Object.keys(tours).length === 0}>Export Excel</Button>
          </Stack>}>
          <Erreur erreur={synthese.error} />
          {s && s.entrepots_sans_choix.length > 0 && (
            <Alert severity="warning" sx={{ mb: 1 }}>Compromis à valider pour : {s.entrepots_sans_choix.join(', ')} (écran « 3. Front et choix »).</Alert>
          )}
          {s && (
            <Table size="small">
              <TableHead>
                <TableRow><TableCell>Entrepôt</TableCell><TableCell align="right">Arrêts</TableCell><TableCell align="right">Distance (km)</TableCell><TableCell align="right">Temps (min)</TableCell><TableCell align="right">Temps (h)</TableCell><TableCell>Méthode</TableCell></TableRow>
              </TableHead>
              <TableBody>
                {s.lignes.map((l) => (
                  <TableRow key={l.entrepot}>
                    <TableCell>{l.entrepot} {l.nom}</TableCell>
                    <TableCell align="right">{l.nb_arrets}</TableCell>
                    <TableCell align="right">{fmt(l.distance_km)}</TableCell>
                    <TableCell align="right">{fmt(l.temps_min)}</TableCell>
                    <TableCell align="right">{l.temps_min === null ? '—' : fmt(l.temps_min / 60, 2)}</TableCell>
                    <TableCell sx={{ color: l.methode ? methode(l.methode).couleur : 'text.secondary' }}>{l.methode ? methode(l.methode).court : l.nb_arrets === 0 ? 'aucun point' : 'non choisi'}</TableCell>
                  </TableRow>
                ))}
                <TableRow sx={{ '& td': { fontWeight: 700 } }}>
                  <TableCell>Total réseau</TableCell>
                  <TableCell align="right">{s.total_arrets}</TableCell>
                  <TableCell align="right">{fmt(s.total_distance_km)}</TableCell>
                  <TableCell align="right">{fmt(s.total_temps_min)}</TableCell>
                  <TableCell align="right">{fmt(s.total_temps_min / 60, 2)}</TableCell>
                  <TableCell />
                </TableRow>
              </TableBody>
            </Table>
          )}
          {s && s.entrepots_sans_choix.length > 0 && <Typography variant="caption" color="text.secondary">Les totaux ne comptent que les entrepôts dont la tournée est validée.</Typography>}
        </Section>

        <Section titre="Comparaison des scénarios enregistrés">
          <Erreur erreur={comparaison.error} />
          {comparaison.data?.length === 0 && <Typography color="text.secondary">Aucun scénario avec des tournées validées.</Typography>}
          {!!comparaison.data?.length && (
            <Table size="small">
              <TableHead>
                <TableRow><TableCell>Scénario</TableCell><TableCell align="right">Coût d'affectation (module 1)</TableCell><TableCell align="right">Distance (km)</TableCell><TableCell align="right">Temps (h)</TableCell><TableCell align="right">Arrêts</TableCell><TableCell>Complet</TableCell></TableRow>
              </TableHead>
              <TableBody>
                {comparaison.data.map((c) => (
                  <TableRow key={c.scenario_id} selected={c.scenario_id === scenarioId}>
                    <TableCell>{c.scenario_id}</TableCell>
                    <TableCell align="right">{fmt(c.cout_affectation, 0)}</TableCell>
                    <TableCell align="right">{fmt(c.total_distance_km)}</TableCell>
                    <TableCell align="right">{fmt(c.total_temps_min / 60, 2)}</TableCell>
                    <TableCell align="right">{c.total_arrets}</TableCell>
                    <TableCell>{c.entrepots_sans_choix.length === 0 ? 'oui' : `non (${c.entrepots_sans_choix.length} manquants)`}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          <Typography variant="caption" color="text.secondary">Pour créer un scénario à comparer : écran « 1. Données » → « Enregistrer sous… », puis modifier l'affectation ou les paramètres.</Typography>
        </Section>
      </Grid>
      <Grid size={{ xs: 12, lg: 6 }}>
        <Section titre="Tournées validées">
          {scenario.data ? <CarteReseau instance={scenario.data.instance} tours={tours} /> : <Box />}
        </Section>
      </Grid>
    </Grid>
  );
}
