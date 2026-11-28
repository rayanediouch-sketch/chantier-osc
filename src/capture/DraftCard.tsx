import { AlertTriangle, Link2, Trash2 } from 'lucide-react';
import type { Draft, DraftKind } from '../ai/types';
import { draftError } from '../ai/commit';
import { EVENT_TYPES } from '../data/models';
import type { Snapshot } from '../data/snapshot';
import { fmtLong } from '../logic/dates';
import { Fields, type Field } from '../ui/forms';
import { companyName, meta, place } from '../ui/shared';

export const KINDS: Record<DraftKind, { label: string; module: string; color: string }> = {
  nonconformite: { label: 'Non-conformité', module: 'Qualité', color: 'border-l-red-600' },
  observation: { label: 'Observation', module: 'Qualité', color: 'border-l-bleu' },
  reserve: { label: 'Réserve', module: 'Réserves', color: 'border-l-violet-600' },
  effectif: { label: 'Effectif', module: 'Effectifs', color: 'border-l-ok' },
  tache: { label: 'Tâche', module: 'Tâches', color: 'border-l-amber-500' },
  evenement: { label: 'Événement planifié', module: 'Calendrier', color: 'border-l-alerte' },
};
const moduleOf = (d: Draft) => d.kind === 'observation' && d.obsKind === 'note' ? 'Qualité › Notes de chantier' : KINDS[d.kind].module;

function fieldsOf(d: Draft): Field[] {
  const title: Field = { key: 'title', label: 'Titre', required: true, wide: true };
  const desc: Field = { key: 'description', label: d.kind === 'effectif' ? 'Commentaire' : 'Description', type: 'textarea' };
  const co: Field = { key: 'companyId', label: 'Entreprise', type: 'company', required: d.kind === 'effectif' };
  const loc: Field[] = [{ key: 'building', label: 'Bâtiment', type: 'building' }, { key: 'level', label: 'Niveau' }, { key: 'room', label: 'Local' }];
  const prio: Field = { key: 'priority', label: 'Priorité', type: 'priority' };
  const resp: Field = { key: 'responsible', label: 'Responsable' };
  const time: Field = { key: 'time', label: 'Heure', type: 'time' };
  if (d.kind === 'effectif') return [co, { key: 'headcount', label: 'Nombre de personnes', type: 'number', required: true }, { key: 'date', label: 'Date', type: 'date', required: true }, time, ...loc, desc];
  if (d.kind === 'tache') return [title, desc, co, { key: 'dueDate', label: 'Échéance', type: 'date' }, prio, resp];
  if (d.kind === 'evenement') return [title, { key: 'eventType', label: 'Type', type: 'select', options: Object.entries(EVENT_TYPES), required: true }, co, { key: 'date', label: 'Date', type: 'date', required: true }, { key: 'endDate', label: 'Fin (si plusieurs jours)', type: 'date' }, time, ...loc, desc];
  return [title, desc, ...(d.kind === 'observation' ? [{ key: 'obsKind', label: 'Catégorie', type: 'select', required: true, options: [['note', 'Note'], ['technique', 'Technique'], ['qualite', 'Qualité']] } as Field] : []),
    co, prio, ...loc, { key: 'date', label: 'Date du constat', type: 'date' }, time, { key: 'dueDate', label: 'Échéance', type: 'date' },
    ...(d.kind === 'nonconformite' ? [{ key: 'measured', label: 'Constaté' }, { key: 'expected', label: 'Attendu' }] as Field[] : [{ key: 'quantity', label: 'Quantité', type: 'number' }, { key: 'unit', label: 'Unité' }] as Field[]),
    resp, { key: 'action', label: 'Action demandée', type: 'textarea' }];
}

export function DraftCard({ d, index, all, s, editing, checked, onCheck, onEdit, onChange, onKind, onRemove }: {
  d: Draft; index: number; all: Draft[]; s: Snapshot; editing: boolean; checked: boolean;
  onCheck: (v: boolean) => void; onEdit: () => void; onChange: (k: string, v: any) => void; onKind: (k: DraftKind) => void; onRemove: () => void;
}) {
  const target = all.find((x) => x.key === d.linkTo); const error = draftError(d);
  const rows: [string, string | undefined][] = [
    ['Entreprise', companyName(s, d.companyId) ?? 'non renseignée'], ['Localisation', place(d) || undefined],
    ['Date', d.date && fmtLong(d.date) + (d.time ? ` à ${d.time}` : '')], ['Jusqu\'au', d.kind === 'evenement' && d.endDate ? fmtLong(d.endDate) : undefined], ['Échéance', d.dueDate && fmtLong(d.dueDate)],
    ['Effectif', d.headcount !== undefined ? `${d.headcount} personne(s)` : undefined], ['Constaté', d.measured], ['Attendu', d.expected],
    ['Quantité', !d.measured && d.quantity !== undefined ? meta(String(d.quantity), d.unit) : undefined],
    ['Priorité', d.priority !== 'normale' ? d.priority : undefined], ['Responsable', d.responsible], ['Action demandée', d.action],
  ];
  return (<article className={`rounded-2xl border border-l-[6px] border-trait bg-white p-3 ${KINDS[d.kind].color}`} data-testid="brouillon" data-kind={d.kind}>
    <div className="flex items-center gap-2">
      <select className="champ !w-auto !min-h-10 !py-1 font-bold" aria-label={`Type de l'élément ${index + 1}`} value={d.kind} onChange={(e) => onKind(e.target.value as DraftKind)}>{Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
      <span className="flex-1" />
      <button type="button" className="min-h-10 px-2 text-sm font-semibold text-bleu" onClick={onEdit}>{editing ? 'Replier' : 'Modifier'}</button>
      <button type="button" className="grid size-10 place-items-center text-red-700" aria-label={`Retirer l'élément ${index + 1}`} onClick={onRemove}><Trash2 size={18} /></button>
    </div>
    <p className="mt-1 text-xs font-semibold text-slate-500">Sera enregistré dans : {moduleOf(d)}</p>
    {target && <p className="mt-1 flex items-center gap-1 text-xs font-semibold text-bleu"><Link2 size={14} />Relié à « {target.title} »</p>}
    {editing ? <div className="mt-3"><Fields fields={fieldsOf(d)} values={d} set={onChange} s={s} /></div> : (<>
      <h3 className="mt-2 font-semibold leading-snug">{d.title}</h3>
      <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-sm">{rows.filter(([, v]) => v).map(([k, v]) => <div key={k} className="contents"><dt className="text-slate-500">{k}</dt><dd className="break-words font-medium">{v}</dd></div>)}</dl>
    </>)}
    {error && <p className="mt-2 text-sm font-semibold text-red-700">{error}</p>}
    {d.warnings.length > 0 && (<div className="mt-2 rounded-xl bg-orange-50 p-2 text-sm text-orange-900">
      <ul className="space-y-1">{[...new Set(d.warnings)].map((w) => <li key={w} className="flex gap-1.5"><AlertTriangle size={15} className="mt-0.5 shrink-0" />{w}</li>)}</ul>
      <label className="mt-2 flex min-h-10 items-center gap-2 font-bold"><input type="checkbox" className="size-6" checked={checked} onChange={(e) => onCheck(e.target.checked)} />J'ai vérifié ces points</label>
    </div>)}
  </article>);
}
