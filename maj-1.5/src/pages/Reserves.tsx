import { useState } from 'react';
import { Plus, Pencil, FileDown, ListChecks, X } from 'lucide-react';
import { db } from '../data/db';
import { reservationsPDF } from '../exports/pdf';
import type { Snapshot } from '../data/snapshot';
import { RESERVE_STATUSES, type Observation, type Reservation, type ReserveStatus } from '../data/models';
import { createObservation, createReservation, remove, setReserveStatus, update } from '../data/repo';
import { isReserveOpen } from '../logic/rules';
import { fmt, todayISO } from '../logic/dates';
import { norm } from '../ai/entities';
import { Btn, Card, Chips, Empty, Header, List, Modal, PrioBadge, Row, Section, Status } from '../ui/kit';
import { FormModal, type Field } from '../ui/forms';
import { placeFields } from '../ui/entities';
import { ReserveRow } from '../ui/lists';
import { LinkedFiles, PhotoPanel } from '../ui/media';
import { act, confirmAsk } from '../ui/feedback';
import { companyName, meta, place } from '../ui/shared';
import { go } from '../ui/hooks';
import { History } from './Quality';

const exportReserves = (list: Reservation[], s: Snapshot) => act(async () => reservationsPDF(list, s, await db.photos.toArray()));

const fields: Field[] = [
  { key: 'title', label: 'Intitulé', required: true, wide: true }, { key: 'description', label: 'Description', type: 'textarea' },
  { key: 'companyId', label: 'Entreprise', type: 'company' }, { key: 'priority', label: 'Priorité', type: 'priority' },
  ...placeFields, { key: 'dueDate', label: 'Échéance', type: 'date' },
];
const dateFields: Field[] = [{ key: 'plannedDate', label: 'Reprise programmée le', type: 'date' }, { key: 'fixedDate', label: 'Date de reprise', type: 'date' }, { key: 'liftedDate', label: 'Date de levée', type: 'date' }];

export function ReserveList({ s }: { s: Snapshot }) {
  const [view, setView] = useState<'open' | 'all' | ReserveStatus>('open');
  const [co, setCo] = useState(''); const [bat, setBat] = useState(''); const [q, setQ] = useState(''); const [adding, setAdding] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(); const [busy, setBusy] = useState(false);
  const obs = (r: Reservation) => s.observations.find((o) => o.id === r.observationId);
  const list = s.reservations.filter((r) => { const o = obs(r); return (view === 'all' || (view === 'open' ? isReserveOpen(r) : r.status === view))
    && (!co || o?.companyId === co) && (!bat || o?.building === bat) && (!q || norm([r.ref, o?.title, o?.description, o && place(o), companyName(s, o?.companyId)].join(' ')).includes(norm(q))); });
  const selection = s.reservations.filter((r) => picked?.has(r.id));
  const hidden = selection.filter((r) => !list.includes(r)).length;
  const selectedCompanies = new Set(selection.map((r) => obs(r)?.companyId ?? '')).size;
  const allShown = list.length > 0 && list.every((r) => picked?.has(r.id));
  const toggle = (id: string) => setPicked((old) => { const next = new Set(old); if (!next.delete(id)) next.add(id); return next; });
  return (<>
    <Header title="Réserves" actions={picked ? <Btn onClick={() => setPicked(undefined)}><X size={18} />Terminer</Btn> : <>
      <Btn disabled={!s.reservations.length} onClick={() => setPicked(new Set())}><ListChecks size={18} />Sélectionner</Btn>
      <Btn variant="primary" onClick={() => setAdding(true)}><Plus size={18} />Ajouter</Btn></>} />
    <Chips value={view} onChange={setView} options={[['open', 'Non levées'], ['all', 'Toutes'], ...RESERVE_STATUSES.map((x) => [x, x] as const)]} />
    <input className="champ mt-2" type="search" placeholder="Rechercher une réserve…" aria-label="Rechercher dans les réserves" value={q} onChange={(e) => setQ(e.target.value)} />
    <div className="mt-2 grid grid-cols-2 gap-2">
      <select className="champ" aria-label="Filtrer par entreprise" value={co} onChange={(e) => setCo(e.target.value)}><option value="">Toutes entreprises</option>{s.companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
      <select className="champ" aria-label="Filtrer par bâtiment" value={bat} onChange={(e) => setBat(e.target.value)}><option value="">Tous bâtiments</option>{s.buildings.map((b) => <option key={b}>{b}</option>)}</select>
    </div>
    {picked && <Btn className="mt-2 w-full" disabled={!list.length} onClick={() => setPicked((old) => { const next = new Set(old); list.forEach((r) => (allShown ? next.delete(r.id) : next.add(r.id))); return next; })}>
      {allShown ? 'Décocher les réserves affichées' : `Cocher les réserves affichées (${list.length})`}</Btn>}
    <div className="mt-3">{!list.length ? <Empty>Aucune réserve pour ces critères.</Empty> : picked
      ? <List>{list.map((r) => { const o = obs(r); return (<label key={r.id} className={`flex min-h-16 cursor-pointer items-center gap-3 px-4 py-3 ${picked.has(r.id) ? 'bg-blue-50' : ''}`}>
        <input type="checkbox" className="h-6 w-6 shrink-0" checked={picked.has(r.id)} onChange={() => toggle(r.id)} />
        <span className="min-w-0 flex-1"><span className="block font-semibold text-nuit">{r.ref} — {o?.title}</span>
          <span className="block text-sm text-slate-500">{meta(companyName(s, o?.companyId), o && place(o))}</span></span><Status value={r.status} /></label>); })}</List>
      : <List>{list.map((r) => <ReserveRow key={r.id} r={r} s={s} />)}</List>}</div>
    {picked && <div className="sticky bottom-24 z-10 mt-3 rounded-2xl border border-trait bg-white p-3 shadow-lg lg:bottom-4">
      <p className="mb-2 text-sm font-semibold" role="status">{selection.length} réserve{selection.length > 1 ? 's' : ''} sélectionnée{selection.length > 1 ? 's' : ''}{hidden > 0 && ` (dont ${hidden} masquée${hidden > 1 ? 's' : ''} par les filtres)`}</p>
      {selectedCompanies > 1 && <p className="mb-2 rounded-lg bg-orange-50 p-2 text-sm text-orange-950">La sélection concerne plusieurs entreprises. Avant d'envoyer le PDF à l'une d'elles, filtrez par entreprise.</p>}
      <Btn variant="primary" className="w-full" disabled={!selection.length || busy} onClick={async () => { setBusy(true); await exportReserves(selection, s); setBusy(false); }}><FileDown size={18} />Générer le PDF</Btn>
    </div>}
    {adding && <FormModal title="Nouvelle réserve" s={s} fields={fields} initial={{ priority: 'normale' }} onClose={() => setAdding(false)}
      onSave={async (v) => { const o = await createObservation({ ...v, kind: 'reserve' }); const r = await createReservation(o.id); go(`reserves/${r.id}`); }} />}
  </>);
}

export function ReserveDetail({ s, id }: { s: Snapshot; id: string }) {
  const [edit, setEdit] = useState(false); const [pending, setPending] = useState<ReserveStatus>(); const [date, setDate] = useState(todayISO());
  const r = s.reservations.find((x) => x.id === id); const o = r && s.observations.find((x) => x.id === r.observationId);
  if (!r || !o) return <><Header title="Réserve" back="reserves" /><Empty>Cette réserve n'existe plus.</Empty></>;
  const choose = async (st: ReserveStatus) => {
    if (st === r.status) return;
    if (st === 'Programmée' || st === 'Reprise effectuée' || st === 'Levée') {
      if (st === 'Levée' && !['Reprise effectuée', 'À vérifier'].includes(r.status)) return act(() => setReserveStatus(id, st));
      setDate(st === 'Programmée' ? r.plannedDate ?? todayISO() : todayISO()); setPending(st); return;
    }
    if (r.status === 'Levée' && !(await confirmAsk('Rouvrir la réserve ?', 'La date de levée sera effacée.', 'Rouvrir'))) return;
    await act(() => setReserveStatus(id, st), `Statut : ${st}`);
  };
  const events = s.events.filter((e) => e.reservationId === id || e.observationId === o.id);
  const tracked = o.kind !== 'reserve';
  const info: [string, string | undefined][] = [['Entreprise', companyName(s, o.companyId)], ['Localisation', place(o)], ['Créée le', fmt(r.createdAt.slice(0, 10))], ['Échéance', fmt(r.dueDate)],
    ['Reprise programmée', fmt(r.plannedDate)], ['Date de reprise', fmt(r.fixedDate)], ['Date de levée', fmt(r.liftedDate)]];
  return (<>
    <Header title={`${r.ref} — ${o.title}`} back="reserves" actions={<Btn onClick={() => setEdit(true)}><Pencil size={17} />Modifier</Btn>} />
    <Card>
      <div className="flex gap-1.5"><Status value={r.status} /><PrioBadge value={o.priority} /></div>
      {o.description && <p className="mt-3 whitespace-pre-line">{o.description}</p>}
      <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">{info.filter(([, v]) => v).map(([k, v]) => <div key={k}><dt className="text-slate-500">{k}</dt><dd className="font-medium">{v}</dd></div>)}</dl>
    </Card>
    <Section title="Cycle de levée"><Card><div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {RESERVE_STATUSES.map((x, i) => <Btn key={x} variant={r.status === x ? (x === 'Levée' ? 'ok' : 'primary') : 'ghost'} onClick={() => choose(x)}>{i + 1}. {x}</Btn>)}
    </div><p className="mt-2 text-xs text-slate-500">La levée n'est possible qu'après une reprise effectuée.</p>
      {r.status === 'Levée' && tracked && o.status !== 'Clôturée' && <a href={`#/qualite/${o.id}`} className="mt-2 block rounded-xl bg-orange-50 p-3 text-sm font-semibold text-orange-950">Réserve levée, mais le point qualité d'origine reste ouvert. Touchez ici pour vérifier sa conformité.</a>}</Card></Section>
    <Section title="Photos avant / après"><PhotoPanel s={s} link={{ observationId: o.id, companyId: o.companyId, building: o.building }} filter={{ reservationId: id }} /><LinkedFiles refId={id} />{!tracked && <LinkedFiles refId={o.id} />}</Section>
    {events.length > 0 && <Section title="Interventions liées"><List>{events.map((e) => <Row key={e.id} href={`#/calendrier/${e.date}`} title={e.title} meta={meta(fmt(e.date), companyName(s, e.companyId))} badges={<Status value={e.status} />} />)}</List></Section>}
    <div className="mt-3 flex flex-wrap gap-2">
      <Btn className="flex-1" onClick={() => exportReserves([r], s)}><FileDown size={18} />Fiche PDF</Btn>
      {tracked && <Btn className="flex-1" onClick={() => go(`qualite/${o.id}`)}>Observation d'origine</Btn>}
    </div>
    <History ids={[id, o.id]} />
    {edit && <FormModal title="Modifier la réserve" s={s} fields={[...fields, ...dateFields]} initial={{ ...o, ...r, id: undefined }} onClose={() => setEdit(false)}
      onSave={async ({ plannedDate, fixedDate, liftedDate, dueDate, ...v }) => {
        if (liftedDate && r.status !== 'Levée') throw new Error('Utilisez le cycle de levée pour lever la réserve.');
        if (!liftedDate && r.status === 'Levée') throw new Error('Une réserve levée doit garder sa date de levée.');
        await update<Observation>('observations', o.id, v);
        await update<Reservation>('reservations', id, { plannedDate, fixedDate, liftedDate, dueDate });
      }}
      deleteMessage={tracked ? `La réserve ${r.ref} sera supprimée. L'observation d'origine est conservée.` : `La réserve ${r.ref} sera supprimée définitivement.`}
      onDelete={async () => { await remove('reservations', id); go('reserves'); }} />}
    {pending && <Modal title={pending} onClose={() => setPending(undefined)} footer={<Btn variant="primary" className="w-full" disabled={!date}
      onClick={async () => { if (await act(() => setReserveStatus(id, pending, date), `Statut : ${pending}`)) setPending(undefined); }}>Confirmer</Btn>}>
      <label className="block text-sm font-semibold">{pending === 'Programmée' ? 'Reprise prévue le' : pending === 'Levée' ? 'Date de levée (conformité constatée)' : 'Reprise effectuée le'}
        <input type="date" className="champ mt-1" value={date} onChange={(e) => setDate(e.target.value)} /></label>
    </Modal>}
  </>);
}
