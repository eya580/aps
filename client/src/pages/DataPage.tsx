import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Alert, Box, Button, Checkbox, Chip, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, LinearProgress,
  MenuItem, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography,
} from '@mui/material';
import Grid from '@mui/material/Grid2';
import type { Instance, ParametresMatrices } from '@aps/shared';
import { api } from '../api/client';
import { useScenario, useScenarios } from '../api/hooks';
import { AucunScenario, Erreur, Section } from '../components/common';
import { CarteAffectation } from '../components/Maps';
import { couleurEntrepot, fmt } from '../constants';
import { useStore } from '../store/store';

export function DataPage() {
  const qc = useQueryClient();
  const { scenarioId, setScenario } = useStore();
  const scenarios = useScenarios();
  const scenario = useScenario();
  const [message, setMessage] = useState<string | null>(null);

  // premier chargement : on sélectionne le premier scénario disponible
  useEffect(() => {
    if (!scenarioId && scenarios.data?.length) setScenario(scenarios.data[0].scenario_id);
  }, [scenarioId, scenarios.data, setScenario]);

  const rafraichir = (id?: string) => {
    void qc.invalidateQueries({ queryKey: ['scenarios'] });
    for (const k of ['scenario', 'fronts', 'choix', 'synthese']) void qc.invalidateQueries({ queryKey: [k, id ?? scenarioId] });
  };

  const reaffecter = useMutation({
    mutationFn: ({ pdv, entrepot }: { pdv: string; entrepot: string }) => api.affecter(scenarioId!, pdv, entrepot),
    onSuccess: (r, v) => {
      setMessage(`${v.pdv} réaffecté à ${v.entrepot}. Entrepôts à recalculer : ${r.recalculer.join(', ')} (les autres gardent leurs fronts et leurs choix).`);
      rafraichir();
    },
  });

  const reinit = useMutation({
    mutationFn: () => api.supprimer(scenarioId!),
    onSuccess: () => {
      setMessage('Modifications annulées : retour au fichier fourni.');
      rafraichir();
    },
  });

  return (
    <Box>
      <Section titre="Scénario" action={<ImportDialog onImporte={(id) => { rafraichir(id); setScenario(id); setMessage(`Scénario ${id} importé.`); }} />}>
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} alignItems={{ md: 'center' }}>
          <TextField select size="small" label="Scénario" value={scenarioId ?? ''} onChange={(e) => { setScenario(e.target.value); setMessage(null); }} sx={{ minWidth: 280 }}>
            {(scenarios.data ?? []).map((s) => (
              <MenuItem key={s.scenario_id} value={s.scenario_id}>
                {s.scenario_id} — {s.nb_entrepots} entrepôts, {s.nb_pdv} points ({s.source})
              </MenuItem>
            ))}
          </TextField>
          {scenario.data && <Chip label={`Source : ${scenario.data.source}`} color={scenario.data.source === 'fourni' ? 'default' : 'warning'} />}
          {scenario.data && <DupliquerDialog id={scenario.data.instance.scenario_id} onFait={(id) => { rafraichir(id); setScenario(id); }} />}
          {scenario.data && scenario.data.source !== 'fourni' && (
            <Button color="warning" onClick={() => reinit.mutate()}>
              {scenario.data.source === 'modifie' ? 'Annuler les modifications' : 'Supprimer ce scénario'}
            </Button>
          )}
        </Stack>
        <Erreur erreur={scenarios.error ?? scenario.error ?? reinit.error} />
      </Section>

      {message && <Alert severity="success" onClose={() => setMessage(null)} sx={{ mb: 2 }}>{message}</Alert>}
      {!scenarioId && <AucunScenario />}

      {scenario.data && (
        <Grid container spacing={2}>
          <Grid size={{ xs: 12, lg: 7 }}>
            <Section titre="Affectation des points de vente (cliquer sur un point pour le réaffecter)">
              <CarteAffectation instance={scenario.data.instance} onReaffecter={(pdv, entrepot) => reaffecter.mutate({ pdv, entrepot })} />
              <Erreur erreur={reaffecter.error} />
            </Section>
          </Grid>
          <Grid size={{ xs: 12, lg: 5 }}>
            <Section titre="Entrepôts">
              <Table size="small">
                <TableHead>
                  <TableRow><TableCell>Entrepôt</TableCell><TableCell align="right">Points</TableCell><TableCell align="right">Charge / capacité</TableCell><TableCell sx={{ width: 110 }}>Utilisation</TableCell></TableRow>
                </TableHead>
                <TableBody>
                  {scenario.data.resume.map((r, i) => (
                    <TableRow key={r.entrepot}>
                      <TableCell><Box component="span" sx={{ display: 'inline-block', width: 10, height: 10, borderRadius: '2px', bgcolor: couleurEntrepot(i), mr: 1 }} />{r.entrepot} {r.nom}</TableCell>
                      <TableCell align="right">{r.nb_pdv}</TableCell>
                      <TableCell align="right">{r.charge} / {r.capacite}</TableCell>
                      <TableCell>
                        <LinearProgress variant="determinate" value={Math.min(100, r.taux_utilisation * 100)} color={r.taux_utilisation > 0.95 ? 'warning' : 'primary'} />
                        <Typography variant="caption">{fmt(r.taux_utilisation * 100, 0)} %</Typography>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Section>
            <Statistiques instance={scenario.data.instance} />
            <ParametresMatricesForm instance={scenario.data.instance} onFait={(r) => { setMessage(`Paramètres enregistrés. Tous les entrepôts sont à recalculer (${r.length}).`); rafraichir(); }} />
          </Grid>
        </Grid>
      )}
    </Box>
  );
}

function Statistiques({ instance }: { instance: Instance }) {
  const d = instance.points_de_vente.map((p) => p.demande);
  const tot = d.reduce((s, x) => s + x, 0);
  const cap = instance.entrepots.reduce((s, e) => s + e.capacite, 0);
  return (
    <Section titre="Statistiques descriptives">
      <Table size="small">
        <TableBody>
          <TableRow><TableCell>Demande totale</TableCell><TableCell align="right">{tot}</TableCell></TableRow>
          <TableRow><TableCell>Demande min / moyenne / max</TableCell><TableCell align="right">{Math.min(...d)} / {fmt(tot / d.length)} / {Math.max(...d)}</TableCell></TableRow>
          <TableRow><TableCell>Capacité totale / demande totale</TableCell><TableCell align="right">{fmt(cap / tot, 2)}</TableCell></TableRow>
          <TableRow><TableCell>Graines (affectation / matrices)</TableCell><TableCell align="right">{instance.graine} / {instance.graine_matrices}</TableCell></TableRow>
          {instance.methode_affectation && <TableRow><TableCell>Affectation</TableCell><TableCell align="right">{instance.methode_affectation}</TableCell></TableRow>}
        </TableBody>
      </Table>
    </Section>
  );
}

function ParametresMatricesForm({ instance, onFait }: { instance: Instance; onFait: (recalculer: string[]) => void }) {
  const [p, setP] = useState<ParametresMatrices & { graine_matrices: number }>({ ...instance.parametres_matrices, graine_matrices: instance.graine_matrices });
  useEffect(() => setP({ ...instance.parametres_matrices, graine_matrices: instance.graine_matrices }), [instance]);
  const m = useMutation({ mutationFn: () => api.parametres(instance.scenario_id, p), onSuccess: (r) => onFait(r.recalculer) });
  const champ = (cle: keyof typeof p, label: string, step = 0.1) => (
    <TextField size="small" type="number" label={label} value={p[cle] as number} inputProps={{ step }}
      onChange={(e) => setP({ ...p, [cle]: Number(e.target.value) })} />
  );
  return (
    <Section titre="Paramètres des matrices d_ij et t_ij">
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
        d_ij = haversine × facteur de détour ; t_ij = d_ij / vitesse × U(congestion min, max), tirage fixé par la graine.
      </Typography>
      <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.5 }}>
        {champ('facteur_detour', 'Facteur de détour')}
        {champ('vitesse_kmh', 'Vitesse (km/h)', 5)}
        {champ('congestion_min', 'Congestion min')}
        {champ('congestion_max', 'Congestion max')}
        {champ('temps_service_min', 'Service par arrêt (min)', 1)}
        {champ('graine_matrices', 'Graine des matrices', 1)}
      </Box>
      <FormControlLabel sx={{ mt: 1 }} control={<Checkbox checked={p.matrice_asymetrique} onChange={(e) => setP({ ...p, matrice_asymetrique: e.target.checked })} />} label="Temps asymétriques (t_ij ≠ t_ji)" />
      <Box sx={{ mt: 1 }}>
        <Button variant="outlined" onClick={() => m.mutate()} disabled={m.isPending}>Enregistrer (invalide les fronts calculés)</Button>
      </Box>
      <Erreur erreur={m.error} />
    </Section>
  );
}

function ImportDialog({ onImporte }: { onImporte: (id: string) => void }) {
  const [ouvert, setOuvert] = useState(false);
  const [json, setJson] = useState<File | null>(null);
  const [points, setPoints] = useState<File | null>(null);
  const [entrepots, setEntrepots] = useState<File | null>(null);
  const [remplacer, setRemplacer] = useState(false);
  const m = useMutation({
    mutationFn: () => {
      const f = new FormData();
      if (json) f.append('fichier', json);
      else {
        if (points) f.append('points', points);
        if (entrepots) f.append('entrepots', entrepots);
      }
      return api.importer(f, remplacer);
    },
    onSuccess: (d) => {
      setOuvert(false);
      onImporte(d.instance.scenario_id);
    },
  });
  const fichier = (label: string, accept: string, set: (f: File | null) => void, f: File | null) => (
    <Button variant="outlined" component="label" sx={{ justifyContent: 'flex-start', textTransform: 'none' }}>
      {f ? `${label} : ${f.name}` : label}
      <input hidden type="file" accept={accept} onChange={(e) => set(e.target.files?.[0] ?? null)} />
    </Button>
  );
  return (
    <>
      <Button variant="contained" onClick={() => setOuvert(true)}>Importer un fichier</Button>
      <Dialog open={ouvert} onClose={() => setOuvert(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Importer une affectation</DialogTitle>
        <DialogContent>
          <Typography variant="body2" sx={{ mb: 2 }}>
            Fichier d'échange JSON (section 5 du cahier des charges), ou deux CSV : points de vente (id, lat, lon, demande, entrepot) et entrepôts (id, nom, lat, lon, capacite).
          </Typography>
          <Stack spacing={1.5}>
            {fichier('Fichier JSON', '.json', setJson, json)}
            <Typography variant="caption" color="text.secondary">ou</Typography>
            {fichier('CSV des points de vente', '.csv', setPoints, points)}
            {fichier('CSV des entrepôts', '.csv', setEntrepots, entrepots)}
            <FormControlLabel control={<Checkbox checked={remplacer} onChange={(e) => setRemplacer(e.target.checked)} />} label="Remplacer si le scénario existe déjà" />
          </Stack>
          <Erreur erreur={m.error} />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOuvert(false)}>Annuler</Button>
          <Button variant="contained" disabled={m.isPending || (!json && !(points && entrepots))} onClick={() => m.mutate()}>Importer</Button>
        </DialogActions>
      </Dialog>
    </>
  );
}

function DupliquerDialog({ id, onFait }: { id: string; onFait: (id: string) => void }) {
  const [ouvert, setOuvert] = useState(false);
  const [nom, setNom] = useState(`${id}-variante`);
  const m = useMutation({ mutationFn: () => api.dupliquer(id, nom), onSuccess: () => { setOuvert(false); onFait(nom); } });
  return (
    <>
      <Button onClick={() => { setNom(`${id}-variante`); setOuvert(true); }}>Enregistrer sous…</Button>
      <Dialog open={ouvert} onClose={() => setOuvert(false)}>
        <DialogTitle>Enregistrer une copie du scénario</DialogTitle>
        <DialogContent>
          <Typography variant="body2" sx={{ mb: 2 }}>Utile pour comparer plusieurs scénarios sur l'écran « Synthèse ».</Typography>
          <TextField fullWidth size="small" label="Nouvel identifiant" value={nom} onChange={(e) => setNom(e.target.value)} />
          <Erreur erreur={m.error} />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOuvert(false)}>Annuler</Button>
          <Button variant="contained" onClick={() => m.mutate()} disabled={m.isPending}>Enregistrer</Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
