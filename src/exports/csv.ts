import type { Snapshot } from '../data/snapshot';
/** Séparateur « ; » et BOM pour Excel français ; neutralise l'injection de formules. */
export function toCSV(rows: (string | number | undefined)[][]) {
  const cell = (v: string | number | undefined) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s) && typeof v === 'string') s = `'${s}`; return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return '﻿' + rows.map((r) => r.map(cell).join(';')).join('\r\n');
}
const co = (s: Snapshot, id?: string) => s.companies.find((c) => c.id === id)?.name ?? '';
export const workforceCSV = (s: Snapshot) => toCSV([['Date', 'Heure', 'Entreprise', 'Effectif observé', 'Localisation', 'Commentaire'],
  ...[...s.workforce].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)).map((w) => [w.date, w.time, co(s, w.companyId), w.count, w.location, w.comment])]);
export const tasksCSV = (s: Snapshot) => toCSV([['Titre', 'Description', 'Entreprise', 'Échéance', 'Priorité', 'Responsable', 'Statut', 'Créée le'],
  ...s.tasks.map((t) => [t.title, t.description, co(s, t.companyId), t.dueDate, t.priority, t.responsible, t.status, t.createdAt.slice(0, 10)])]);
