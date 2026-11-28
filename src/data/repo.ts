/** Accès en écriture : identifiants, horodatage, journal d'activité et cohérence des relations. */
import type { Table } from 'dexie';
import { db } from './db';
import type * as M from './models';
import { todayISO } from '../logic/dates';

export const uid = (): string =>
  globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
const now = () => new Date().toISOString();

export type TableName = 'projects' | 'companies' | 'observations' | 'nonConformities' | 'reservations' | 'tasks' | 'events'
  | 'workforce' | 'meetings' | 'meetingActions' | 'lookAhead' | 'photos' | 'audios' | 'attachments';
const LABELS: Record<TableName, string> = {
  projects: 'Chantier', companies: 'Entreprise', observations: 'Observation', nonConformities: 'Non-conformité', reservations: 'Réserve',
  tasks: 'Tâche', events: 'Événement', workforce: 'Effectif', meetings: 'Réunion', meetingActions: 'Point de réunion',
  lookAhead: 'Look ahead', photos: 'Photo', audios: 'Audio', attachments: 'Document',
};
const FIELDS: Record<string, string> = {
  title: 'titre', description: 'description', status: 'statut', dueDate: 'échéance', companyId: 'entreprise', priority: 'priorité',
  building: 'bâtiment', level: 'niveau', room: 'local', location: 'localisation', responsible: 'responsable', correctiveAction: 'action corrective',
  date: 'date', count: 'effectif', plannedDate: 'date programmée', fixedDate: 'date de reprise', liftedDate: 'date de levée',
};
const human = (v: unknown) => (v === undefined || v === '' ? 'vide' : typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v.split('-').reverse().join('/') : String(v));
const table = (t: TableName) => db.table(t) as Table<any, string>;
const titleOf = (r: any): string => r.title || r.ref || r.name || r.caption || r.text || (r.count !== undefined ? `${r.count} pers.` : '') || '';

export async function log(action: M.ActivityLog['action'], entity: string, entityId: string, summary: string) {
  const t = now();
  await db.logs.add({ id: uid(), createdAt: t, updatedAt: t, action, entity, entityId, summary });
}

export async function create<T extends M.Base>(t: TableName, data: Omit<T, keyof M.Base> & Partial<M.Base>): Promise<T> {
  const ts = now();
  const rec = { ...data, id: data.id ?? uid(), createdAt: ts, updatedAt: ts } as unknown as T;
  await table(t).add(rec);
  await log('création', LABELS[t], rec.id, titleOf(rec));
  return rec;
}

export async function update<T extends M.Base>(t: TableName, id: string, changes: Partial<T>) {
  const before = await table(t).get(id);
  if (!before) return;
  const diffs = Object.entries(changes).filter(([k, v]) => JSON.stringify(before[k] ?? '') !== JSON.stringify(v ?? ''));
  if (!diffs.length) return;
  await table(t).put({ ...before, ...changes, updatedAt: now() });
  const detail = diffs.map(([k, v]) => {
    if (k === 'status') return `statut : ${before.status ?? 'aucun'} → ${v ?? 'aucun'}`;
    if (['dueDate', 'date', 'plannedDate', 'fixedDate', 'liftedDate', 'count'].includes(k)) return `${FIELDS[k]} : ${human(before[k])} → ${human(v)}`;
    return FIELDS[k] ?? k;
  }).join(', ');
  await log('modification', LABELS[t], id, `${titleOf({ ...before, ...changes })} — ${detail}`);
}

/** Suppression : supprime les enfants stricts et détache les références, dans une transaction. */
export async function remove(t: TableName, id: string) {
  await db.transaction('rw', db.tables, async () => {
    const rec = await table(t).get(id);
    if (!rec) return;
    const detach = async (name: TableName, field: string) => {
      await table(name).filter((r) => r[field] === id).modify((r: any) => { delete r[field]; r.updatedAt = now(); });
    };
    const dropRefs = async () => {
      for (const tb of [db.audios, db.attachments] as Table<any, string>[]) {
        for (const r of await tb.where('refIds').equals(id).toArray()) {
          const refIds = r.refIds.filter((x: string) => x !== id);
          if (refIds.length) await tb.update(r.id, { refIds }); else await tb.delete(r.id);
        }
      }
    };
    if (t === 'observations') {
      for (const r of await db.reservations.where('observationId').equals(id).toArray()) {
        await db.events.where('reservationId').equals(r.id).modify((e) => { delete e.reservationId; });
        await db.photos.where('reservationId').equals(r.id).modify((p) => { delete p.reservationId; });
        await db.reservations.delete(r.id);
      }
      await db.nonConformities.where('observationId').equals(id).delete();
      for (const n of ['events', 'tasks', 'photos'] as TableName[]) await detach(n, 'observationId');
    }
    if (t === 'reservations') {
      await detach('events', 'reservationId'); await detach('photos', 'reservationId');
      // L'observation créée uniquement pour porter la réserve disparaît avec elle.
      const obs = await db.observations.get(rec.observationId);
      if (obs?.kind === 'reserve') {
        await db.observations.delete(obs.id);
        for (const n of ['events', 'tasks', 'photos'] as TableName[]) await table(n).filter((r) => r.observationId === obs.id).modify((r: any) => { delete r.observationId; });
      }
    }
    if (t === 'tasks') {
      await detach('events', 'taskId'); await detach('meetingActions', 'taskId');
      await db.lookAhead.toCollection().modify((l) => { l.prerequisites.forEach((p) => { if (p.taskId === id) { p.done = rec.status === 'Terminé'; delete p.taskId; } }); });
    }
    if (t === 'meetings') { await db.meetingActions.where('meetingId').equals(id).delete(); await detach('tasks', 'meetingId'); }
    if (t === 'events') await detach('photos', 'eventId');
    if (t === 'lookAhead') await db.lookAhead.toCollection().modify((l) => { l.dependsOn = l.dependsOn.filter((d) => d !== id); });
    if (t === 'companies') {
      const used = await Promise.all((['observations', 'tasks', 'events', 'workforce', 'lookAhead', 'photos', 'meetingActions'] as TableName[])
        .map((n) => table(n).filter((r) => r.companyId === id).count()));
      if (used.some((c) => c > 0)) throw new Error('Entreprise utilisée par des données existantes : renommez-la plutôt que de la supprimer.');
    }
    await dropRefs();
    await table(t).delete(id);
    await log('suppression', LABELS[t], id, titleOf(rec));
  });
}

// ---------- Qualité ----------
export async function createObservation(d: Partial<M.Observation> & { title: string }, nc?: { measured?: string; expected?: string }) {
  const kind = d.kind ?? 'qualite';
  const obs = await create<M.Observation>('observations', {
    ...d, kind, description: d.description ?? '', date: d.date ?? todayISO(), priority: d.priority ?? 'normale',
    status: d.status ?? (nc ? 'Non conforme' : kind === 'qualite' || kind === 'technique' ? 'À traiter' : undefined),
  });
  if (nc) await create<M.NonConformity>('nonConformities', { observationId: obs.id, ...nc });
  return obs;
}

/** Seule voie vers « Clôturée » : une vérification explicite de la conformité, nominative et datée. */
export async function verifyConformity(obsId: string, by: string) {
  if (!by.trim()) throw new Error('Indiquez le nom de la personne qui a vérifié.');
  const obs = await db.observations.get(obsId);
  if (!obs || !['Reprise effectuée', 'À vérifier'].includes(obs.status ?? '')) throw new Error('La reprise doit être effectuée avant de vérifier la conformité.');
  const nc = await db.nonConformities.where('observationId').equals(obsId).first();
  const stamp = { verifiedAt: todayISO(), verifiedBy: by };
  if (nc) await update<M.NonConformity>('nonConformities', nc.id, stamp);
  else await create<M.NonConformity>('nonConformities', { observationId: obsId, ...stamp });
  await update<M.Observation>('observations', obsId, { status: 'Clôturée' });
}
export async function setQualityStatus(obsId: string, status: M.QualityStatus) {
  if (status === 'Clôturée') throw new Error('Utilisez « Vérifier la conformité » pour clôturer.');
  const nc = await db.nonConformities.where('observationId').equals(obsId).first();
  if (nc?.verifiedAt) await update<M.NonConformity>('nonConformities', nc.id, { verifiedAt: undefined, verifiedBy: undefined });
  await update<M.Observation>('observations', obsId, { status });
}

// ---------- Réserves ----------
async function nextRef() {
  const nums = (await db.reservations.toArray()).map((r) => Number(r.ref.replace(/\D/g, '')) || 0);
  return `RES-${String(Math.max(0, ...nums) + 1).padStart(3, '0')}`;
}
export async function createReservation(observationId: string, extra: Partial<M.Reservation> = {}) {
  return db.transaction('rw', db.reservations, db.logs, db.observations, db.photos, async () => {
    const existing = await db.reservations.where('observationId').equals(observationId).first();
    if (existing) return existing;
    const obs = await db.observations.get(observationId);
    const r = await create<M.Reservation>('reservations', { ref: await nextRef(), observationId, status: 'Ouverte', dueDate: obs?.dueDate, ...extra });
    await db.photos.where('observationId').equals(observationId).modify({ reservationId: r.id });
    return r;
  });
}
export async function setReserveStatus(id: string, status: M.ReserveStatus, date = todayISO()) {
  const r = await db.reservations.get(id);
  if (!r) return;
  if (status === 'Levée' && !['Reprise effectuée', 'À vérifier'].includes(r.status))
    throw new Error('La reprise doit être effectuée avant la levée.');
  const changes: Partial<M.Reservation> = { status };
  if (status === 'Programmée') changes.plannedDate = date;
  if (status === 'Reprise effectuée') changes.fixedDate = date;
  if (status === 'Levée') changes.liftedDate = date; else if (r.liftedDate) changes.liftedDate = undefined;
  if (['Ouverte', 'Transmise', 'Programmée'].includes(status)) changes.fixedDate = undefined;
  await update<M.Reservation>('reservations', id, changes);
}

// ---------- Effectifs : comptage rapide ----------
export const QUICK_COUNT = 'Comptage rapide';
const GROUPING_MS = 10 * 60 * 1000;
/** + / − : les appuis rapprochés corrigent le même relevé ; au-delà de 10 minutes, un nouveau relevé garde l'historique. */
export async function adjustWorkforce(companyId: string, date: string, delta: 1 | -1, time: string) {
  await db.transaction('rw', db.workforce, db.logs, async () => {
    const list = (await db.workforce.where('date').equals(date).toArray()).filter((e) => e.companyId === companyId)
      .sort((a, b) => a.time.localeCompare(b.time) || a.createdAt.localeCompare(b.createdAt));
    const last = list[list.length - 1];
    const count = Math.max(0, (last?.count ?? 0) + delta);
    if (count === (last?.count ?? 0)) return;
    if (last?.comment === QUICK_COUNT && Date.now() - Date.parse(last.updatedAt) < GROUPING_MS) await update<M.WorkforceEntry>('workforce', last.id, { count });
    // L'heure ne recule jamais, pour que ce relevé reste le dernier déclaré.
    else await create<M.WorkforceEntry>('workforce', { companyId, date, count, time: last && last.time > time ? last.time : time, comment: QUICK_COUNT });
  });
}
