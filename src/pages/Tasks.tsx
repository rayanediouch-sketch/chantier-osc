import { useState } from 'react';
import { Plus, FileDown } from 'lucide-react';
import type { Snapshot } from '../data/snapshot';
import type { Task } from '../data/models';
import { create, remove, update } from '../data/repo';
import { PRIORITY_RANK, isTaskLate, isTaskOpen } from '../logic/rules';
import { addDays, todayISO } from '../logic/dates';
import { tasksCSV } from '../exports/csv';
import { saveFile } from '../exports/download';
import { Btn, Chips, Empty, Header, List } from '../ui/kit';
import { FormModal } from '../ui/forms';
import { taskFields } from '../ui/entities';
import { TaskRow } from '../ui/lists';
import { LinkedFiles } from '../ui/media';
import { go, useToday } from '../ui/hooks';

export const newTask = { status: 'À faire', priority: 'normale', description: '' };
export const saveTask = (v: any) => create<Task>('tasks', v);

export function Tasks({ s, id }: { s: Snapshot; id?: string }) {
  const today = useToday();
  const [view, setView] = useState<'ouvertes' | 'retard' | 'semaine' | 'sansdate' | 'finies'>('ouvertes');
  const [co, setCo] = useState(''); const [adding, setAdding] = useState(false);
  const list = s.tasks.filter((t) => (!co || t.companyId === co) && (
    view === 'ouvertes' ? isTaskOpen(t) : view === 'retard' ? isTaskLate(t, today) : view === 'semaine' ? isTaskOpen(t) && !!t.dueDate && t.dueDate <= addDays(today, 7)
      : view === 'sansdate' ? isTaskOpen(t) && !t.dueDate : !isTaskOpen(t)))
    .sort((a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999') || PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]);
  const current = id ? s.tasks.find((t) => t.id === id) : undefined;
  return (<>
    <Header title="Tâches et pense-bête" actions={<><Btn disabled={!s.tasks.length} onClick={() => saveFile(`taches-${todayISO()}.csv`, tasksCSV(s), 'text/csv')}><FileDown size={18} />CSV</Btn><Btn variant="primary" onClick={() => setAdding(true)}><Plus size={18} />Ajouter</Btn></>} />
    <Chips value={view} onChange={setView} options={[['ouvertes', 'Ouvertes'], ['retard', `En retard (${s.tasks.filter((t) => isTaskLate(t, today)).length})`], ['semaine', '7 jours'], ['sansdate', 'Sans date'], ['finies', 'Terminées']]} />
    <select className="champ mt-2" aria-label="Filtrer par entreprise" value={co} onChange={(e) => setCo(e.target.value)}><option value="">Toutes entreprises</option>{s.companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
    <div className="mt-3">{list.length ? <List>{list.map((t) => <TaskRow key={t.id} t={t} s={s} />)}</List> : <Empty>Aucune tâche ici.</Empty>}</div>
    {adding && <FormModal title="Nouvelle tâche" s={s} fields={taskFields(s)} initial={newTask} onSave={saveTask} onClose={() => setAdding(false)} />}
    {current && <FormModal key={current.id} title="Tâche" s={s} fields={taskFields(s)} initial={current} onClose={() => go('taches')}
      onSave={(v) => update<Task>('tasks', current.id, v)} onDelete={() => remove('tasks', current.id)}><LinkedFiles refId={current.id} /></FormModal>}
  </>);
}
