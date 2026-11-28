/** Le calendrier agrège les événements saisis et les dates portées par les autres fiches (sans les recopier). */
import type { Snapshot } from '../data/snapshot';
import { EVENT_TYPES, type EventType } from '../data/models';
import { isQualityOpen, isReserveOpen, isTaskOpen, readiness } from './rules';
import { addDays } from './dates';

export interface CalItem {
  id: string; date: string; time?: string; title: string; kind: EventType | 'tache' | 'planning'; label: string;
  companyId?: string; href?: string; eventId?: string; status?: string; warning?: string;
}
export function calendarItems(s: Snapshot, from: string, to: string): CalItem[] {
  const out: CalItem[] = [];
  const inRange = (d?: string): d is string => !!d && d >= from && d <= to;
  for (const e of s.events) {
    if (e.status === 'Annulé') continue;
    const end = e.endDate && e.endDate > e.date ? e.endDate : e.date;
    // Sur plusieurs jours : une ligne par jour ouvré, plus les jours de début et de fin.
    for (let d = e.date > from ? e.date : from; d <= to && d <= end; d = addDays(d, 1)) {
      const day = new Date(`${d}T12:00`).getDay();
      if ((day === 0 || day === 6) && d !== e.date && d !== end) continue;
      out.push({ id: end === e.date ? e.id : `${e.id}${d}`, eventId: e.id, date: d, time: e.time, title: e.title, kind: e.type, label: EVENT_TYPES[e.type], companyId: e.companyId, status: e.status });
    }
  }
  const covered = (key: 'observationId' | 'reservationId' | 'taskId', id: string, date: string) => s.events.some((e) => e.status !== 'Annulé' && e[key] === id && e.date <= date && (e.endDate ?? e.date) >= date);
  for (const t of s.tasks) if (isTaskOpen(t) && inRange(t.dueDate) && !covered('taskId', t.id, t.dueDate))
    out.push({ id: `t${t.id}`, date: t.dueDate, title: t.title, kind: 'tache', label: 'Tâche à échéance', companyId: t.companyId, href: `#/taches/${t.id}` });
  for (const o of s.observations) if (o.kind !== 'reserve' && isQualityOpen(o) && inRange(o.dueDate) && !covered('observationId', o.id, o.dueDate) && !s.reservations.some((r) => r.observationId === o.id))
    out.push({ id: `q${o.id}`, date: o.dueDate, title: o.title, kind: 'reprise', label: 'Reprise qualité attendue', companyId: o.companyId, href: `#/qualite/${o.id}` });
  for (const r of s.reservations) {
    const o = s.observations.find((x) => x.id === r.observationId);
    const base = { companyId: o?.companyId, href: `#/reserves/${r.id}`, title: `${r.ref} ${o?.title ?? ''}` };
    if (r.liftedDate && inRange(r.liftedDate)) out.push({ ...base, id: `rl${r.id}`, date: r.liftedDate, kind: 'levee', label: 'Réserve levée', status: 'Réalisé' });
    if (!isReserveOpen(r)) continue;
    if (inRange(r.plannedDate) && !covered('reservationId', r.id, r.plannedDate)) out.push({ ...base, id: `rp${r.id}`, date: r.plannedDate, kind: 'reprise', label: 'Reprise de réserve programmée' });
    if (inRange(r.dueDate) && r.dueDate !== r.plannedDate && !covered('reservationId', r.id, r.dueDate)) out.push({ ...base, id: `rd${r.id}`, date: r.dueDate, kind: 'echeance', label: 'Échéance de réserve' });
  }
  for (const m of s.meetings) if (inRange(m.date))
    out.push({ id: `m${m.id}`, date: m.date, time: m.time, title: m.title, kind: 'reunion', label: 'Réunion', href: `#/reunions/${m.id}` });
  for (const l of s.lookAhead) {
    if (l.status === 'Terminé') continue;
    const ready = readiness(l, s.lookAhead, s.tasks);
    // Un travail de planning apparaît chaque jour ouvré de sa période.
    for (let d = l.startDate > from ? l.startDate : from; d <= to && d <= l.endDate; d = addDays(d, 1)) {
      const day = new Date(`${d}T12:00`).getDay();
      if ((day === 0 || day === 6) && d !== l.startDate) continue;
      out.push({ id: `l${l.id}${d}`, date: d, title: l.title, kind: 'planning', label: 'Planning (look ahead)', companyId: l.companyId, href: `#/lookahead/${l.id}`,
        warning: ready.ready ? undefined : ready.blockers.join(' ; ') });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? '99').localeCompare(b.time ?? '99'));
}
