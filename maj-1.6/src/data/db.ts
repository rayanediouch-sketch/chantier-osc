import Dexie, { type Table } from 'dexie';
import type * as M from './models';

export class ChantierDB extends Dexie {
  projects!: Table<M.Project, string>; companies!: Table<M.Company, string>;
  observations!: Table<M.Observation, string>; nonConformities!: Table<M.NonConformity, string>;
  reservations!: Table<M.Reservation, string>; tasks!: Table<M.Task, string>;
  events!: Table<M.CalendarEvent, string>; workforce!: Table<M.WorkforceEntry, string>;
  meetings!: Table<M.Meeting, string>; meetingActions!: Table<M.MeetingAction, string>;
  lookAhead!: Table<M.LookAheadItem, string>; photos!: Table<M.Photo, string>;
  audios!: Table<M.AudioRecording, string>; attachments!: Table<M.Attachment, string>;
  logs!: Table<M.ActivityLog, string>; meta!: Table<M.Meta, string>;
  boards!: Table<M.BoardFile, string>;
  materials!: Table<M.Material, string>; slips!: Table<M.Slip, string>;

  constructor(name = 'chantier-os') {
    super(name);
    // Migrations : ne jamais modifier une version publiée. Ajouter this.version(2).stores(...).upgrade(...)
    this.version(1).stores({
      projects: 'id', companies: 'id,name',
      observations: 'id,kind,companyId,date,status', nonConformities: 'id,observationId',
      reservations: 'id,observationId,status,ref', tasks: 'id,companyId,status,dueDate',
      events: 'id,date,companyId,observationId,reservationId,taskId', workforce: 'id,date,companyId',
      meetings: 'id,date', meetingActions: 'id,meetingId', lookAhead: 'id,startDate,companyId',
      photos: 'id,observationId,reservationId,companyId,eventId', audios: 'id,*refIds', attachments: 'id,*refIds',
      logs: 'id,entityId,createdAt', meta: 'key',
    });
    // 2 : tableau de visibilité Excel (ajout seul, les données existantes ne sont pas touchées).
    this.version(2).stores({ boards: 'id' });
    // 3 : suivi du matériel (ajout seul).
    this.version(3).stores({ materials: 'id', slips: 'id,date,number' });
    this.on('populate', (tx) => {
      const now = new Date().toISOString();
      const base = (id: string) => ({ id, createdAt: now, updatedAt: now });
      tx.table('projects').add({ ...base('project'), name: 'Mon chantier', address: '', buildings: [] });
      // Aucune entreprise préchargée : le code est publiable, la liste reste sur l'appareil.
    });
  }
}
export const db = new ChantierDB();
