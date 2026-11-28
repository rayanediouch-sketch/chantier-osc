/** Lignes de liste réutilisées (tableau de bord, fiches entreprise, recherche…). */
import { Check, Circle } from 'lucide-react';
import type { Snapshot } from '../data/snapshot';
import type * as M from '../data/models';
import { update } from '../data/repo';
import { isTaskLate, isTaskOpen } from '../logic/rules';
import { fmt, todayISO } from '../logic/dates';
import { Badge, PrioBadge, Row, Status } from './kit';
import { act } from './feedback';
import { companyName, meta, place } from './shared';

export const ObsRow = ({ o, s }: { o: M.Observation; s: Snapshot }) => {
  const res = s.reservations.find((r) => r.observationId === o.id);
  const late = o.dueDate && o.dueDate < todayISO() && o.status && o.status !== 'Clôturée';
  return <Row href={o.kind === 'reserve' && res ? `#/reserves/${res.id}` : `#/qualite/${o.id}`} title={o.title}
    meta={meta(companyName(s, o.companyId), place(o), fmt(o.date), o.dueDate && `éch. ${fmt(o.dueDate)}`)}
    badges={<><Status value={o.kind === 'reserve' && res ? res.status : o.status} />{o.kind === 'note' && <Badge>Note</Badge>}{o.kind === 'technique' && <Badge tone="violet">Technique</Badge>}{res && <Badge tone="bleu">{res.ref}</Badge>}<PrioBadge value={o.priority} />{late && <Badge tone="rouge">En retard</Badge>}</>} />;
};
export const ReserveRow = ({ r, s }: { r: M.Reservation; s: Snapshot }) => {
  const o = s.observations.find((x) => x.id === r.observationId);
  return <Row href={`#/reserves/${r.id}`} title={`${r.ref} — ${o?.title ?? ''}`} meta={meta(companyName(s, o?.companyId), o && place(o), r.dueDate && `éch. ${fmt(r.dueDate)}`)}
    badges={<><Status value={r.status} />{o && <PrioBadge value={o.priority} />}{r.status !== 'Levée' && r.dueDate && r.dueDate < todayISO() && <Badge tone="rouge">En retard</Badge>}</>} />;
};
export const TaskRow = ({ t, s }: { t: M.Task; s: Snapshot }) => {
  const done = t.status === 'Terminé';
  return (<div className="flex items-stretch">
    <button type="button" className="grid w-13 shrink-0 place-items-center pl-2" aria-label={done ? `Rouvrir : ${t.title}` : `Terminer : ${t.title}`}
      onClick={() => act(() => update<M.Task>('tasks', t.id, { status: done ? 'À faire' : 'Terminé' }), done ? 'Tâche rouverte' : 'Tâche terminée')}>
      {done ? <span className="grid size-7 place-items-center rounded-full bg-ok text-white"><Check size={17} /></span> : <Circle size={28} className="text-slate-400" />}
    </button>
    <div className="min-w-0 flex-1"><Row href={`#/taches/${t.id}`} title={<span className={isTaskOpen(t) ? '' : 'text-slate-400 line-through'}>{t.title}</span>}
      meta={meta(companyName(s, t.companyId), t.dueDate ? `éch. ${fmt(t.dueDate)}` : 'sans date', t.responsible)}
      badges={<>{t.status !== 'À faire' && <Status value={t.status} />}<PrioBadge value={t.priority} />{isTaskLate(t, todayISO()) && <Badge tone="rouge">En retard</Badge>}</>} /></div>
  </div>);
};
