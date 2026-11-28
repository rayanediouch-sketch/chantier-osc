import { useState } from 'react';
import { Search, Settings, AlertTriangle, HardDriveDownload, Pencil } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../data/db';
import type { Snapshot } from '../data/snapshot';
import { dailyTotal, dailyWorkforce, isQualityOpen, isReserveOpen, isTaskLate, isTaskOpen, lookAheadAlerts, PRIORITY_RANK } from '../logic/rules';
import { calendarItems } from '../logic/calendar';
import { addDays, fmt, fmtLong } from '../logic/dates';
import { Card, Empty, List, Modal, Row, Section } from '../ui/kit';
import { ObsRow, ReserveRow, TaskRow } from '../ui/lists';
import { LinkedFiles } from '../ui/media';
import { companyName, meta } from '../ui/shared';
import { useToday } from '../ui/hooks';
import { CalRow } from './Calendar';

const Stat = ({ n, label, href, alert }: { n: number; label: string; href: string; alert?: boolean }) => (
  <a href={href} className="rounded-2xl border border-trait bg-white p-3" data-testid={`stat-${label}`}>
    <div className={`text-3xl font-bold tabular-nums ${n && alert ? 'text-alerte' : 'text-nuit'}`}>{n}</div><div className="text-[13px] leading-tight text-slate-600">{label}</div></a>);

export function useBackupDue() {
  return useLiveQuery(async () => {
    const last = (await db.meta.get('lastBackup'))?.value;
    const newest = await db.logs.orderBy('createdAt').last();
    if (!newest || (last && newest.createdAt <= last)) return { due: false, last };
    const first = await db.logs.orderBy('createdAt').first();
    return { due: Date.now() - new Date(last ?? first!.createdAt).getTime() > (last ? 7 : 1) * 864e5, last };
  });
}

export function Dashboard({ s }: { s: Snapshot }) {
  const today = useToday(); const backup = useBackupDue(); const [capture, setCapture] = useState<string>();
  const openQuality = s.observations.filter((o) => o.kind !== 'reserve' && isQualityOpen(o));
  const openNC = openQuality.filter((o) => s.nonConformities.some((n) => n.observationId === o.id));
  const openRes = s.reservations.filter(isReserveOpen);
  const lateTasks = s.tasks.filter((t) => isTaskLate(t, today));
  const todayItems = calendarItems(s, today, today);
  const interventions = todayItems.filter((i) => i.kind === 'intervention' || i.kind === 'reprise' || i.kind === 'planning').filter((i) => i.status !== 'Réalisé');
  const work = dailyWorkforce(s.workforce, today);
  const urgent = (p: string) => p === 'urgente' || p === 'haute';
  const priorityTasks = s.tasks.filter((t) => isTaskOpen(t) && (isTaskLate(t, today) || urgent(t.priority))).sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9'));
  const priorityQuality = openQuality.filter((o) => urgent(o.priority) || (o.dueDate && o.dueDate <= today));
  const lateRes = openRes.filter((r) => r.dueDate && r.dueDate <= today);
  const alerts = lookAheadAlerts(s.lookAhead, s.tasks, today, addDays(today, 14));
  const soon = s.tasks.filter((t) => isTaskOpen(t) && t.dueDate && t.dueDate >= today && t.dueDate <= addDays(today, 3) && !priorityTasks.includes(t));
  const toVerify = openQuality.filter((o) => (o.status === 'Reprise effectuée' || o.status === 'À vérifier') && !priorityQuality.includes(o));
  const captures = s.logs.filter((l) => l.action === 'saisie').slice(0, 4);
  const sel = captures.find((c) => c.entityId === capture);
  return (<>
    <div className="-mx-4 -mt-4 bg-nuit px-4 pb-5 text-white md:mx-0 md:mt-0 md:rounded-2xl" style={{ paddingTop: 'calc(env(safe-area-inset-top) + 16px)' }}>
      <div className="flex items-start gap-2"><div className="min-w-0 flex-1"><a href="#/reglages" className="flex items-center gap-2 text-2xl font-bold" title="Modifier le nom du chantier"><span className="truncate">{s.project?.name}</span><Pencil size={15} className="shrink-0 opacity-60" /></a>
        <div className="text-sm opacity-80 first-letter:uppercase">{fmtLong(today)}</div></div>
        <a href="#/recherche" aria-label="Recherche globale" className="grid size-11 place-items-center rounded-xl bg-white/12"><Search size={21} /></a>
        <a href="#/reglages" aria-label="Réglages et sauvegarde" className="grid size-11 place-items-center rounded-xl bg-white/12"><Settings size={21} /></a></div>
    </div>
    <div className="mt-3 grid grid-cols-3 gap-2">
      <Stat n={openNC.length} label="Non-conformités ouvertes" href="#/qualite" alert />
      <Stat n={openRes.length} label="Réserves non levées" href="#/reserves" alert />
      <Stat n={lateTasks.length} label="Tâches en retard" href="#/taches" alert />
    </div>
    {backup?.due && <a href="#/reglages" className="mt-3 flex items-center gap-3 rounded-2xl border border-orange-300 bg-orange-50 p-3 text-sm font-semibold text-orange-950"><HardDriveDownload className="shrink-0" />{backup.last ? 'Dernière sauvegarde externe de plus de 7 jours.' : 'Aucune sauvegarde externe.'} Vos données ne sont que sur cet appareil.</a>}
    <div className="md:grid md:grid-cols-2 md:items-start md:gap-5"><div>
      <Section title="Aujourd'hui" action={<a href={`#/calendrier/${today}`} className="py-1 text-sm font-semibold text-bleu">Calendrier</a>}>
        <h3 className="mb-1 text-sm font-semibold">Interventions prévues ({interventions.length})</h3>
        {todayItems.length ? <List>{todayItems.map((i) => <CalRow key={i.id} it={i} s={s} />)}</List> : <Empty>Rien de prévu au calendrier aujourd'hui.</Empty>}
        <a href="#/effectifs" className="mt-2 block rounded-2xl border border-trait bg-white p-3" data-testid="effectifs-jour">
          <div className="flex justify-between font-semibold"><span>Effectifs du jour</span><span className="text-bleu">{work.length ? `${dailyTotal(work)} pers.` : '—'}</span></div>
          <div className="mt-1 text-sm text-slate-600">{work.length ? work.map((r) => `${companyName(s, r.companyId)} : ${r.last.count}`).join(' · ') : 'Aucun relevé aujourd\'hui.'}</div></a>
      </Section>
      <Section title="Actions prioritaires">
        {priorityTasks.length + priorityQuality.length + lateRes.length === 0 ? <Empty>Aucune action urgente ou en retard.</Empty> : <List>
          {priorityQuality.slice(0, 5).map((o) => <ObsRow key={o.id} o={o} s={s} />)}{lateRes.slice(0, 5).map((r) => <ReserveRow key={r.id} r={r} s={s} />)}{priorityTasks.slice(0, 6).map((t) => <TaskRow key={t.id} t={t} s={s} />)}</List>}
      </Section>
    </div><div>
      <Section title="À ne pas oublier">
        {alerts.length + soon.length + toVerify.length === 0 ? <Empty>Rien à signaler pour les prochains jours.</Empty> : <>
          {alerts.map((a) => <a key={a.item.id} href={`#/lookahead/${a.item.id}`} role="alert" className="mb-2 flex gap-3 rounded-2xl border-2 border-alerte bg-orange-50 p-3 text-sm"><AlertTriangle className="shrink-0 text-alerte" />
            <span><b>{a.item.title}</b> ({meta(companyName(s, a.item.companyId), fmt(a.item.startDate))}) non réalisable en l'état.<br />{a.blockers.join(' ; ')}</span></a>)}
          {soon.length + toVerify.length > 0 && <List>{toVerify.slice(0, 4).map((o) => <ObsRow key={o.id} o={o} s={s} />)}{soon.slice(0, 5).map((t) => <TaskRow key={t.id} t={t} s={s} />)}</List>}</>}
      </Section>
      <Section title="Dernières observations" action={<a href="#/qualite" className="py-1 text-sm font-semibold text-bleu">Tout voir</a>}>
        {s.observations.length ? <List>{s.observations.slice(0, 4).map((o) => <ObsRow key={o.id} o={o} s={s} />)}</List> : <Empty>Touchez « + » et dictez votre premier constat.</Empty>}
      </Section>
      <Section title="Dernières saisies">
        {captures.length ? <List>{captures.map((c) => <Row key={c.id} onClick={() => setCapture(c.entityId)} title={<span className="line-clamp-2 font-normal">{c.summary}</span>} meta={new Date(c.createdAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })} />)}</List> : <Empty>Aucune saisie.</Empty>}
      </Section>
    </div></div>
    <Section title="Activité récente">
      {s.logs.length ? <Card><ul className="space-y-1.5 text-sm">{s.logs.filter((l) => l.action !== 'saisie').slice(0, 8).map((l) => <li key={l.id}><span className="text-slate-500">{new Date(l.createdAt).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span> · {l.entity} ({l.action}) {l.summary}</li>)}</ul></Card> : <Empty>Aucune activité.</Empty>}
    </Section>
    {sel && <Modal title="Saisie d'origine" onClose={() => setCapture(undefined)}><Card><p className="whitespace-pre-line">{sel.summary}</p></Card><LinkedFiles refId={sel.entityId} /></Modal>}
  </>);
}
