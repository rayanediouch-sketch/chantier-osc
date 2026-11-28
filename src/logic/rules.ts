import type * as M from '../data/models';

export const isQualityOpen = (o: M.Observation) => (o.kind === 'qualite' || o.kind === 'technique') && o.status !== 'Clôturée';
export const isReserveOpen = (r: M.Reservation) => r.status !== 'Levée';
export const isTaskOpen = (t: M.Task) => t.status === 'À faire' || t.status === 'En cours';
export const isTaskLate = (t: M.Task, today: string) => isTaskOpen(t) && !!t.dueDate && t.dueDate < today;
export const PRIORITY_RANK: Record<M.Priority, number> = { urgente: 0, haute: 1, normale: 2, basse: 3 };

export interface DailyWorkforce { companyId: string; entries: M.WorkforceEntry[]; last: M.WorkforceEntry; max: number }
/** Les observations successives ne sont JAMAIS additionnées : on retient le dernier effectif déclaré. */
export function dailyWorkforce(entries: M.WorkforceEntry[], date: string): DailyWorkforce[] {
  const groups = new Map<string, M.WorkforceEntry[]>();
  for (const e of entries) if (e.date === date) groups.set(e.companyId, [...(groups.get(e.companyId) ?? []), e]);
  return [...groups].map(([companyId, list]) => {
    list.sort((a, b) => a.time.localeCompare(b.time) || a.createdAt.localeCompare(b.createdAt));
    return { companyId, entries: list, last: list[list.length - 1], max: Math.max(...list.map((e) => e.count)) };
  });
}
export const dailyTotal = (rows: DailyWorkforce[]) => rows.reduce((s, r) => s + r.last.count, 0);

export interface Readiness { ready: boolean; blockers: string[] }
export function readiness(item: M.LookAheadItem, all: M.LookAheadItem[], tasks: M.Task[]): Readiness {
  const blockers: string[] = [];
  for (const p of item.prerequisites) {
    const t = p.taskId ? tasks.find((x) => x.id === p.taskId) : undefined;
    if (!(t ? t.status === 'Terminé' : p.done)) blockers.push(`Prérequis non réalisé : ${p.label}`);
  }
  for (const id of item.dependsOn) {
    const d = all.find((x) => x.id === id);
    if (!d) continue;
    if (d.status !== 'Terminé') blockers.push(`Dépendance non terminée : ${d.title}${d.endDate >= item.startDate ? ' (fin prévue après ou le jour du démarrage)' : ''}`);
  }
  return { ready: blockers.length === 0, blockers };
}
export function lookAheadAlerts(items: M.LookAheadItem[], tasks: M.Task[], today: string, horizon: string) {
  return items.filter((i) => i.status !== 'Terminé' && i.startDate <= horizon && i.endDate >= today)
    .map((item) => ({ item, ...readiness(item, items, tasks) })).filter((x) => !x.ready);
}
