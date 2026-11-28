import { useState } from 'react';
import type { Snapshot } from '../data/snapshot';
import { norm } from '../ai/entities';
import { fmt } from '../logic/dates';
import { Empty, Header, List, Row, Section } from '../ui/kit';
import { ObsRow, ReserveRow, TaskRow } from '../ui/lists';
import { companyName, meta, place } from '../ui/shared';

let last = '';
export function SearchPage({ s }: { s: Snapshot }) {
  const [q, setQ] = useState(last);
  const words = norm(q).split(/\s+/).filter(Boolean); last = q;
  const hit = (...t: (string | number | undefined)[]) => { const h = norm(t.filter(Boolean).join(' ')); return words.every((w) => h.includes(w)); };
  const on = q.trim().length >= 2;
  const co = (id?: string) => companyName(s, id);
  const obs = on ? s.observations.filter((o) => o.kind !== 'reserve' && hit(o.title, o.description, co(o.companyId), place(o), o.status, o.correctiveAction, o.responsible)) : [];
  const res = on ? s.reservations.filter((r) => { const o = s.observations.find((x) => x.id === r.observationId); return hit(r.ref, r.status, o?.title, o?.description, co(o?.companyId), o && place(o)); }) : [];
  const tasks = on ? s.tasks.filter((t) => hit(t.title, t.description, co(t.companyId), t.responsible, t.status)) : [];
  const others = on ? [
    ...s.events.filter((e) => hit(e.title, e.notes, co(e.companyId), place(e))).map((e) => ({ id: e.id, href: `#/calendrier/${e.date}/${e.id}`, title: e.title, meta: meta('Calendrier', fmt(e.date), co(e.companyId)) })),
    ...s.meetings.filter((m) => hit(m.title, m.notes, m.report, m.participants)).map((m) => ({ id: m.id, href: `#/reunions/${m.id}`, title: m.title, meta: meta('Réunion', fmt(m.date)) })),
    ...s.meetingActions.filter((a) => hit(a.text, co(a.companyId))).map((a) => ({ id: a.id, href: `#/reunions/${a.meetingId}`, title: a.text, meta: 'Point de réunion' })),
    ...s.lookAhead.filter((l) => hit(l.title, l.comment, l.zone, l.building, co(l.companyId), l.prerequisites.map((p) => p.label).join(' '))).map((l) => ({ id: l.id, href: `#/lookahead/${l.id}`, title: l.title, meta: meta('Look ahead', fmt(l.startDate), co(l.companyId)) })),
    ...s.workforce.filter((w) => hit(co(w.companyId), w.location, w.comment)).slice(-20).map((w) => ({ id: w.id, href: '#/effectifs', title: `${co(w.companyId)} : ${w.count} pers.`, meta: meta('Effectif', fmt(w.date), w.time, w.location) })),
    ...s.companies.filter((c) => hit(c.name, c.trade, c.contacts, c.notes)).map((c) => ({ id: c.id, href: `#/entreprises/${c.id}`, title: c.name, meta: `Entreprise · ${c.trade}` })),
  ] : [];
  return (<>
    <Header title="Recherche globale" back="" />
    <input className="champ" type="search" autoFocus aria-label="Rechercher partout" placeholder="Entreprise, local, mot-clé…" value={q} onChange={(e) => setQ(e.target.value)} />
    {on && !obs.length && !res.length && !tasks.length && !others.length && <div className="mt-4"><Empty>Aucun résultat.</Empty></div>}
    {obs.length > 0 && <Section title={`Observations (${obs.length})`}><List>{obs.map((o) => <ObsRow key={o.id} o={o} s={s} />)}</List></Section>}
    {res.length > 0 && <Section title={`Réserves (${res.length})`}><List>{res.map((r) => <ReserveRow key={r.id} r={r} s={s} />)}</List></Section>}
    {tasks.length > 0 && <Section title={`Tâches (${tasks.length})`}><List>{tasks.map((t) => <TaskRow key={t.id} t={t} s={s} />)}</List></Section>}
    {others.length > 0 && <Section title={`Autres (${others.length})`}><List>{others.map((o) => <Row key={o.id} href={o.href} title={o.title} meta={o.meta} />)}</List></Section>}
  </>);
}
