import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, AlertTriangle } from 'lucide-react';
import type { Snapshot } from '../data/snapshot';
import type { CalendarEvent } from '../data/models';
import { create, remove, update } from '../data/repo';
import { calendarItems, type CalItem } from '../logic/calendar';
import { addDays, fmt, fmtLong, fromISO, isoWeek, toISO, weekStart } from '../logic/dates';
import { Badge, Btn, Chips, Empty, Header, List, Row, Status } from '../ui/kit';
import { FormModal } from '../ui/forms';
import { eventFields } from '../ui/entities';
import { LinkedFiles, PhotoPanel } from '../ui/media';
import { companyName, meta } from '../ui/shared';
import { go, useToday } from '../ui/hooks';

const DOT: Record<string, string> = { intervention: 'bg-bleu', reprise: 'bg-alerte', levee: 'bg-ok', reunion: 'bg-violet-600', echeance: 'bg-red-600', tache: 'bg-amber-500', planning: 'bg-slate-500', autre: 'bg-slate-400' };

export function CalRow({ it, s, onOpen }: { it: CalItem; s: Snapshot; onOpen?: (id: string) => void }) {
  return <Row left={<span className={`h-10 w-1.5 shrink-0 rounded-full ${DOT[it.kind]}`} />} title={it.title}
    href={it.eventId && !onOpen ? `#/calendrier/${it.date}/${it.eventId}` : it.href} onClick={it.eventId && onOpen ? () => onOpen(it.eventId!) : undefined}
    meta={meta(it.time, it.label, companyName(s, it.companyId))}
    badges={(it.warning || (it.status && it.status !== 'Prévu')) ? <>{it.status && it.status !== 'Prévu' && <Status value={it.status} />}
      {it.warning && <span className="flex items-start gap-1 text-xs font-semibold text-alerte"><AlertTriangle size={14} className="shrink-0" />Non réalisable en l'état — {it.warning}</span>}</> : undefined} />;
}

export function CalendarPage({ s, date, eventId }: { s: Snapshot; date?: string; eventId?: string }) {
  const today = useToday();
  const sel = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : today;
  const [view, setView] = useState<'jour' | 'semaine' | 'mois'>(() => { try { return (sessionStorage.getItem('calView') as any) || 'semaine'; } catch { return 'semaine'; } });
  useEffect(() => { try { sessionStorage.setItem('calView', view); } catch { /* préférence facultative */ } }, [view]);
  const [adding, setAdding] = useState(false);
  const d = fromISO(sel);
  const monthStart = toISO(new Date(d.getFullYear(), d.getMonth(), 1, 12));
  const from = view === 'jour' ? sel : view === 'semaine' ? weekStart(sel) : weekStart(monthStart);
  const to = view === 'jour' ? sel : view === 'semaine' ? addDays(from, 6) : addDays(from, 41);
  const items = calendarItems(s, from, to);
  const move = (dir: number) => {
    if (view === 'mois') go(`calendrier/${toISO(new Date(d.getFullYear(), d.getMonth() + dir, 1, 12))}`);
    else go(`calendrier/${addDays(sel, dir * (view === 'jour' ? 1 : 7))}`);
  };
  const open = (id: string) => go(`calendrier/${s.events.find((e) => e.id === id)?.date ?? sel}/${id}`);
  const current = eventId ? s.events.find((e) => e.id === eventId) : undefined;
  const checkPeriod = (v: { date: string; endDate?: string }) => { if (v.endDate && v.endDate < v.date) throw new Error('La fin précède le début.'); };
  const dayList = (day: string, hideEmpty = false) => {
    const l = items.filter((i) => i.date === day);
    if (!l.length && hideEmpty) return null;
    return (<div key={day} className="mt-3">
      <h2 className={`mb-1 text-sm font-bold first-letter:uppercase ${day === today ? 'text-alerte' : 'text-nuit'}`}>{fmt(day, { weekday: 'long', day: 'numeric', month: 'long' })}{day === today && " · aujourd'hui"}</h2>
      {l.length ? <List>{l.map((i) => <CalRow key={i.id} it={i} s={s} onOpen={open} />)}</List> : <p className="rounded-xl border border-dashed border-slate-300 px-3 py-2 text-sm text-slate-400">Rien de prévu</p>}
    </div>);
  };
  const title = view === 'jour' ? fmtLong(sel) : view === 'semaine' ? `Semaine ${isoWeek(from)} · ${fmt(from, { day: 'numeric', month: 'short' })} – ${fmt(to, { day: 'numeric', month: 'short' })}` : fmt(sel, { month: 'long', year: 'numeric' });
  return (<>
    <Header title="Calendrier" actions={<Btn variant="primary" onClick={() => setAdding(true)}><Plus size={18} />Événement</Btn>} />
    <Chips value={view} onChange={setView} options={[['jour', 'Jour'], ['semaine', 'Semaine'], ['mois', 'Mois']]} />
    <div className="mt-2 flex items-center gap-2">
      <Btn aria-label="Période précédente" onClick={() => move(-1)}><ChevronLeft size={20} /></Btn>
      <div className="min-w-0 flex-1 text-center text-sm font-bold first-letter:uppercase">{title}</div>
      <Btn aria-label="Période suivante" onClick={() => move(1)}><ChevronRight size={20} /></Btn>
    </div>
    <div className="mt-2 flex gap-2"><Btn onClick={() => go(`calendrier/${today}`)}>Aujourd'hui</Btn><input type="date" className="champ flex-1" aria-label="Aller à la date" value={sel} onChange={(e) => e.target.value && go(`calendrier/${e.target.value}`)} /></div>
    {view === 'jour' && dayList(sel)}
    {view === 'semaine' && Array.from({ length: 7 }, (_, i) => dayList(addDays(from, i), i > 4))}
    {view === 'mois' && (<>
      <div className="mt-3 grid grid-cols-7 gap-1 text-center text-xs font-bold text-slate-500">{['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((x, i) => <div key={i}>{x}</div>)}</div>
      <div className="mt-1 grid grid-cols-7 gap-1">{Array.from({ length: 42 }, (_, i) => addDays(from, i)).map((day) => {
        const l = items.filter((x) => x.date === day);
        return (<button key={day} type="button" onClick={() => go(`calendrier/${day}`)} aria-label={`${fmtLong(day)}, ${l.length} élément(s)`}
          className={`flex min-h-12 flex-col items-center rounded-lg border p-1 text-sm md:min-h-20 ${day === sel ? 'border-nuit bg-blue-50 border-2' : 'border-trait bg-white'} ${fromISO(day).getMonth() !== d.getMonth() ? 'opacity-40' : ''}`}>
          <span className={day === today ? 'grid size-6 place-items-center rounded-full bg-alerte font-bold text-white' : ''}>{Number(day.slice(8))}</span>
          <span className="mt-auto flex flex-wrap justify-center gap-0.5">{l.slice(0, 4).map((x) => <span key={x.id} className={`size-1.5 rounded-full ${DOT[x.kind]}`} />)}{l.length > 4 && <span className="text-[10px]">+{l.length - 4}</span>}</span>
        </button>);
      })}</div>
      {dayList(sel)}
    </>)}
    {view !== 'mois' && !items.length && <div className="mt-3"><Empty>Aucun élément sur la période.</Empty></div>}
    <div className="mt-4 flex flex-wrap gap-2 text-xs">{[['intervention', 'Intervention'], ['reprise', 'Reprise'], ['levee', 'Levée'], ['reunion', 'Réunion'], ['echeance', 'Échéance'], ['tache', 'Tâche'], ['planning', 'Planning']].map(([k, l]) => <Badge key={k}><span className={`mr-1 inline-block size-2 rounded-full ${DOT[k]}`} />{l}</Badge>)}</div>
    {adding && <FormModal title="Nouvel événement" s={s} fields={eventFields(s)} initial={{ type: 'intervention', status: 'Prévu', date: sel }} onClose={() => setAdding(false)}
      onSave={async (v) => { checkPeriod(v); await create<CalendarEvent>('events', v); go(`calendrier/${v.date}`); }} />}
    {current && <><FormModal key={current.id} title="Événement" s={s} fields={eventFields(s)} initial={current} onClose={() => go(`calendrier/${sel}`)}
      onSave={(v) => { checkPeriod(v); return update<CalendarEvent>('events', current.id, v); }} onDelete={() => remove('events', current.id)}>
      <h3 className="mb-2 mt-5 font-bold text-nuit">Photos et fichiers</h3>
      <PhotoPanel s={s} link={{ companyId: current.companyId, building: current.building }} filter={{ eventId: current.id }} /><LinkedFiles refId={current.id} />
    </FormModal></>}
  </>);
}
