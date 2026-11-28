/** Enregistrement des brouillons VALIDÉS par l'utilisateur, en une transaction. */
import { db } from '../data/db';
import { create, createObservation, createReservation, log, uid } from '../data/repo';
import type * as M from '../data/models';
import type { Draft } from './types';
import { nowTime, todayISO } from '../logic/dates';

export interface Media {
  photos: { data: ArrayBuffer; mime: string; caption: string }[];
  audio?: { data: ArrayBuffer; mime: string; duration: number };
  files: { data: ArrayBuffer; mime: string; name: string }[];
}
export const draftError = (d: Draft): string | undefined => {
  if (!d.title.trim()) return 'Titre obligatoire.';
  if (d.kind === 'effectif' && (!d.companyId || d.headcount === undefined || d.headcount < 0)) return 'Entreprise et nombre de personnes obligatoires.';
  if (d.kind === 'evenement' && !d.date) return 'Date obligatoire pour le calendrier.';
  if (d.kind === 'evenement' && d.endDate && d.endDate < d.date!) return 'La fin précède le début.';
  return undefined;
};

export async function commitDrafts(drafts: Draft[], transcript: string, media: Media) {
  const bad = drafts.map(draftError).find(Boolean);
  if (bad) throw new Error(bad);
  return db.transaction('rw', db.tables, async () => {
    const ids = new Map<string, { obs?: string; res?: string; task?: string; event?: string }>();
    const created: string[] = [];
    // Les éléments reliés passent après leur cible.
    for (const d of [...drafts].sort((a, b) => Number(!!a.linkTo) - Number(!!b.linkTo))) {
      const link = d.linkTo ? ids.get(d.linkTo) : undefined;
      const place = { building: d.building, level: d.level, room: d.room };
      const where = [d.building && `Bât. ${d.building}`, d.level, d.room].filter(Boolean).join(' · ') || undefined;
      if (d.kind === 'observation' || d.kind === 'nonconformite' || d.kind === 'reserve') {
        const obs = await createObservation({
          ...place, kind: d.kind === 'reserve' ? 'reserve' : d.kind === 'nonconformite' ? 'qualite' : d.obsKind === 'reserve' ? 'note' : d.obsKind,
          title: d.title, description: d.description, date: d.date || todayISO(), time: d.time, companyId: d.companyId, priority: d.priority,
          correctiveAction: d.action, dueDate: d.dueDate, responsible: d.responsible, quantity: d.quantity, unit: d.unit,
        }, d.kind === 'nonconformite' ? { measured: d.measured, expected: d.expected } : undefined);
        const res = d.kind === 'reserve' ? await createReservation(obs.id) : undefined;
        ids.set(d.key, { obs: obs.id, res: res?.id }); created.push(obs.id, ...(res ? [res.id] : []));
      } else if (d.kind === 'tache') {
        const t = await create<M.Task>('tasks', { title: d.title, description: d.description, companyId: d.companyId, dueDate: d.dueDate, priority: d.priority, responsible: d.responsible, status: 'À faire', observationId: link?.obs });
        ids.set(d.key, { task: t.id }); created.push(t.id);
      } else if (d.kind === 'evenement') {
        const e = await create<M.CalendarEvent>('events', { ...place, title: d.title, type: d.eventType, date: d.date!, endDate: d.endDate, time: d.time, companyId: d.companyId, status: 'Prévu', notes: d.description, observationId: link?.obs, reservationId: link?.res, taskId: link?.task });
        ids.set(d.key, { event: e.id }); created.push(e.id);
      } else {
        const w = await create<M.WorkforceEntry>('workforce', { date: d.date || todayISO(), time: d.time || nowTime(), companyId: d.companyId!, count: d.headcount!, location: where, comment: d.description });
        ids.set(d.key, {}); created.push(w.id);
      }
    }
    // Photos : rattachées au premier constat, sinon à la première intervention.
    const target = [...ids.values()].find((v) => v.obs) ?? [...ids.values()].find((v) => v.event);
    const first = drafts.find((d) => ids.get(d.key) === target);
    for (const p of media.photos)
      await create<M.Photo>('photos', { ...p, takenAt: todayISO(), phase: 'avant', observationId: target?.obs, reservationId: target?.res, eventId: target?.event, companyId: first?.companyId, building: first?.building });
    const captureId = uid();
    if (media.audio) await create<M.AudioRecording>('audios', { ...media.audio, transcript, refIds: [captureId, ...created] });
    for (const f of media.files) await create<M.Attachment>('attachments', { ...f, refIds: [captureId, ...created] });
    await log('saisie', 'Saisie', captureId, transcript || '(média sans texte)');
    return created.length;
  });
}
