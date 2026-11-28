/** Formulaires déclaratifs : une description de champs → un formulaire cohérent partout. */
import { useState } from 'react';
import type { Snapshot } from '../data/snapshot';
import { Btn, Label, Modal } from './kit';
import { act, confirmAsk } from './feedback';

export type FieldType = 'text' | 'textarea' | 'date' | 'time' | 'number' | 'select' | 'company' | 'building' | 'priority';
export interface Field { key: string; label: string; type?: FieldType; options?: readonly (string | readonly [string, string])[]; required?: boolean; wide?: boolean; placeholder?: string }

export function FieldInput({ f, value, onChange, s }: { f: Field; value: any; onChange: (v: any) => void; s: Snapshot }) {
  const common = { className: 'champ', value: value ?? '', required: f.required, 'aria-label': f.label, placeholder: f.placeholder };
  const select = (opts: readonly (string | readonly [string, string])[], empty?: string) => (
    <select {...common} onChange={(e) => onChange(e.target.value || undefined)}>
      {empty !== undefined && <option value="">{empty}</option>}
      {opts.map((o) => { const [v, l] = typeof o === 'string' ? [o, o] : o; return <option key={v} value={v}>{l}</option>; })}
    </select>);
  if (f.type === 'textarea') return <textarea {...common} rows={3} onChange={(e) => onChange(e.target.value)} />;
  if (f.type === 'select') return select(f.options ?? [], f.required ? undefined : '—');
  if (f.type === 'company') return select(s.companies.map((c) => [c.id, c.name] as const), 'Non renseignée');
  if (f.type === 'priority') return select([['basse', 'Basse'], ['normale', 'Normale'], ['haute', 'Haute'], ['urgente', 'Urgente']]);
  if (f.type === 'number') return <input {...common} type="number" inputMode="decimal" min={0} step="any" onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))} />;
  if (f.type === 'building') return (<>
    <input {...common} list="batiments" autoCapitalize="characters" onChange={(e) => onChange(e.target.value || undefined)} />
    <datalist id="batiments">{s.buildings.map((b) => <option key={b} value={b} />)}</datalist></>);
  return <input {...common} type={f.type ?? 'text'} onChange={(e) => onChange(f.type === 'date' || f.type === 'time' ? e.target.value || undefined : e.target.value)} />;
}

export const Fields = ({ fields, values, set, s }: { fields: Field[]; values: any; set: (k: string, v: any) => void; s: Snapshot }) => (
  <div className="grid grid-cols-2 gap-3">
    {fields.map((f) => <Label key={f.key} label={f.label + (f.required ? ' *' : '')} wide={f.wide || f.type === 'textarea'}><FieldInput f={f} s={s} value={values[f.key]} onChange={(v) => set(f.key, v)} /></Label>)}
  </div>);

export function FormModal({ title, fields, initial, s, onSave, onClose, onDelete, deleteMessage, children }: {
  title: string; fields: Field[]; initial: any; s: Snapshot; onSave: (v: any) => unknown; onClose: () => void; onDelete?: () => unknown; deleteMessage?: string; children?: React.ReactNode;
}) {
  const [v, setV] = useState<any>(initial);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); if (busy) return; setBusy(true);
    // Tous les champs du formulaire sont transmis, y compris ceux vidés par l'utilisateur.
    const out: any = {}; for (const f of fields) { const x = typeof v[f.key] === 'string' ? v[f.key].trim() : v[f.key]; out[f.key] = x === '' && f.type !== 'textarea' && !f.required ? undefined : x ?? (f.type === 'textarea' ? '' : undefined); }
    const missing = fields.find((f) => f.required && (out[f.key] === undefined || out[f.key] === ''));
    const ok = await act(() => { if (missing) throw new Error(`Champ obligatoire : ${missing.label}.`); return onSave(out); }, 'Enregistré');
    setBusy(false); if (ok) onClose();
  };
  const del = async () => {
    if (await confirmAsk('Supprimer ?', deleteMessage ?? 'Cette suppression est définitive.', 'Supprimer', true))
      if (await act(onDelete!, 'Supprimé')) onClose();
  };
  return (
    <Modal title={title} onClose={onClose} footer={
      <div className="flex gap-3">
        {onDelete && <Btn variant="danger" onClick={del}>Supprimer</Btn>}
        <Btn className="flex-1" onClick={onClose}>Annuler</Btn>
        <Btn variant="primary" className="flex-1" type="submit" form="fiche" disabled={busy}>Enregistrer</Btn>
      </div>}>
      <form id="fiche" onSubmit={submit} noValidate><Fields fields={fields} values={v} set={(k, x) => setV((o: any) => ({ ...o, [k]: x }))} s={s} /></form>
      {children}
    </Modal>
  );
}
