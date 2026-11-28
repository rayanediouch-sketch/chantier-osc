import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Plus, FileDown, ShieldCheck, ClipboardList, Pencil } from 'lucide-react';
import { db } from '../data/db';
import type { Snapshot } from '../data/snapshot';
import { QUALITY_STATUSES, type NonConformity, type Observation, type QualityStatus } from '../data/models';
import { create, createObservation, createReservation, remove, setQualityStatus, update, verifyConformity } from '../data/repo';
import { PRIORITY_RANK, isQualityOpen } from '../logic/rules';
import { fmt, todayISO } from '../logic/dates';
import { norm } from '../ai/entities';
import { observationsPDF } from '../exports/pdf';
import { Badge, Btn, Card, Chips, Empty, Header, List, Modal, PrioBadge, Row, Section, Status } from '../ui/kit';
import { FormModal, type Field } from '../ui/forms';
import { observationFields } from '../ui/entities';
import { ObsRow } from '../ui/lists';
import { LinkedFiles, PhotoPanel } from '../ui/media';
import { act } from '../ui/feedback';
import { companyName, meta, place } from '../ui/shared';
import { go } from '../ui/hooks';

const KIND: Field = { key: 'kind', label: 'Catégorie', type: 'select', required: true, options: [['qualite', 'Qualité'], ['technique', 'Technique'], ['note', 'Note de chantier']] };
const NC: Field[] = [{ key: 'measured', label: 'Valeur constatée', placeholder: '90 cm' }, { key: 'expected', label: 'Valeur attendue', placeholder: '100 cm' }];

export async function exportObservations(list: Observation[], s: Snapshot) {
  const photos = (await db.photos.toArray()).filter((p) => list.some((o) => o.id === p.observationId));
  await act(() => observationsPDF(list, s, photos), 'PDF généré');
}

export function QualityList({ s }: { s: Snapshot }) {
  const [view, setView] = useState<'ouvert' | 'cloture' | 'note' | 'tout'>('ouvert');
  const [q, setQ] = useState(''); const [co, setCo] = useState(''); const [bat, setBat] = useState(''); const [status, setStatus] = useState('');
  const [group, setGroup] = useState<'date' | 'entreprise' | 'batiment' | 'priorite'>('date');
  const [adding, setAdding] = useState(false);
  const list = s.observations.filter((o) => o.kind !== 'reserve'
    && (view === 'tout' || (view === 'note' ? o.kind === 'note' : view === 'ouvert' ? isQualityOpen(o) : o.status === 'Clôturée'))
    && (!co || o.companyId === co) && (!bat || o.building === bat) && (!status || o.status === status)
    && (!q || norm([o.title, o.description, place(o), companyName(s, o.companyId)].join(' ')).includes(norm(q))));
  const keyOf = (o: Observation) => group === 'entreprise' ? companyName(s, o.companyId) ?? 'Entreprise non renseignée' : group === 'batiment' ? (o.building ? `Bâtiment ${o.building}` : 'Bâtiment non renseigné') : group === 'priorite' ? `Priorité ${o.priority}` : '';
  const sorted = group === 'priorite' ? [...list].sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]) : list;
  const groups = new Map<string, Observation[]>(); for (const o of sorted) groups.set(keyOf(o), [...(groups.get(keyOf(o)) ?? []), o]);
  const entries = group === 'priorite' ? [...groups] : [...groups].sort((a, b) => a[0].localeCompare(b[0]));
  return (<>
    <Header title="Qualité" actions={<><Btn aria-label="Exporter en PDF" disabled={!list.length} onClick={() => exportObservations(list, s)}><FileDown size={18} />PDF</Btn><Btn variant="primary" onClick={() => setAdding(true)}><Plus size={18} />Ajouter</Btn></>} />
    <Chips value={view} onChange={setView} options={[['ouvert', 'Ouvertes'], ['cloture', 'Clôturées'], ['note', 'Notes'], ['tout', 'Tout']]} />
    <input className="champ mt-2" type="search" placeholder="Rechercher…" aria-label="Rechercher dans la qualité" value={q} onChange={(e) => setQ(e.target.value)} />
    <div className="mt-2 grid grid-cols-2 gap-2 md:grid-cols-4">
      <select className="champ" aria-label="Filtrer par entreprise" value={co} onChange={(e) => setCo(e.target.value)}><option value="">Toutes entreprises</option>{s.companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
      <select className="champ" aria-label="Filtrer par bâtiment" value={bat} onChange={(e) => setBat(e.target.value)}><option value="">Tous bâtiments</option>{s.buildings.map((b) => <option key={b}>{b}</option>)}</select>
      <select className="champ" aria-label="Filtrer par statut" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Tous statuts</option>{QUALITY_STATUSES.map((x) => <option key={x}>{x}</option>)}</select>
      <select className="champ" aria-label="Classer" value={group} onChange={(e) => setGroup(e.target.value as typeof group)}><option value="date">Classer : récents</option><option value="entreprise">Par entreprise</option><option value="batiment">Par bâtiment</option><option value="priorite">Par priorité</option></select>
    </div>
    {!list.length && <div className="mt-4"><Empty>Aucune observation pour ces critères.</Empty></div>}
    {entries.map(([k, items]) => <div key={k} className="mt-3">{k && <h2 className="mb-1 text-sm font-bold text-nuit">{k} ({items.length})</h2>}<List>{items.map((o) => <ObsRow key={o.id} o={o} s={s} />)}</List></div>)}
    {adding && <FormModal title="Nouvelle observation" s={s} fields={[KIND, ...observationFields, ...NC]} initial={{ kind: 'qualite', priority: 'normale', date: todayISO() }} onClose={() => setAdding(false)}
      onSave={async ({ measured, expected, ...v }) => { const o = await createObservation(v, v.kind === 'qualite' ? { measured, expected } : undefined); go(`qualite/${o.id}`); }} />}
  </>);
}

export function History({ ids }: { ids: string[] }) {
  const logs = useLiveQuery(async () => (await db.logs.where('entityId').anyOf(ids).toArray()).sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [ids.join()]) ?? [];
  return <Section title="Historique des modifications"><Card>
    <ul className="space-y-2 text-sm">{logs.map((l) => <li key={l.id}><span className="text-slate-500">{new Date(l.createdAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}</span> — {l.entity} : {l.action}{l.action === 'modification' ? ` (${l.summary.split(' — ').pop()})` : ''}</li>)}</ul>
  </Card></Section>;
}

function Verify({ obsId, onClose }: { obsId: string; onClose: () => void }) {
  const saved = useLiveQuery(() => db.meta.get('userName'));
  const [name, setName] = useState<string>(); const [checked, setChecked] = useState(false);
  const by = name ?? saved?.value ?? '';
  return (<Modal title="Vérifier la conformité" onClose={onClose} footer={<Btn variant="ok" className="w-full" disabled={!checked || !by.trim()}
    onClick={async () => { if (await act(async () => { await verifyConformity(obsId, by.trim()); await db.meta.put({ key: 'userName', value: by.trim() }); }, 'Conformité vérifiée, point clôturé')) onClose(); }}>Valider et clôturer</Btn>}>
    <p className="mb-3 text-sm text-slate-600">Une reprise déclarée n'est pas une conformité vérifiée. La clôture est datée d'aujourd'hui et signée de votre nom.</p>
    <label className="flex min-h-12 items-start gap-3 rounded-xl bg-white p-3"><input type="checkbox" className="mt-0.5 size-6" checked={checked} onChange={(e) => setChecked(e.target.checked)} /><span>J'ai contrôlé la reprise et elle est conforme.</span></label>
    <label className="mt-3 block text-sm font-semibold">Vérifié par<input className="champ mt-1" value={by} onChange={(e) => setName(e.target.value)} /></label>
  </Modal>);
}

export function QualityDetail({ s, id }: { s: Snapshot; id: string }) {
  const [edit, setEdit] = useState(false); const [verify, setVerify] = useState(false);
  const o = s.observations.find((x) => x.id === id);
  if (!o) return <><Header title="Observation" back="qualite" /><Empty>Cette observation n'existe plus.</Empty></>;
  const nc = s.nonConformities.find((n) => n.observationId === id);
  const res = s.reservations.find((r) => r.observationId === id);
  const tracked = o.kind === 'qualite' || o.kind === 'technique';
  const linked = [...s.events.filter((e) => e.observationId === id).map((e) => <Row key={e.id} href={`#/calendrier/${e.date}`} title={e.title} meta={meta(fmt(e.date), companyName(s, e.companyId))} badges={<Status value={e.status} />} />),
    ...s.tasks.filter((t) => t.observationId === id).map((t) => <Row key={t.id} href={`#/taches/${t.id}`} title={t.title} meta="Tâche" badges={<Status value={t.status} />} />)];
  const info: [string, string | undefined][] = [['Entreprise', companyName(s, o.companyId)], ['Localisation', place(o)], ['Date du constat', meta(fmt(o.date), o.time)], ['Échéance', fmt(o.dueDate)],
    ['Responsable', o.responsible], ['Constaté', nc?.measured], ['Attendu', nc?.expected], ['Quantité', !nc && o.quantity !== undefined ? `${o.quantity} ${o.unit ?? ''}` : undefined], ['Action corrective', o.correctiveAction]];
  return (<>
    <Header title={o.title} back="qualite" actions={<Btn onClick={() => setEdit(true)}><Pencil size={17} />Modifier</Btn>} />
    <Card>
      <div className="flex flex-wrap gap-1.5"><Status value={o.status} /><Badge>{o.kind === 'note' ? 'Note' : o.kind === 'technique' ? 'Technique' : o.kind === 'reserve' ? 'Réserve' : nc ? 'Non-conformité' : 'Qualité'}</Badge><PrioBadge value={o.priority} /></div>
      {o.description && <p className="mt-3 whitespace-pre-line">{o.description}</p>}
      <dl className="mt-3 grid grid-cols-1 gap-x-4 gap-y-2 text-sm sm:grid-cols-2">{info.filter(([, v]) => v).map(([k, v]) => <div key={k}><dt className="text-slate-500">{k}</dt><dd className="font-medium">{v}</dd></div>)}</dl>
    </Card>
    {tracked && <Section title="Suivi">
      <Card>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">{QUALITY_STATUSES.filter((x) => x !== 'Clôturée').map((x) =>
          <Btn key={x} variant={o.status === x ? 'primary' : 'ghost'} onClick={() => o.status !== x && act(() => setQualityStatus(id, x as QualityStatus), `Statut : ${x}`)}>{x}</Btn>)}</div>
        {nc?.verifiedAt && o.status === 'Clôturée'
          ? <p className="mt-3 flex items-center gap-2 rounded-xl bg-green-50 p-3 font-semibold text-ok"><ShieldCheck size={20} />Conformité vérifiée le {fmt(nc.verifiedAt)} par {nc.verifiedBy}</p>
          : <><Btn variant="ok" className="mt-3 w-full" disabled={!['Reprise effectuée', 'À vérifier'].includes(o.status ?? '')} onClick={() => setVerify(true)}><ShieldCheck size={18} />Vérifier la conformité et clôturer</Btn>
            {!['Reprise effectuée', 'À vérifier'].includes(o.status ?? '') && <p className="mt-1 text-xs text-slate-500">Disponible après « Reprise effectuée ».</p>}</>}
      </Card>
    </Section>}
    <div className="mt-3">{res ? <Btn className="w-full" onClick={() => go(`reserves/${res.id}`)}><ClipboardList size={18} />Voir la réserve {res.ref}</Btn>
      : <Btn variant="accent" className="w-full" onClick={() => act(async () => { const r = await createReservation(id); go(`reserves/${r.id}`); }, 'Réserve créée')}><ClipboardList size={18} />Transformer en réserve</Btn>}</div>
    <Section title="Photos"><PhotoPanel s={s} link={{ companyId: o.companyId, building: o.building, reservationId: res?.id }} filter={{ observationId: id }} /><LinkedFiles refId={id} /></Section>
    {linked.length > 0 && <Section title="Éléments liés"><List>{linked}</List></Section>}
    <div className="mt-3"><Btn className="w-full" onClick={() => exportObservations([o], s)}><FileDown size={18} />Exporter la fiche en PDF</Btn></div>
    <History ids={[id, ...(nc ? [nc.id] : [])]} />
    {edit && <FormModal title="Modifier l'observation" s={s} onClose={() => setEdit(false)}
      fields={[...(o.kind === 'reserve' ? [] : [KIND]), ...observationFields, ...NC]} initial={{ ...o, measured: nc?.measured, expected: nc?.expected }}
      onSave={async ({ measured, expected, ...v }) => {
        const status = v.kind === 'note' ? undefined : v.kind && !o.status ? 'À traiter' : o.status;
        await update<Observation>('observations', id, { ...v, status });
        if (nc) await update<NonConformity>('nonConformities', nc.id, { measured, expected });
        else if (measured || expected) await create<NonConformity>('nonConformities', { observationId: id, measured, expected });
      }}
      deleteMessage={res ? `L'observation et la réserve ${res.ref} seront supprimées définitivement.` : "L'observation sera supprimée définitivement."}
      onDelete={async () => { await remove('observations', id); go('qualite'); }} />}
    {verify && <Verify obsId={id} onClose={() => setVerify(false)} />}
  </>);
}
