import { useState } from 'react';
import { Plus, AlertTriangle, CheckCircle2, Trash2 } from 'lucide-react';
import type { Snapshot } from '../data/snapshot';
import { LA_STATUSES, type LookAheadItem, type Prerequisite } from '../data/models';
import { create, remove, uid, update } from '../data/repo';
import { readiness } from '../logic/rules';
import { addDays, fmt, isoWeek, weekStart } from '../logic/dates';
import { Badge, Btn, Chips, Empty, Header, Modal, Status } from '../ui/kit';
import { Fields, type Field } from '../ui/forms';
import { act, confirmAsk } from '../ui/feedback';
import { companyName, meta, place } from '../ui/shared';
import { go, useToday } from '../ui/hooks';
import { BoardView } from './Board';

const fields: Field[] = [
  { key: 'title', label: 'Intervention', required: true, wide: true }, { key: 'companyId', label: 'Entreprise', type: 'company' },
  { key: 'building', label: 'Bâtiment', type: 'building' }, { key: 'zone', label: 'Zone' }, { key: 'responsible', label: 'Responsable' },
  { key: 'startDate', label: 'Début', type: 'date', required: true }, { key: 'endDate', label: 'Fin', type: 'date', required: true },
  { key: 'status', label: 'Statut', type: 'select', options: LA_STATUSES, required: true, wide: true }, { key: 'comment', label: 'Commentaire', type: 'textarea' },
];

function ItemForm({ s, item, onClose }: { s: Snapshot; item?: LookAheadItem; onClose: () => void }) {
  const today = useToday();
  const [v, setV] = useState<any>(item ?? { status: 'Prévu', startDate: today, endDate: today, prerequisites: [], dependsOn: [] });
  const [label, setLabel] = useState('');
  const pre: Prerequisite[] = v.prerequisites; const deps: string[] = v.dependsOn;
  const set = (k: string, x: unknown) => setV((o: any) => ({ ...o, [k]: x }));
  /** Une dépendance circulaire rendrait le planning impossible. */
  const reaches = (from: string, target: string, seen = new Set<string>()): boolean => from === target || (!seen.has(from) && !!seen.add(from) && (s.lookAhead.find((l) => l.id === from)?.dependsOn ?? []).some((d) => reaches(d, target, seen)));
  const candidates = s.lookAhead.filter((l) => l.id !== item?.id && (!item || !reaches(l.id, item.id)));
  const save = async () => {
    const all = label.trim() ? [...pre, { id: uid(), label: label.trim(), done: false }] : pre;
    const data: any = { ...v, prerequisites: all };
    for (const f of fields) data[f.key] = v[f.key] || undefined;
    if (!data.title?.trim() || !data.startDate || !data.endDate) return act(() => { throw new Error('Intervention, début et fin sont obligatoires.'); });
    if (data.endDate < data.startDate) return act(() => { throw new Error('La fin précède le début.'); });
    const check = readiness({ ...data, id: item?.id ?? 'nouveau' }, s.lookAhead, s.tasks);
    if (!check.ready && (data.status === 'En cours' || data.status === 'Terminé') && data.status !== item?.status
      && !(await confirmAsk('Prérequis non validés', `${check.blockers.join('\n')}\n\nDéclarer malgré tout « ${data.status} » ?`, 'Déclarer quand même', true))) return;
    if (await act(() => item ? update<LookAheadItem>('lookAhead', item.id, data) : create<LookAheadItem>('lookAhead', data), 'Enregistré')) onClose();
  };
  const del = async () => { if (await confirmAsk('Supprimer ?', 'Cette ligne de planning sera supprimée.', 'Supprimer', true)) if (await act(() => remove('lookAhead', item!.id), 'Supprimé')) onClose(); };
  return (<Modal title={item ? 'Ligne de planning' : 'Nouvelle intervention planifiée'} onClose={onClose}
    footer={<div className="flex gap-3">{item && <Btn variant="danger" onClick={del}>Supprimer</Btn>}<Btn className="flex-1" onClick={onClose}>Annuler</Btn><Btn variant="primary" className="flex-1" onClick={save}>Enregistrer</Btn></div>}>
    <Fields fields={fields} values={v} set={set} s={s} />
    <h3 className="mb-1 mt-5 font-bold text-nuit">Prérequis</h3>
    <p className="mb-2 text-xs text-slate-500">Liez un prérequis à une tâche : il ne sera validé que lorsque la tâche sera « Terminé ».</p>
    <div className="space-y-2">{pre.map((p, i) => {
      const t = s.tasks.find((x) => x.id === p.taskId); const patch = (c: Partial<Prerequisite>) => set('prerequisites', pre.map((x, j) => j === i ? { ...x, ...c } : x));
      return (<div key={p.id} className="rounded-xl border border-trait bg-white p-2">
        <div className="flex items-center gap-2"><input type="checkbox" className="size-6 shrink-0" aria-label={`Prérequis réalisé : ${p.label}`} checked={t ? t.status === 'Terminé' : p.done} disabled={!!t} onChange={(e) => patch({ done: e.target.checked })} />
          <input className="champ" value={p.label} aria-label="Libellé du prérequis" onChange={(e) => patch({ label: e.target.value })} />
          <button type="button" className="grid size-11 shrink-0 place-items-center text-red-700" aria-label="Retirer le prérequis" onClick={() => set('prerequisites', pre.filter((_, j) => j !== i))}><Trash2 size={18} /></button></div>
        <select className="champ mt-2" aria-label="Tâche liée au prérequis" value={p.taskId ?? ''} onChange={(e) => patch({ taskId: e.target.value || undefined })}><option value="">Validation manuelle</option>{s.tasks.map((x) => <option key={x.id} value={x.id}>{x.title} ({x.status})</option>)}</select>
      </div>);
    })}</div>
    <div className="mt-2 flex gap-2"><input className="champ" placeholder="Ex. alimentation provisoire posée" aria-label="Nouveau prérequis" value={label} onChange={(e) => setLabel(e.target.value)} />
      <Btn disabled={!label.trim()} onClick={() => { set('prerequisites', [...pre, { id: uid(), label: label.trim(), done: false }]); setLabel(''); }}>Ajouter</Btn></div>
    <h3 className="mb-2 mt-5 font-bold text-nuit">Dépend de</h3>
    {!candidates.length && <p className="text-sm text-slate-500">Aucune autre ligne de planning disponible.</p>}
    <div className="space-y-1">{candidates.map((l) => <label key={l.id} className="flex min-h-11 items-center gap-3 rounded-xl border border-trait bg-white px-3 py-2 text-sm">
      <input type="checkbox" className="size-5 shrink-0" checked={deps.includes(l.id)} onChange={(e) => set('dependsOn', e.target.checked ? [...deps, l.id] : deps.filter((d) => d !== l.id))} />{l.title} — {companyName(s, l.companyId)} ({fmt(l.startDate)} → {fmt(l.endDate)})</label>)}</div>
  </Modal>);
}

let lastTab: 'tableau' | 'interventions' = 'tableau';

export function LookAhead({ s, id }: { s: Snapshot; id?: string }) {
  const today = useToday();
  const [tab, setTab] = useState<'tableau' | 'interventions'>(() => (id ? 'interventions' : lastTab));
  const [weeks, setWeeks] = useState<'3' | '6' | '12'>('3'); const [group, setGroup] = useState<'semaine' | 'entreprise'>('semaine'); const [adding, setAdding] = useState(false);
  const start = weekStart(today); const end = addDays(start, Number(weeks) * 7 - 1);
  const visible = s.lookAhead.filter((l) => l.startDate <= end && (l.endDate >= start || l.status !== 'Terminé')).sort((a, b) => a.startDate.localeCompare(b.startDate));
  const overdue = visible.filter((l) => l.endDate < start);
  const card = (l: LookAheadItem) => {
    const r = readiness(l, s.lookAhead, s.tasks);
    return (<button key={l.id} type="button" onClick={() => go(`lookahead/${l.id}`)} className={`block w-full rounded-2xl border bg-white p-3 text-left ${!r.ready && l.status !== 'Terminé' ? 'border-2 border-alerte' : 'border-trait'}`}>
      <div className="flex items-start justify-between gap-2"><span className="font-semibold">{l.title}</span><Status value={l.status} /></div>
      <div className="mt-0.5 text-[13px] text-slate-500">{meta(companyName(s, l.companyId), place(l), `${fmt(l.startDate)} → ${fmt(l.endDate)}`, l.responsible)}</div>
      {l.comment && <div className="mt-1 text-sm">{l.comment}</div>}
      {l.status !== 'Terminé' && (!r.ready ? <div role="alert" className="mt-2 rounded-xl bg-orange-50 p-2 text-sm font-semibold text-orange-900"><span className="flex items-center gap-1.5"><AlertTriangle size={16} />Non réalisable en l'état</span><ul className="mt-1 list-disc pl-6 font-medium">{r.blockers.map((b) => <li key={b}>{b}</li>)}</ul></div>
        : l.prerequisites.length + l.dependsOn.length > 0 ? <div className="mt-2 flex items-center gap-1.5 text-sm font-semibold text-ok"><CheckCircle2 size={16} />Prérequis déclarés validés</div>
        : <div className="mt-2"><Badge>Aucun prérequis déclaré</Badge></div>)}
    </button>);
  };
  const current = id ? s.lookAhead.find((l) => l.id === id) : undefined;
  const shownTab = id ? 'interventions' : tab;
  const choose = (t: 'tableau' | 'interventions') => { lastTab = t; setTab(t); };
  return (<>
    <Header title="Look ahead" actions={shownTab === 'interventions' && <Btn variant="primary" onClick={() => setAdding(true)}><Plus size={18} />Planifier</Btn>} />
    <div className="mb-3 grid grid-cols-2 gap-1 rounded-2xl bg-slate-200 p-1" role="tablist">{([['tableau', 'Tableau Excel'], ['interventions', 'Interventions']] as const).map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={shownTab === k} onClick={() => { choose(k); if (id) go('lookahead'); }} className={`min-h-11 rounded-xl text-sm font-bold ${shownTab === k ? 'bg-white text-nuit shadow-sm' : 'text-slate-600'}`}>{l}</button>)}</div>
    {shownTab === 'tableau' ? <BoardView /> : <>
    <Chips value={weeks} onChange={setWeeks} options={[['3', '3 semaines'], ['6', '6 semaines'], ['12', '12 semaines']]} />
    <div className="mt-2"><Chips value={group} onChange={setGroup} options={[['semaine', 'Par semaine'], ['entreprise', 'Par entreprise']]} /></div>
    {!visible.length && <div className="mt-4"><Empty>Aucune intervention planifiée sur la période.</Empty></div>}
    {group === 'semaine' ? <>
      {overdue.length > 0 && <div className="mt-4"><h2 className="mb-2 font-bold text-red-700">Dates dépassées, non terminées</h2><div className="space-y-2">{overdue.map(card)}</div></div>}
      {visible.length > 0 && Array.from({ length: Number(weeks) }, (_, i) => addDays(start, i * 7)).map((w) => { const items = visible.filter((l) => l.startDate <= addDays(w, 6) && l.endDate >= w); return (
        <div key={w} className="mt-4"><h2 className="mb-2 text-sm font-bold text-nuit">Semaine {isoWeek(w)} <span className="font-normal text-slate-500">· {fmt(w, { day: 'numeric', month: 'short' })} – {fmt(addDays(w, 6), { day: 'numeric', month: 'short' })}</span></h2>
          {items.length ? <div className="space-y-2">{items.map(card)}</div> : <p className="text-sm text-slate-400">Rien de planifié</p>}</div>); })}
    </> : [...new Set(visible.map((l) => l.companyId ?? ''))].map((c) => <div key={c} className="mt-4"><h2 className="mb-2 font-bold text-nuit">{companyName(s, c) ?? 'Entreprise non renseignée'}</h2><div className="space-y-2">{visible.filter((l) => (l.companyId ?? '') === c).map(card)}</div></div>)}
    {adding && <ItemForm s={s} onClose={() => setAdding(false)} />}
    </>}
    {current && <ItemForm key={current.id} s={s} item={current} onClose={() => { choose('interventions'); go('lookahead'); }} />}
  </>);
}
