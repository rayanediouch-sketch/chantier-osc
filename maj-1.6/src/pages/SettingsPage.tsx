import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Download, Upload, FileDown, Trash2, ShieldCheck } from 'lucide-react';
import { db } from '../data/db';
import { update } from '../data/repo';
import type { Project } from '../data/models';
import type { Snapshot } from '../data/snapshot';
import { buildBackup, parseBackup, restoreBackup, wipeAll, type ParsedBackup } from '../exports/backup';
import { saveFile } from '../exports/download';
import { tasksCSV, workforceCSV } from '../exports/csv';
import { hasDemo, loadDemo, removeDemo } from '../data/demo';
import { todayISO } from '../logic/dates';
import { Btn, Card, Header, Modal, Section } from '../ui/kit';
import { FileButton } from '../ui/media';
import { act, confirmAsk, toast } from '../ui/feedback';
import { exportObservations } from './Quality';

const mo = (n: number) => `${(n / 1e6).toFixed(1)} Mo`;

export function SettingsPage({ s }: { s: Snapshot }) {
  const p = s.project!;
  const [name, setName] = useState(p.name); const [address, setAddress] = useState(p.address); const [buildings, setBuildings] = useState(p.buildings.join(', '));
  const last = useLiveQuery(() => db.meta.get('lastBackup'));
  const demo = useLiveQuery(hasDemo, []);
  const [file, setFile] = useState<{ name: string; json: string }>(); const [pending, setPending] = useState<ParsedBackup>(); const [busy, setBusy] = useState(false);
  const [storage, setStorage] = useState<{ used?: number; persisted?: boolean }>({});
  useEffect(() => { (async () => setStorage({ used: (await navigator.storage?.estimate?.())?.usage, persisted: await navigator.storage?.persisted?.() }))(); }, []);
  /** Deux temps : le partage iOS exige un appui juste avant l'ouverture. */
  const prepare = () => act(async () => { setBusy(true); try { setFile({ name: `chantier-os-sauvegarde-${todayISO()}.json`, json: await buildBackup() }); } finally { setBusy(false); } });
  const download = () => act(async () => {
    const at = new Date().toISOString();
    if (await saveFile(file!.name, file!.json, 'application/json')) { await db.meta.put({ key: 'lastBackup', value: at }); setFile(undefined); toast('Sauvegarde exportée : vérifiez qu\'elle est bien rangée hors de l\'application'); }
  });
  const read = (f: File[]) => act(async () => setPending(parseBackup(await f[0].text())));
  const restore = async (mode: 'replace' | 'merge') => {
    const msg = mode === 'replace' ? 'TOUTES les données actuelles de cet appareil seront effacées et remplacées par celles du fichier.' : 'Les fiches du fichier seront ajoutées. Pour une fiche présente des deux côtés, la plus récente est gardée. Les suppressions ne sont pas répercutées.';
    if (!(await confirmAsk(mode === 'replace' ? 'Remplacer les données ?' : 'Fusionner les données ?', msg, mode === 'replace' ? 'Remplacer' : 'Fusionner', mode === 'replace'))) return;
    if (await act(() => restoreBackup(pending!, mode), 'Sauvegarde restaurée')) setPending(undefined);
  };
  const reset = async () => {
    if (!(await confirmAsk('Tout effacer ?', 'Toutes les données de cet appareil seront supprimées. Avez-vous exporté une sauvegarde ?', 'Continuer', true))) return;
    if (!(await confirmAsk('Dernière confirmation', 'Action irréversible.', 'Tout effacer', true))) return;
    await act(async () => { await wipeAll(); location.hash = '#/'; location.reload(); });
  };
  return (<>
    <Header title="Réglages et sauvegarde" back="" />
    <Section title="Chantier"><Card className="space-y-3">
      <label className="block text-sm font-semibold">Nom du chantier<input className="champ mt-1" value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label className="block text-sm font-semibold">Adresse<input className="champ mt-1" value={address} onChange={(e) => setAddress(e.target.value)} /></label>
      <label className="block text-sm font-semibold">Bâtiments (séparés par des virgules)<input className="champ mt-1" placeholder="A1, A2, B" value={buildings} onChange={(e) => setBuildings(e.target.value)} /></label>
      <Btn variant="primary" className="w-full" onClick={() => act(() => { if (!name.trim()) throw new Error('Le nom est obligatoire.'); return update<Project>('projects', p.id, { name: name.trim(), address: address.trim(), buildings: buildings.split(',').map((b) => b.trim()).filter(Boolean) }); }, 'Chantier enregistré')}>Enregistrer</Btn>
    </Card></Section>
    <Section title="Sauvegarde complète"><Card>
      <p className="text-sm">Vos données sont stockées <b>uniquement sur cet appareil</b>. Ce stockage n'est pas une sauvegarde : perte du téléphone, suppression de l'app ou effacement des données de Safari les détruisent. Exportez chaque semaine et rangez le fichier ailleurs.</p>
      <p className="mt-2 text-sm font-semibold">Dernière sauvegarde : {last ? new Date(last.value).toLocaleString('fr-FR') : 'jamais'}</p>
      {file ? <Btn variant="ok" className="mt-3 w-full" onClick={download}><Download size={18} />Enregistrer le fichier ({mo(file.json.length)})</Btn>
        : <Btn variant="primary" className="mt-3 w-full" disabled={busy} onClick={prepare}><Download size={18} />{busy ? 'Préparation…' : 'Préparer la sauvegarde JSON'}</Btn>}
      <FileButton className="mt-2 w-full" label="Restaurer une sauvegarde" icon={<Upload size={18} />} accept=".json,application/json" onFiles={read} />
      <p className="mt-2 text-xs text-slate-500">Le fichier n'est pas chiffré et contient photos et audios : rangez-le dans un emplacement autorisé par votre entreprise.</p>
    </Card></Section>
    <Section title="Autres exports"><Card className="grid gap-2">
      <Btn disabled={!s.workforce.length} onClick={() => saveFile(`effectifs-${todayISO()}.csv`, workforceCSV(s), 'text/csv')}><FileDown size={18} />Effectifs (CSV)</Btn>
      <Btn disabled={!s.tasks.length} onClick={() => saveFile(`taches-${todayISO()}.csv`, tasksCSV(s), 'text/csv')}><FileDown size={18} />Tâches (CSV)</Btn>
      <Btn disabled={!s.observations.length} onClick={() => exportObservations(s.observations, s)}><FileDown size={18} />Observations (PDF)</Btn>
      <p className="text-xs text-slate-500">Les comptes rendus s'exportent en PDF depuis chaque réunion.</p>
    </Card></Section>
    <Section title="Stockage"><Card><p className="text-sm">Espace utilisé : <b>{storage.used === undefined ? 'non communiqué' : mo(storage.used)}</b></p>
      <p className="mt-1 flex items-center gap-2 text-sm"><ShieldCheck size={17} />{storage.persisted ? 'Stockage persistant accordé par le navigateur.' : 'Stockage persistant non garanti par le navigateur.'}</p>
      {!storage.persisted && <Btn className="mt-2" onClick={async () => { const ok = await navigator.storage?.persist?.(); setStorage((x) => ({ ...x, persisted: ok })); toast(ok ? 'Stockage persistant accordé' : 'Refusé par le navigateur : installez l\'app sur l\'écran d\'accueil et sauvegardez souvent', !ok); }}>Demander la persistance</Btn>}</Card></Section>
    <Section title="Démonstration"><Card><p className="mb-2 text-sm">Données fictives marquées « [DÉMO] », supprimables sans toucher aux vôtres.</p>
      {demo ? <Btn variant="danger" className="w-full" onClick={() => act(removeDemo, 'Démonstration supprimée')}>Supprimer les données de démonstration</Btn> : <Btn className="w-full" onClick={() => act(loadDemo, 'Démonstration chargée')}>Charger un jeu de démonstration</Btn>}</Card></Section>
    <Section title="Zone sensible"><Btn variant="danger" className="w-full" onClick={reset}><Trash2 size={18} />Réinitialiser toutes les données</Btn></Section>
    <p className="mt-5 text-center text-xs text-slate-500">Chantier OS 1.6 · gratuit · aucun compte · aucune donnée envoyée par l'application</p>
    {pending && <Modal title="Restaurer une sauvegarde" onClose={() => setPending(undefined)} footer={<div className="grid gap-2"><Btn variant="accent" onClick={() => restore('replace')}>Remplacer mes données actuelles</Btn><Btn onClick={() => restore('merge')}>Fusionner (téléphone ↔ ordinateur)</Btn><Btn onClick={() => setPending(undefined)}>Annuler</Btn></div>}>
      <Card><p>Sauvegarde du <b>{new Date(pending.exportedAt).toLocaleString('fr-FR')}</b></p>
        <ul className="mt-2 text-sm">{[['observations', 'observations'], ['reservations', 'réserves'], ['tasks', 'tâches'], ['events', 'événements'], ['workforce', "relevés d'effectifs"], ['meetings', 'réunions'], ['photos', 'photos'], ['audios', 'audios'], ['materials', 'articles de matériel'], ['slips', 'bons de matériel']].map(([k, l]) => <li key={k}>{pending.counts[k] === undefined ? `${l} : absents de cette ancienne sauvegarde` : `${pending.counts[k]} ${l}`}</li>)}</ul></Card>
      <p className="mt-3 rounded-xl bg-orange-50 p-3 text-sm font-semibold text-orange-950">⚠ Attention : « Remplacer » efface les données actuelles de cet appareil.</p>
    </Modal>}
  </>);
}
