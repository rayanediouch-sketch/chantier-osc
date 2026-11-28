import { db } from './db';
import type * as M from './models';
/** Vue en lecture des données textuelles (sans les binaires). */
export interface Snapshot {
  project?: M.Project; buildings: string[];
  companies: M.Company[]; observations: M.Observation[]; nonConformities: M.NonConformity[]; reservations: M.Reservation[];
  tasks: M.Task[]; events: M.CalendarEvent[]; workforce: M.WorkforceEntry[]; meetings: M.Meeting[]; meetingActions: M.MeetingAction[];
  lookAhead: M.LookAheadItem[]; logs: M.ActivityLog[];
}
export async function loadSnapshot(): Promise<Snapshot> {
  const [projects, companies, observations, nonConformities, reservations, tasks, events, workforce, meetings, meetingActions, lookAhead, logs] = await Promise.all([
    db.projects.toArray(), db.companies.orderBy('name').toArray(), db.observations.toArray(), db.nonConformities.toArray(), db.reservations.toArray(),
    db.tasks.toArray(), db.events.toArray(), db.workforce.toArray(), db.meetings.toArray(), db.meetingActions.toArray(), db.lookAhead.toArray(),
    db.logs.orderBy('createdAt').reverse().limit(400).toArray(),
  ]);
  observations.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  reservations.sort((a, b) => b.ref.localeCompare(a.ref));
  const buildings = [...new Set([...(projects[0]?.buildings ?? []), ...observations.map((o) => o.building), ...lookAhead.map((l) => l.building), ...events.map((e) => e.building)].filter(Boolean) as string[])].sort();
  return { project: projects[0], buildings, companies, observations, nonConformities, reservations, tasks, events, workforce, meetings, meetingActions, lookAhead, logs };
}
