/** Modèle de données. Les dates métier sont des chaînes locales "AAAA-MM-JJ" (aucun décalage de fuseau). */
export interface Base { id: string; createdAt: string; updatedAt: string; demo?: boolean }
export type Priority = 'basse' | 'normale' | 'haute' | 'urgente';

export interface Project extends Base { name: string; address: string; buildings: string[] }
export interface Company extends Base { name: string; trade: string; aliases: string; contacts: string; notes: string }

export type ObsKind = 'note' | 'qualite' | 'technique' | 'reserve';
export const QUALITY_STATUSES = ['Non conforme', 'À traiter', 'En cours', 'Reprise effectuée', 'À vérifier', 'Clôturée'] as const;
export type QualityStatus = (typeof QUALITY_STATUSES)[number];
export interface Observation extends Base {
  kind: ObsKind; title: string; description: string; date: string; time?: string;
  location?: string; building?: string; level?: string; room?: string;
  companyId?: string; priority: Priority; correctiveAction?: string; dueDate?: string;
  responsible?: string; status?: QualityStatus; quantity?: number; unit?: string;
}
export interface NonConformity extends Base { observationId: string; measured?: string; expected?: string; verifiedAt?: string; verifiedBy?: string }

export const RESERVE_STATUSES = ['Ouverte', 'Transmise', 'Programmée', 'Reprise effectuée', 'À vérifier', 'Levée'] as const;
export type ReserveStatus = (typeof RESERVE_STATUSES)[number];
/** Description, localisation et entreprise vivent dans l'observation liée : aucune duplication. */
export interface Reservation extends Base {
  ref: string; observationId: string; status: ReserveStatus;
  dueDate?: string; plannedDate?: string; fixedDate?: string; liftedDate?: string;
}

export const TASK_STATUSES = ['À faire', 'En cours', 'Terminé', 'Annulé'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export interface Task extends Base {
  title: string; description: string; companyId?: string; dueDate?: string; priority: Priority;
  responsible?: string; status: TaskStatus; observationId?: string; meetingId?: string;
}

export const EVENT_TYPES = { intervention: 'Intervention', reprise: 'Reprise qualité', levee: 'Levée de réserve', reunion: 'Réunion', echeance: 'Échéance', autre: 'Autre' } as const;
export type EventType = keyof typeof EVENT_TYPES;
export const EVENT_STATUSES = ['Prévu', 'Réalisé', 'Annulé'] as const;
export interface CalendarEvent extends Base {
  title: string; type: EventType; date: string; endDate?: string; time?: string; companyId?: string;
  building?: string; level?: string; location?: string; status: (typeof EVENT_STATUSES)[number];
  observationId?: string; reservationId?: string; taskId?: string; notes?: string;
}

export interface WorkforceEntry extends Base { date: string; time: string; companyId: string; count: number; location?: string; comment?: string }

export interface Meeting extends Base { title: string; date: string; time?: string; participants?: string; notes: string; report: string }
export const MEETING_ITEM_TYPES = { sujet: 'Sujet abordé', decision: 'Décision', action: 'Action', blocage: 'Blocage', revoir: 'Point à revoir' } as const;
export interface MeetingAction extends Base { meetingId: string; type: keyof typeof MEETING_ITEM_TYPES; text: string; companyId?: string; dueDate?: string; taskId?: string }

export const LA_STATUSES = ['Prévu', 'En cours', 'Terminé', 'Bloqué'] as const;
export interface Prerequisite { id: string; label: string; done: boolean; taskId?: string }
export interface LookAheadItem extends Base {
  title: string; companyId?: string; zone?: string; building?: string; startDate: string; endDate: string;
  prerequisites: Prerequisite[]; dependsOn: string[]; responsible?: string; status: (typeof LA_STATUSES)[number]; comment?: string;
}

/** Binaires stockés en ArrayBuffer (plus fiable que Blob dans IndexedDB sur iOS). */
export interface Photo extends Base {
  data: ArrayBuffer; mime: string; caption: string; takenAt: string; phase: 'avant' | 'apres' | 'autre';
  observationId?: string; reservationId?: string; companyId?: string; eventId?: string; building?: string;
}
export interface AudioRecording extends Base { data: ArrayBuffer; mime: string; duration: number; transcript: string; refIds: string[] }
export interface Attachment extends Base { name: string; data: ArrayBuffer; mime: string; refIds: string[] }

export interface ActivityLog extends Base { action: 'création' | 'modification' | 'suppression' | 'saisie'; entity: string; entityId: string; summary: string }
export interface Meta { key: string; value: string }

/** Fichier Excel du planning : la version de travail et celle importée, gardées sur l'appareil. */
export interface BoardFile {
  id: string; createdAt: string; updatedAt: string; fileName: string;
  data: ArrayBuffer; original: ArrayBuffer; importedAt: string; changedAt?: string; exportedAt?: string;
}

/** Article de matériel. initialQty absent = quantité de départ pas encore connue (jamais supposée à zéro). */
export interface Material extends Base { name: string; code?: string; aliases: string[]; initialQty?: number; initialDate?: string }
export const SLIP_KINDS = { entree: 'Livraison (entrée)', sortie: 'Retour (sortie)' } as const;
export type SlipKind = keyof typeof SLIP_KINDS;
export interface SlipLine { materialId: string; qty: number; read?: string }
/** Bon de matériel : n'existe en base qu'après validation par l'utilisateur. */
export interface Slip extends Base { kind: SlipKind; number: string; date: string; party: string; lines: SlipLine[]; source: 'manuel' | 'photo' | 'pdf' | 'texte' }
