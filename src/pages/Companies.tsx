import { useState } from 'react';
import { Plus, Pencil, Phone } from 'lucide-react';
import type { Snapshot } from '../data/snapshot';
import type { Company } from '../data/models';
import { create, remove, update } from '../data/repo';
import { isQualityOpen, isReserveOpen, isTaskOpen, dailyWorkforce } from '../logic/rules';
import { fmt } from '../logic/dates';
import { Badge, Btn, Card, Chips, Empty, Header, List, Row, Status } from '../ui/kit';
import { FormModal, type Field } from '../ui/forms';
import { ObsRow, ReserveRow, TaskRow } from '../ui/lists';
import { companyName, meta, place } from '../ui/shared';
import { go } from '../ui/hooks';

const fields: Field[] = [
  { key: 'name', label: 'Nom', required: true, wide: true }, { key: 'trade', label: 'Activité', wide: true },
  { key: 'contacts', label: 'Contacts (facultatif)', type: 'textarea', placeholder: 'Nom, téléphone, courriel' },
  { key: 'aliases', label: 'Autres appellations reconnues à la dictée (séparées par des virgules)', wide: true },
  { key: 'notes', label: 'Notes', type: 'textarea' },
];

export function Companies({ s }: { s: Snapshot }) {
  const [adding, setAdding] = useState(false);
  return (<>
    <Header title="Entreprises" actions={<Btn variant="primary" onClick={() => setAdding(true)}><Plus size={18} />Ajouter</Btn>} />
    {!s.companies.length && <Empty>Ajoutez vos entreprises avant votre première dictée : seules les entreprises enregistrées ici sont reconnues.</Empty>}
    <List>{s.companies.map((c) => {
      const q = s.observations.filter((o) => o.companyId === c.id && o.kind !== 'reserve' && isQualityOpen(o)).length;
      const r = s.reservations.filter((x) => isReserveOpen(x) && s.observations.find((o) => o.id === x.observationId)?.companyId === c.id).length;
      const t = s.tasks.filter((x) => x.companyId === c.id && isTaskOpen(x)).length;
      return <Row key={c.id} href={`#/entreprises/${c.id}`} title={c.name} meta={c.trade}
        badges={q + r + t > 0 ? <>{q > 0 && <Badge tone="orange">{q} qualité</Badge>}{r > 0 && <Badge tone="rouge">{r} réserve(s)</Badge>}{t > 0 && <Badge tone="bleu">{t} tâche(s)</Badge>}</> : undefined} />;
    })}</List>
    {adding && <FormModal title="Nouvelle entreprise" s={s} fields={fields} initial={{ trade: '', contacts: '', aliases: '', notes: '' }} onClose={() => setAdding(false)}
      onSave={(v) => create<Company>('companies', { ...v, trade: v.trade ?? '', aliases: v.aliases ?? '' })} />}
  </>);
}

export function CompanyDetail({ s, id }: { s: Snapshot; id: string }) {
  type Tab = 'obs' | 'res' | 'taches' | 'inter' | 'eff' | 'histo';
  const [tab, setTab] = useState<Tab>('obs'); const [edit, setEdit] = useState(false);
  const c = s.companies.find((x) => x.id === id);
  if (!c) return <><Header title="Entreprise" back="entreprises" /><Empty>Entreprise introuvable.</Empty></>;
  const obs = s.observations.filter((o) => o.companyId === id && o.kind !== 'reserve');
  const res = s.reservations.filter((r) => s.observations.find((o) => o.id === r.observationId)?.companyId === id);
  const tasks = s.tasks.filter((t) => t.companyId === id);
  const inter = [...s.events.filter((e) => e.companyId === id).map((e) => ({ id: e.id, date: e.date, title: e.title, sub: meta(e.time, place(e)), status: e.status, href: `#/calendrier/${e.date}/${e.id}` })),
    ...s.lookAhead.filter((l) => l.companyId === id).map((l) => ({ id: l.id, date: l.startDate, title: l.title, sub: `Look ahead jusqu'au ${fmt(l.endDate)}`, status: l.status as string, href: `#/lookahead/${l.id}` }))]
    .sort((a, b) => b.date.localeCompare(a.date));
  const days = [...new Set(s.workforce.filter((w) => w.companyId === id).map((w) => w.date))].sort().reverse();
  const ids = new Set([id, ...obs.map((o) => o.id), ...res.map((r) => r.id), ...tasks.map((t) => t.id), ...inter.map((i) => i.id), ...s.workforce.filter((w) => w.companyId === id).map((w) => w.id)]);
  const logs = s.logs.filter((l) => ids.has(l.entityId));
  const wrap = (n: number, el: React.ReactNode) => (n ? <List>{el}</List> : <Empty>Rien à afficher pour {companyName(s, id)}.</Empty>);
  return (<>
    <Header title={c.name} back="entreprises" actions={<Btn onClick={() => setEdit(true)}><Pencil size={17} />Modifier</Btn>} />
    <Card><div className="font-semibold">{c.trade || 'Activité non renseignée'}</div>
      {c.contacts ? <p className="mt-2 flex gap-2 whitespace-pre-line text-sm"><Phone size={16} className="mt-0.5 shrink-0" /><span>{c.contacts.split(/((?:\+?\d[\d .-]{7,}\d))/).map((p, i) => i % 2 ? <a key={i} className="font-semibold text-bleu underline" href={`tel:${p.replace(/[^\d+]/g, '')}`}>{p}</a> : p)}</span></p> : <p className="mt-1 text-sm text-slate-500">Aucun contact renseigné.</p>}
      {c.notes && <p className="mt-2 whitespace-pre-line text-sm">{c.notes}</p>}</Card>
    <div className="mt-3"><Chips value={tab} onChange={setTab} options={[['obs', `Observations (${obs.length})`], ['res', `Réserves (${res.length})`], ['taches', `Tâches (${tasks.length})`], ['inter', `Interventions (${inter.length})`], ['eff', 'Effectifs'], ['histo', 'Historique']]} /></div>
    <div className="mt-2">
      {tab === 'obs' && wrap(obs.length, obs.map((o) => <ObsRow key={o.id} o={o} s={s} />))}
      {tab === 'res' && wrap(res.length, res.map((r) => <ReserveRow key={r.id} r={r} s={s} />))}
      {tab === 'taches' && wrap(tasks.length, tasks.map((t) => <TaskRow key={t.id} t={t} s={s} />))}
      {tab === 'inter' && wrap(inter.length, inter.map((i) => <Row key={i.id} href={i.href} title={i.title} meta={meta(fmt(i.date), i.sub)} badges={<Status value={i.status} />} />))}
      {tab === 'eff' && wrap(days.length, days.map((d) => { const r = dailyWorkforce(s.workforce.filter((w) => w.companyId === id), d)[0]; return <Row key={d} href="#/effectifs" title={`${fmt(d)} : ${r.last.count} pers. (dernier déclaré)`} meta={`${r.entries.length} relevé(s) · maximum ${r.max}`} />; }))}
      {tab === 'histo' && wrap(logs.length, logs.slice(0, 60).map((l) => <Row key={l.id} title={`${l.entity} — ${l.action}`} meta={meta(new Date(l.createdAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }), l.summary)} />))}
    </div>
    {edit && <FormModal title="Modifier l'entreprise" s={s} fields={fields} initial={c} onClose={() => setEdit(false)}
      onSave={(v) => update<Company>('companies', id, { ...v, trade: v.trade ?? '', aliases: v.aliases ?? '' })} onDelete={async () => { await remove('companies', id); go('entreprises'); }} />}
  </>);
}
