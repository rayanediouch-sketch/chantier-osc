/** Définitions de champs partagées entre les écrans. */
import type { Snapshot } from '../data/snapshot';
import { EVENT_STATUSES, EVENT_TYPES, TASK_STATUSES } from '../data/models';
import { fmt } from '../logic/dates';
import type { Field } from './forms';

export const placeFields: Field[] = [
  { key: 'building', label: 'Bâtiment', type: 'building' }, { key: 'level', label: 'Niveau', placeholder: 'R+2' },
  { key: 'room', label: 'Local', placeholder: 'Chambre 204' }, { key: 'location', label: 'Précision de localisation' },
];
export const observationFields: Field[] = [
  { key: 'title', label: 'Titre', required: true, wide: true }, { key: 'description', label: 'Description', type: 'textarea' },
  { key: 'companyId', label: 'Entreprise', type: 'company' }, { key: 'priority', label: 'Priorité', type: 'priority' },
  ...placeFields, { key: 'date', label: 'Date du constat', type: 'date', required: true }, { key: 'dueDate', label: 'Échéance', type: 'date' },
  { key: 'correctiveAction', label: 'Action corrective', type: 'textarea' }, { key: 'responsible', label: 'Responsable' },
];
export const taskFields = (s: Snapshot): Field[] => [
  { key: 'title', label: 'Titre', required: true, wide: true }, { key: 'description', label: 'Description', type: 'textarea' },
  { key: 'companyId', label: 'Entreprise', type: 'company' }, { key: 'dueDate', label: 'Échéance (facultative)', type: 'date' },
  { key: 'priority', label: 'Priorité', type: 'priority' }, { key: 'responsible', label: 'Responsable' },
  { key: 'status', label: 'Statut', type: 'select', options: TASK_STATUSES, required: true },
  { key: 'observationId', label: 'Observation liée', type: 'select', options: s.observations.map((o) => [o.id, o.title] as const) },
];
export const eventFields = (s: Snapshot): Field[] => [
  { key: 'title', label: 'Intitulé', required: true, wide: true },
  { key: 'type', label: 'Type', type: 'select', options: Object.entries(EVENT_TYPES), required: true },
  { key: 'status', label: 'Statut', type: 'select', options: EVENT_STATUSES, required: true },
  { key: 'date', label: 'Date', type: 'date', required: true }, { key: 'endDate', label: 'Fin (si plusieurs jours)', type: 'date' },
  { key: 'time', label: 'Heure', type: 'time' },
  { key: 'companyId', label: 'Entreprise', type: 'company' }, ...placeFields.filter((f) => f.key !== 'room'),
  { key: 'observationId', label: 'Observation liée', type: 'select', wide: true, options: s.observations.map((o) => [o.id, o.title] as const) },
  { key: 'reservationId', label: 'Réserve liée', type: 'select', wide: true, options: s.reservations.map((r) => [r.id, `${r.ref} ${s.observations.find((o) => o.id === r.observationId)?.title ?? ''}`] as const) },
  { key: 'taskId', label: 'Tâche liée', type: 'select', wide: true, options: s.tasks.map((t) => [t.id, `${t.title}${t.dueDate ? ` (${fmt(t.dueDate)})` : ''}`] as const) },
  { key: 'notes', label: 'Notes', type: 'textarea' },
];
export const workforceFields: Field[] = [
  { key: 'companyId', label: 'Entreprise', type: 'company', required: true }, { key: 'count', label: 'Nombre de personnes', type: 'number', required: true },
  { key: 'date', label: 'Date', type: 'date', required: true }, { key: 'time', label: 'Heure', type: 'time', required: true },
  { key: 'location', label: 'Localisation (facultative)', wide: true }, { key: 'comment', label: 'Commentaire (facultatif)', type: 'textarea' },
];
