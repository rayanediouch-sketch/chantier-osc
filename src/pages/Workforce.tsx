import { useState } from 'react';
import { Plus, Minus, FileDown, ChevronLeft, ChevronRight } from 'lucide-react';
import type { Snapshot } from '../data/snapshot';
import type { WorkforceEntry } from '../data/models';
import { adjustWorkforce, create, remove, update } from '../data/repo';
import { dailyTotal, dailyWorkforce } from '../logic/rules';
import { addDays, fmt, fmtLong, nowTime, weekStart } from '../logic/dates';
import { workforceCSV } from '../exports/csv';
import { saveFile } from '../exports/download';
import { Btn, Card, Empty, Header, List, Row, Section } from '../ui/kit';
import { FormModal } from '../ui/forms';
import { workforceFields } from '../ui/entities';
import { companyName, meta } from '../ui/shared';
import { useToday } from '../ui/hooks';
import { act } from '../ui/feedback';

export function Workforce({ s }: { s: Snapshot }) {
  const today = useToday();
  const [picked, setPicked] = useState<string>(); const date = picked ?? today;
  const [editing, setEditing] = useState<Partial<WorkforceEntry>>();
  const rows = dailyWorkforce(s.workforce, date);
  const monday = weekStart(date);
  const week = Array.from({ length: 7 }, (_, i) => addDays(monday, i)).map((d) => ({ d, rows: dailyWorkforce(s.workforce, d) }));
  const max = Math.max(1, ...week.map((w) => dailyTotal(w.rows)));
  const weekCompanies = [...new Set(week.flatMap((w) => w.rows.map((r) => r.companyId)))];
  return (<>
    <Header title="Effectifs" actions={<><Btn disabled={!s.workforce.length} onClick={() => saveFile(`effectifs-${today}.csv`, workforceCSV(s), 'text/csv')}><FileDown size={18} />CSV</Btn>
      <Btn variant="primary" onClick={() => setEditing({ date, time: nowTime() })}><Plus size={18} />Relevé</Btn></>} />
    <div className="flex items-center gap-2">
      <Btn aria-label="Jour précédent" onClick={() => setPicked(addDays(date, -1))}><ChevronLeft size={20} /></Btn>
      <input type="date" className="champ flex-1" aria-label="Jour affiché" value={date} onChange={(e) => setPicked(e.target.value || undefined)} />
      <Btn aria-label="Jour suivant" onClick={() => setPicked(addDays(date, 1))}><ChevronRight size={20} /></Btn>
    </div>
    <Card className="mt-3 !bg-nuit text-white"><div className="text-sm opacity-80 first-letter:uppercase">{fmtLong(date)}</div>
      <div className="text-3xl font-bold" data-testid="total-jour">{dailyTotal(rows)} <span className="text-base font-medium">personnes</span></div>
      <p className="mt-1 text-xs opacity-80">Somme du dernier relevé de chaque entreprise ({rows.length}). Les relevés successifs ne sont jamais additionnés.</p></Card>
    <Section title="Comptage rapide">
      {!s.companies.length && <Empty>Ajoutez d'abord vos entreprises dans Plus → Entreprises.</Empty>}
      {s.companies.length > 0 && <Card className="!p-0"><ul className="divide-y divide-trait">{[...s.companies].sort((a, b) => a.name.localeCompare(b.name, 'fr')).map((c) => {
        const n = rows.find((r) => r.companyId === c.id)?.last.count;
        const tap = (delta: 1 | -1) => act(() => adjustWorkforce(c.id, date, delta, nowTime()));
        return (<li key={c.id} className="flex items-center gap-2 px-3 py-2" data-testid={`comptage-${c.name}`}>
          <span className="min-w-0 flex-1 break-words font-semibold text-nuit">{c.name}</span>
          <Btn className="!h-12 !w-12 !px-0" aria-label={`Retirer une personne : ${c.name}`} disabled={!n} onClick={() => tap(-1)}><Minus size={22} /></Btn>
          <output className="w-9 text-center text-2xl font-bold" aria-label={`Effectif ${c.name}`}>{n ?? '–'}</output>
          <Btn variant="primary" className="!h-12 !w-12 !px-0" aria-label={`Ajouter une personne : ${c.name}`} onClick={() => tap(1)}><Plus size={22} /></Btn>
        </li>);
      })}</ul></Card>}
    </Section>
    <Section title="Récapitulatif par entreprise">
      {!rows.length && <Empty>Aucun relevé ce jour.</Empty>}
      <div className="space-y-3">{rows.map((r) => (<div key={r.companyId}>
        <div className="mb-1 flex items-baseline justify-between"><h3 className="font-bold text-nuit">{companyName(s, r.companyId)}</h3><span className="text-sm">Dernier déclaré : <b>{r.last.count}</b>{r.entries.length > 1 && <span className="text-slate-500"> · maximum observé : {r.max}</span>}</span></div>
        <List>{r.entries.map((e) => <Row key={e.id} onClick={() => setEditing(e)} title={`${e.time} — ${e.count} personne${e.count > 1 ? 's' : ''}`} meta={meta(e.location, e.comment)} />)}</List>
      </div>))}</div>
    </Section>
    <Section title="Historique de la semaine">
      <Card><div className="flex h-36 items-end gap-2" role="img" aria-label={week.map((w) => `${fmt(w.d)} : ${dailyTotal(w.rows)}`).join(', ')}>
        {week.map((w) => { const t = dailyTotal(w.rows); return (<button key={w.d} type="button" onClick={() => setPicked(w.d)} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
          <span className="text-xs font-bold">{t || ''}</span><span className={`w-full rounded-t-md ${w.d === date ? 'bg-alerte' : 'bg-bleu'}`} style={{ height: `${(t / max) * 75}%`, minHeight: 2 }} /><span className="text-[11px] text-slate-500">{fmt(w.d, { weekday: 'short' })}</span></button>); })}
      </div></Card>
      {weekCompanies.length > 0 && <div className="mt-2 space-y-2">{weekCompanies.map((id) => (<Card key={id} className="!p-3"><div className="text-sm font-bold">{companyName(s, id)}</div>
        <div className="mt-1 grid grid-cols-7 text-center text-sm">{week.map((w) => <div key={w.d}><div className="text-[11px] text-slate-400">{fmt(w.d, { weekday: 'narrow' })}</div>{w.rows.find((r) => r.companyId === id)?.last.count ?? '–'}</div>)}</div></Card>))}</div>}
    </Section>
    {editing && <FormModal title={editing.id ? 'Corriger le relevé' : 'Nouveau relevé'} s={s} fields={workforceFields} initial={editing} onClose={() => setEditing(undefined)}
      onSave={(v) => { if (v.count < 0 || !Number.isInteger(v.count)) throw new Error('Le nombre de personnes doit être un entier positif.'); return editing.id ? update<WorkforceEntry>('workforce', editing.id, v) : create<WorkforceEntry>('workforce', v); }}
      onDelete={editing.id ? () => remove('workforce', editing.id!) : undefined} />}
  </>);
}
