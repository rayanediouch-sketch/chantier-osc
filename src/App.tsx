import { useEffect, useState } from 'react';
import { House, ShieldAlert, CalendarDays, Menu, Plus, ClipboardList, ListTodo, Users, Building2, GanttChart, MessagesSquare, Images, Bot, Search, Settings, WifiOff, RefreshCw, Package } from 'lucide-react';
import { go, useOnline, useRoute, useSnapshot } from './ui/hooks';
import { FeedbackHost } from './ui/feedback';
import { Header } from './ui/kit';
import { FormModal } from './ui/forms';
import { taskFields } from './ui/entities';
import { AddMenu } from './capture/AddMenu';
import { CaptureFlow, type CaptureStart } from './capture/CaptureFlow';
import { Dashboard } from './pages/Dashboard';
import { QualityDetail, QualityList } from './pages/Quality';
import { ReserveDetail, ReserveList } from './pages/Reserves';
import { Tasks, newTask, saveTask } from './pages/Tasks';
import { CalendarPage } from './pages/Calendar';
import { Workforce } from './pages/Workforce';
import { Companies, CompanyDetail } from './pages/Companies';
import { LookAhead } from './pages/LookAhead';
import { MaterialPage } from './pages/Material';
import { MeetingDetail, Meetings } from './pages/Meetings';
import { Photos } from './pages/Photos';
import { Assistant } from './pages/Assistant';
import { SearchPage } from './pages/SearchPage';
import { SettingsPage } from './pages/SettingsPage';
import type { Snapshot } from './data/snapshot';

const NAV = [
  ['', 'Accueil', House], ['materiel', 'Matériel', Package], ['qualite', 'Qualité', ShieldAlert], ['reserves', 'Réserves', ClipboardList], ['taches', 'Tâches', ListTodo], ['calendrier', 'Calendrier', CalendarDays],
  ['effectifs', 'Effectifs', Users], ['lookahead', 'Look ahead', GanttChart], ['reunions', 'Réunions', MessagesSquare], ['entreprises', 'Entreprises', Building2], ['photos', 'Photos', Images],
  ['assistant', 'Assistant', Bot], ['recherche', 'Recherche', Search], ['reglages', 'Réglages et sauvegarde', Settings],
] as const;

function More() {
  return (<><Header title="Tous les modules" /><div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
    {NAV.filter(([p]) => !['', 'qualite', 'calendrier'].includes(p)).map(([p, label, Icon]) => <a key={p} href={`#/${p}`} className="flex min-h-24 flex-col justify-between rounded-2xl border border-trait bg-white p-3 font-semibold text-nuit"><Icon className="text-bleu" size={26} />{label}</a>)}
  </div></>);
}

function Page({ s, parts }: { s: Snapshot; parts: string[] }) {
  const [page, id, sub] = parts;
  switch (page) {
    case 'qualite': return id ? <QualityDetail key={id} s={s} id={id} /> : <QualityList s={s} />;
    case 'reserves': return id ? <ReserveDetail key={id} s={s} id={id} /> : <ReserveList s={s} />;
    case 'taches': return <Tasks s={s} id={id} />;
    case 'calendrier': return <CalendarPage s={s} date={id} eventId={sub} />;
    case 'effectifs': return <Workforce s={s} />;
    case 'entreprises': return id ? <CompanyDetail key={id} s={s} id={id} /> : <Companies s={s} />;
    case 'materiel': return <MaterialPage id={id} />;
    case 'lookahead': return <LookAhead s={s} id={id} />;
    case 'reunions': return id ? <MeetingDetail key={id} s={s} id={id} /> : <Meetings s={s} />;
    case 'photos': return <Photos s={s} />;
    case 'assistant': return <Assistant s={s} />;
    case 'recherche': return <SearchPage s={s} />;
    case 'reglages': return <SettingsPage s={s} />;
    case 'plus': return <More />;
    default: return <Dashboard s={s} />;
  }
}

function useUpdate() {
  const [waiting, setWaiting] = useState<ServiceWorker>();
  useEffect(() => {
    const f = (e: Event) => setWaiting((e as CustomEvent<ServiceWorker>).detail);
    addEventListener('sw-update', f); return () => removeEventListener('sw-update', f);
  }, []);
  return waiting && (() => { navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true }); waiting.postMessage('skip-waiting'); });
}

export default function App() {
  const s = useSnapshot(); const parts = useRoute(); const online = useOnline(); const apply = useUpdate();
  const [menu, setMenu] = useState(false); const [capture, setCapture] = useState<CaptureStart>(); const [task, setTask] = useState(false);
  if (!s) return <div className="grid min-h-dvh place-items-center text-slate-500">Ouverture de la base locale…</div>;
  const page = parts[0] ?? '';
  const active = (p: string) => page === p;
  const Tab = ({ p, label, icon: Icon }: { p: string; label: string; icon: typeof House }) => (
    <a href={`#/${p}`} aria-current={active(p) ? 'page' : undefined} className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${active(p) ? 'text-bleu' : 'text-slate-500'}`}><Icon size={23} />{label}</a>);
  return (<>
    <aside className="fixed inset-y-0 left-0 hidden w-60 flex-col overflow-y-auto bg-nuit p-3 text-white md:flex">
      <div className="px-2 py-3 text-lg font-bold">Chantier <span className="text-orange-400">OS</span></div>
      <button type="button" onClick={() => setMenu(true)} className="mb-3 flex min-h-12 items-center justify-center gap-2 rounded-xl bg-alerte font-bold"><Plus size={20} />Ajouter</button>
      <nav>{NAV.map(([p, label, Icon]) => <a key={p} href={`#/${p}`} className={`flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-semibold ${active(p) ? 'bg-bleu' : 'text-blue-100 hover:bg-white/10'}`}><Icon size={19} />{label}</a>)}</nav>
    </aside>
    <main className="md:pl-60">
      {!online && <div className="flex items-center justify-center gap-2 bg-slate-800 px-3 py-1 text-center text-xs font-semibold text-white" style={{ paddingTop: 'calc(env(safe-area-inset-top) + 4px)' }}><WifiOff size={14} />Hors connexion : vos données restent disponibles</div>}
      {apply && <button type="button" onClick={apply} className="flex min-h-11 w-full items-center justify-center gap-2 bg-bleu px-3 text-sm font-bold text-white" style={{ marginTop: 'env(safe-area-inset-top)' }}><RefreshCw size={16} />Nouvelle version disponible : actualiser</button>}
      <div className="mx-auto max-w-5xl px-4 md:!p-6" style={{ paddingTop: page === '' ? 16 : 'calc(env(safe-area-inset-top) + 16px)', paddingBottom: 'calc(env(safe-area-inset-bottom) + 110px)' }}>
        <Page s={s} parts={parts} />
      </div>
    </main>
    <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-trait bg-white md:hidden" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }} aria-label="Navigation principale">
      <Tab p="" label="Accueil" icon={House} /><Tab p="qualite" label="Qualité" icon={ShieldAlert} />
      <div className="flex justify-center"><button type="button" aria-label="Ajouter" onClick={() => setMenu(true)} className="-mt-6 grid size-16 place-items-center rounded-full border-4 border-fond bg-alerte text-white shadow-lg"><Plus size={32} /></button></div>
      <Tab p="calendrier" label="Calendrier" icon={CalendarDays} /><Tab p="plus" label="Plus" icon={Menu} />
    </nav>
    {menu && <AddMenu onClose={() => setMenu(false)} onTask={() => { setMenu(false); setTask(true); }} onStart={(c) => { setMenu(false); setCapture(c); }} />}
    {capture && <CaptureFlow s={s} start={capture} onClose={() => { setCapture(undefined); }} />}
    {task && <FormModal title="Nouvelle tâche" s={s} fields={taskFields(s)} initial={newTask} onSave={async (v) => { await saveTask(v); go('taches'); }} onClose={() => setTask(false)} />}
    <FeedbackHost />
  </>);
}
