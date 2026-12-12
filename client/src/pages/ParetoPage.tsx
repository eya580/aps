import { useEffect, useMemo } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Alert, Box, Button, Stack, Tab, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Tabs, Typography,
} from '@mui/material';
import Grid from '@mui/material/Grid2';
import type { Front, Methode, Solution } from '@aps/shared';
import { api } from '../api/client';
import { useChoix, useFronts, useScenario } from '../api/hooks';
import { AucunScenario, Erreur, Section } from '../components/common';
import { CarteTournee } from '../components/Maps';
import { ParetoChart } from '../components/ParetoChart';
import { fmt, METHODES, methode, STATUTS } from '../constants';
import { useStore } from '../store/store';

const memeSolution = (a: Solution | null, b: Solution | null) => !!a && !!b && a.tour.join() === b.tour.join();

export function ParetoPage() {
  const qc = useQueryClient();
  const { scenarioId, entrepot, setEntrepot, selection, setSelection } = useStore();
  const scenario = useScenario();
  const fronts = useFronts();
  const choix = useChoix();

  const entrepots = scenario.data?.instance.entrepots ?? [];
  useEffect(() => {
    if (!entrepot && entrepots.length) {
      const avecFront = entrepots.find((e) => fronts.data?.fronts[e.id]);
      setEntrepot((avecFront ?? entrepots[0]).id);
    }
  }, [entrepot, entrepots, fronts.data, setEntrepot]);

  const frontsEntrepot: Front[] = useMemo(() => {
    const f = entrepot ? fronts.data?.fronts[entrepot] ?? {} : {};
    return METHODES.map((m) => f[m.id]).filter((x): x is Front => !!x);
  }, [fronts.data, entrepot]);
  const indicateurs = (fronts.data?.indicateurs ?? []).filter((i) => i.entrepot === entrepot);
  const choisie = entrepot ? choix.data?.[entrepot]?.solution ?? null : null;
  const solutions = useMemo(() => frontsEntrepot.flatMap((f) => f.solutions).sort((a, b) => a.f1_km - b.f1_km || a.f2_min - b.f2_min), [frontsEntrepot]);

  const valider = useMutation({
    mutationFn: () => api.valider(scenarioId!, entrepot!, selection!),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['choix', scenarioId] });
      void qc.invalidateQueries({ queryKey: ['synthese', scenarioId] });
    },
  });

  if (!scenarioId) return <AucunScenario />;
  const aAfficher = selection ?? choisie;
  const points = scenario.data?.instance.points_de_vente.filter((p) => p.entrepot === entrepot) ?? [];
  const parId = new Map(points.map((p) => [p.id, p]));

  return (
    <Box>
      <Tabs value={entrepot ?? false} onChange={(_, v: string) => setEntrepot(v)} variant="scrollable" sx={{ mb: 2, borderBottom: 1, borderColor: 'divider' }}>
        {entrepots.map((e) => (
          <Tab key={e.id} value={e.id} label={
            <span>{e.id} {e.nom} {choix.data?.[e.id] ? '✓' : fronts.data?.fronts[e.id] ? '•' : ''}</span>
          } />
        ))}
      </Tabs>
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: -1.5, mb: 1.5 }}>✓ compromis validé · • front calculé, choix à faire</Typography>
      <Erreur erreur={fronts.error ?? choix.error} />

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, lg: 7 }}>
          <Section titre="Front de Pareto distance / temps" action={
            <Button variant="contained" color="success" disabled={!selection || memeSolution(selection, choisie) || valider.isPending} onClick={() => valider.mutate()}>
              Valider ce compromis
            </Button>}>
            <ParetoChart fronts={frontsEntrepot} selection={selection} choisie={choisie} onSelect={setSelection} />
            {frontsEntrepot.filter((f) => f.message).map((f) => (
              <Alert key={f.methode} severity={f.statut === 'ignore' ? 'info' : 'warning'} sx={{ mt: 1 }}>{methode(f.methode).court} : {f.message}</Alert>
            ))}
            {valider.isSuccess && memeSolution(selection, choisie) && <Alert severity="success" sx={{ mt: 1 }}>Compromis validé pour {entrepot}.</Alert>}
            <Erreur erreur={valider.error} />
          </Section>

          <Section titre="Indicateurs de qualité des fronts">
            {indicateurs.length === 0 ? <Typography color="text.secondary">Pas encore d'indicateurs.</Typography> : (
              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Méthode</TableCell><TableCell>Statut</TableCell><TableCell align="right">|PF|</TableCell>
                      <TableCell align="right" title="Hypervolume normalisé, plus grand = meilleur">HV ↑</TableCell>
                      <TableCell align="right" title="Distance au front de référence, plus petit = meilleur">IGD ↓</TableCell>
                      <TableCell align="right">Temps (s)</TableCell>
                      {METHODES.filter((m) => indicateurs.some((i) => i.methode === m.id)).map((m) => (
                        <TableCell key={m.id} align="right" title={`Part des solutions de ${m.court} dominées par la méthode de la ligne`}>C(·, {m.sigle})</TableCell>
                      ))}
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {indicateurs.map((i) => {
                      const f = frontsEntrepot.find((x) => x.methode === i.methode);
                      return (
                        <TableRow key={i.methode}>
                          <TableCell sx={{ color: methode(i.methode).couleur, fontWeight: 600 }}>{methode(i.methode).court}</TableCell>
                          <TableCell>{f ? STATUTS[f.statut] : ''}</TableCell>
                          <TableCell align="right">{i.nb_solutions}</TableCell>
                          <TableCell align="right">{fmt(i.hv, 3)}</TableCell>
                          <TableCell align="right">{fmt(i.igd, 4)}</TableCell>
                          <TableCell align="right">{fmt(i.temps_s, 2)}</TableCell>
                          {METHODES.filter((m) => indicateurs.some((x) => x.methode === m.id)).map((m) => (
                            <TableCell key={m.id} align="right">{m.id === i.methode ? '—' : fmt((i.couverture[m.id as Methode] ?? NaN) * 100, 0) + ' %'}</TableCell>
                          ))}
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
            <Typography variant="caption" color="text.secondary">
              Référence = union non dominée des fronts de l'entrepôt (front exact quand M3 est optimale). Objectifs normalisés entre point idéal et nadir.
            </Typography>
          </Section>
        </Grid>

        <Grid size={{ xs: 12, lg: 5 }}>
          <Section titre={aAfficher ? `Tournée : ${fmt(aAfficher.f1_km)} km · ${fmt(aAfficher.f2_min)} min (${methode(aAfficher.methode).court})` : 'Tournée'}>
            {scenario.data && entrepot && <CarteTournee instance={scenario.data.instance} entrepot={entrepot} tour={aAfficher?.tour ?? null} couleur={aAfficher ? methode(aAfficher.methode).couleur : undefined} />}
            {!aAfficher && <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>Cliquer sur un point du front (ou sur une ligne ci-dessous) pour afficher la tournée.</Typography>}
          </Section>

          <Section titre={`Solutions (${solutions.length})`}>
            <TableContainer sx={{ maxHeight: 260 }}>
              <Table size="small" stickyHeader>
                <TableHead><TableRow><TableCell>Méthode</TableCell><TableCell align="right">Distance (km)</TableCell><TableCell align="right">Temps (min)</TableCell></TableRow></TableHead>
                <TableBody>
                  {solutions.map((s, k) => (
                    <TableRow key={k} hover selected={memeSolution(s, selection)} onClick={() => setSelection(s)} sx={{ cursor: 'pointer' }}>
                      <TableCell sx={{ color: methode(s.methode).couleur }}>{methode(s.methode).court}{memeSolution(s, choisie) ? ' ★' : ''}</TableCell>
                      <TableCell align="right">{fmt(s.f1_km)}</TableCell>
                      <TableCell align="right">{fmt(s.f2_min)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </Section>

          {aAfficher && (
            <Section titre="Séquence de visites">
              <Stack direction="row" flexWrap="wrap" gap={0.5}>
                <Typography variant="body2"><b>{entrepot}</b> →</Typography>
                {aAfficher.tour.map((id, k) => (
                  <Typography key={id} variant="body2">{k + 1}. {id}{parId.get(id)?.ville ? ` (${parId.get(id)?.ville})` : ''} →</Typography>
                ))}
                <Typography variant="body2"><b>{entrepot}</b></Typography>
              </Stack>
            </Section>
          )}
        </Grid>
      </Grid>
    </Box>
  );
}
