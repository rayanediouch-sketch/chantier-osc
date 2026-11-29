import { useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { AlertTriangle, Download, FileUp, Plus, Settings2, Trash2 } from 'lucide-react';
import { addTask, clearTask, diffBoards, DOT, planRollover, readBoard, rollover, sameStatus, updateTask, type Board as B, type BoardTask, type DateCell, type TaskFields } from '../excel/board';
import { editBoard, getBoard, hasUnexported, importBoard, markExported, revertBoard } from '../data/boardRepo';
import type { BoardFile } from '../data/models';
import { saveFile } from '../exports/download';
import { isoWeek } from '../logic/dates';
import { Btn, Card, Chips, Empty, Label, Modal } from '../ui/kit';
import { act, confirmAsk, toast } from '../ui/feedback';
import { useToday } from '../ui/hooks';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const BASE_STATUSES = ['À faire', 'En cours', 'Bloqué', 'Terminé'];
const TONE: [string, { pill: string; bar: string }][] = [
  ['Bloqué', { pill: 'bg-red-100 text-red-800 border-red-300', bar: 'border-l-red-500' }],
  ['Retard', { pill: 'bg-red-100 text-red-800 border-red-300', bar: 'border-l-red-500' }],
  ['En cours', { pill: 'bg-amber-100 text-amber-900 border-amber-300', bar: 'border-l-amber-400' }],
  ['À faire', { pill: 'bg-green-50 text-green-800 border-green-300', bar: 'border-l-green-300' }],
  ['Terminé', { pill: 'bg-green-800 text-white border-green-900', bar: 'border-l-green-800' }],
];
const tone = (s: string) => TONE.find(([k]) => sameStatus(k, s))?.[1] ?? { pill: 'bg-slate-100 text-slate-700 border-slate-300', bar: 'border-l-slate-300' };
const short = (d: DateCell) => (d.date ? `${d.date.slice(8, 10)}/${d.date.slice(5, 7)}` : d.text ?? '');
const when = (iso: string) => new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const options = (b: B, current: string) => {
  const list = b.statuses.filter((s) => BASE_STATUSES.some((x) => sameStatus(x, s)));
  return current && !list.includes(current) ? [...list, current] : list;
};

function warning(t: BoardTask, today: string) {
  if (t.start.date && t.end.date && t.end.date < t.start.date) return 'La date de fin est avant la date de début';
  if (t.end.date && t.end.date < today && !sameStatus(t.status, 'Terminé')) return 'Date de fin dépassée';
  return '';
}

function DateInput({ label, value, onChange }: { label: string; value: DateCell; onChange: (v: DateCell) => void }) {
  const [free, setFree] = useState(!!value.text);
  return (<Label label={label}>
    {free ? <input className="champ" aria-label={label} value={value.text ?? ''} placeholder="Ex. à confirmer" onChange={(e) => onChange({ text: e.target.value })} />
      : <input className="champ" type="date" aria-label={label} value={value.date ?? ''} onChange={(e) => onChange(e.target.value ? { date: e.target.value } : {})} />}
    <span className="mt-1 flex gap-4 text-xs font-semibold text-bleu">
      <button type="button" className="min-h-8" onClick={() => { setFree(!free); onChange({}); }}>{free ? 'Choisir une date' : 'Écrire un texte'}</button>
      {(value.date || value.text) && <button type="button" className="min-h-8" onClick={() => onChange({})}>Effacer</button>}
    </span>
  </Label>);
}

function TaskForm({ board, task, week, company, onClose }: { board: B; task?: BoardTask; week?: number; company?: string; onClose: () => void }) {
  const [v, setV] = useState<TaskFields>(task ?? { lot: '', zone: '', task: '', start: {}, end: {}, weeks: board.weeks.map((_, i) => (i === week ? DOT : '')), status: 'À faire', who: '', what: '', when: {} });
  const [who, setWho] = useState(company ?? ''); const [other, setOther] = useState('');
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof TaskFields>(k: K, x: TaskFields[K]) => setV((o) => ({ ...o, [k]: x }));
  const text = (k: 'lot' | 'zone' | 'task' | 'who' | 'what', label: string, wide = false) => <Label label={label} wide={wide}>
    {k === 'task' || k === 'what' ? <textarea className="champ" rows={2} aria-label={label} value={v[k]} onChange={(e) => set(k, e.target.value)} /> : <input className="champ" aria-label={label} value={v[k]} onChange={(e) => set(k, e.target.value)} />}</Label>;
  const save = async () => {
    const name = who === '+' ? other : who;
    if (!task && !name.trim()) return toast("Choisissez l'entreprise.", true);
    if (!v.task.trim() && !v.lot.trim()) return toast('Indiquez au moins le lot ou la tâche.', true);
    if (v.start.date && v.end.date && v.end.date < v.start.date && !(await confirmAsk('Dates à vérifier', 'La fin est avant le début. Enregistrer quand même ?', 'Enregistrer'))) return;
    setBusy(true);
    const ok = await act(() => editBoard((d) => (task ? updateTask(d, task.row, v) : addTask(d, name, v).data)), 'Enregistré dans le tableau');
    setBusy(false);
    if (ok) onClose();
  };
  const del = async () => {
    if (await confirmAsk('Vider cette ligne ?', 'Le contenu de la ligne sera effacé du tableau (la ligne reste, comme « Effacer le contenu » dans Excel).', 'Vider', true)
      && await act(() => editBoard((d) => clearTask(d, task!.row)), 'Ligne vidée')) onClose();
  };
  return (<Modal title={task ? task.company : 'Nouvelle tâche'} onClose={onClose}
    footer={<div className="flex gap-3">{task && <Btn variant="danger" aria-label="Vider la ligne" onClick={del}><Trash2 size={18} /></Btn>}<Btn className="flex-1" onClick={onClose}>Annuler</Btn><Btn variant="primary" className="flex-1" disabled={busy} onClick={save}>Enregistrer</Btn></div>}>
    <div className="grid grid-cols-2 gap-3">
      {!task && <><Label label="Entreprise" wide><select className="champ" aria-label="Entreprise" value={who} onChange={(e) => setWho(e.target.value)}><option value="">Choisir…</option>{board.companies.map((c) => <option key={c} value={c}>{c}</option>)}<option value="+">Autre entreprise…</option></select></Label>
        {who === '+' && <Label label="Nom de la nouvelle entreprise" wide><input className="champ" aria-label="Nom de la nouvelle entreprise" value={other} onChange={(e) => setOther(e.target.value)} /></Label>}</>}
      <div className="col-span-2"><span className="mb-1 block text-[13px] font-semibold text-slate-600">État</span>
        <div className="grid grid-cols-2 gap-2">{options(board, v.status).map((s) => <button key={s} type="button" aria-pressed={v.status === s} onClick={() => set('status', s)} className={`min-h-11 rounded-xl border-2 font-semibold ${v.status === s ? `${tone(s).pill} ring-2 ring-nuit` : 'border-trait bg-white text-slate-500'}`}>{s}</button>)}</div></div>
      <div className="col-span-2"><span className="mb-1 block text-[13px] font-semibold text-slate-600">Semaines prévues</span>
        <div className="grid grid-cols-5 gap-1.5">{board.weeks.map((w, i) => <button key={w.col} type="button" aria-pressed={!!v.weeks[i]} aria-label={w.label} onClick={() => set('weeks', v.weeks.map((m, j) => (j === i ? (m ? '' : DOT) : m)))}
          className={`min-h-14 rounded-xl border text-sm font-bold ${v.weeks[i] ? 'border-bleu bg-bleu text-white' : 'border-trait bg-white text-slate-500'}`}>S{w.num}<span className="block text-[10px] font-medium">{w.range.slice(0, 5)}</span></button>)}</div></div>
      {text('task', 'Tâche', true)}{text('lot', 'Lot')}{text('zone', 'Zone')}
      <DateInput label="Début prévu" value={v.start} onChange={(x) => set('start', x)} /><DateInput label="Fin prévue" value={v.end} onChange={(x) => set('end', x)} />
      <h3 className="col-span-2 mt-2 font-bold text-nuit">Point bloquant</h3>
      {text('who', 'QUI ?')}<DateInput label="QUAND ?" value={v.when} onChange={(x) => set('when', x)} />{text('what', 'QUOI ?', true)}
    </div>
  </Modal>);
}

interface Pending { name: string; data: ArrayBuffer; incoming: B; changes: string[]; lost: string[] }

export function BoardView() {
  const today = useToday();
  const stored = useLiveQuery(async () => ({ file: await getBoard() }), []);
  const parsed = useMemo<{ board?: B; error?: string }>(() => {
    if (!stored?.file) return {};
    try { return { board: readBoard(stored.file.data) }; } catch (e) { return { error: (e as Error).message }; }
  }, [stored?.file]);
  const [week, setWeek] = useState<string>(); const [status, setStatus] = useState('toutes'); const [company, setCompany] = useState('');
  const [edit, setEdit] = useState<number>(); const [adding, setAdding] = useState(false); const [menu, setMenu] = useState(false); const [pending, setPending] = useState<Pending>();
  const input = useRef<HTMLInputElement>(null);
  if (!stored) return null;
  const file: BoardFile | undefined = stored.file; const board = parsed.board;

  const apply = async (p: { name: string; data: ArrayBuffer }) => {
    if (await act(() => importBoard(p.name, p.data), 'Tableau importé')) { setPending(undefined); setWeek(undefined); setStatus('toutes'); setCompany(''); }
  };
  const pick = async (f?: File) => {
    if (!f) return;
    await act(async () => {
      const data = await f.arrayBuffer(); const incoming = readBoard(data);
      if (!incoming.tasks.length) throw new Error('Aucune tâche trouvée dans ce fichier.');
      if (!file || !board) return apply({ name: f.name, data });
      setPending({ name: f.name, data, incoming, changes: diffBoards(board, incoming), lost: hasUnexported(file) ? diffBoards(readBoard(file.original), board) : [] });
    });
    if (input.current) input.current.value = '';
  };
  const exportFile = () => act(async () => {
    const b = await getBoard();
    if (b && await saveFile(b.fileName, b.data, XLSX)) await markExported(b.changedAt);
  });
  const picker = <input ref={input} type="file" className="hidden" data-testid="file-tableau" accept={`.xlsx,${XLSX}`} onChange={(e) => pick(e.target.files?.[0])} />;
  const importModal = pending && file && (<Modal title="Remplacer le tableau ?" onClose={() => setPending(undefined)}
    footer={<div className="flex gap-3"><Btn className="flex-1" onClick={() => setPending(undefined)}>Annuler</Btn><Btn variant={pending.lost.length ? 'danger' : 'primary'} className="flex-1" onClick={() => apply(pending)}>Remplacer</Btn></div>}>
    <p className="text-sm"><b className="break-all">{pending.name}</b> : {pending.incoming.tasks.length} lignes, {pending.incoming.weeks[0]?.label} à {pending.incoming.weeks.at(-1)?.label}.</p>
    {pending.lost.length > 0 && <div role="alert" className="mt-3 rounded-2xl border-2 border-red-300 bg-red-50 p-3 text-sm">
      <p className="font-bold text-red-800">{pending.lost.length} modification(s) faites ici et pas encore exportées. Elles ne sont pas fusionnées : comparez avec la liste ci-dessous avant de remplacer.</p>
      <ul className="mt-2 list-disc space-y-1 pl-5">{pending.lost.map((c, i) => <li key={i}>{c}</li>)}</ul>
      <Btn className="mt-3 w-full" onClick={exportFile}><Download size={18} />Exporter d'abord ma version</Btn></div>}
    <h3 className="mb-1 mt-4 font-bold text-nuit">Différences entre la version affichée et ce fichier ({pending.changes.length})</h3>
    {pending.changes.length ? <ul className="list-disc space-y-1 pl-5 text-sm">{pending.changes.map((c, i) => <li key={i}>{c}</li>)}</ul> : <p className="text-sm text-slate-500">Aucune différence sur les tâches.</p>}
  </Modal>);

  if (!file || !board) return (<>
    {picker}
    <Card className="text-center">
      <p className="font-bold text-nuit">Importez votre tableau de visibilité Excel</p>
      <p className="mt-1 text-sm text-slate-500">Choisissez le fichier .xlsx depuis l'application Fichiers. Il reste sur cet appareil.</p>
      <Btn variant="primary" className="mt-3 w-full" onClick={() => input.current?.click()}><FileUp size={18} />Importer le fichier Excel</Btn>
      {parsed.error && <p role="alert" className="mt-3 text-sm font-semibold text-red-700">{parsed.error}</p>}
    </Card>
  </>);

  const nowIndex = board.weeks.findIndex((w) => w.num === isoWeek(today));
  const selected = week ?? String(nowIndex >= 0 ? nowIndex : 0);
  const index = selected === 'tout' ? undefined : Number(selected);
  const scoped = board.tasks.filter((t) => (index === undefined || t.weeks[index]) && (!company || t.company === company) && (t.task || t.lot || t.zone || t.weeks.some(Boolean)));
  const shown = scoped.filter((t) => status === 'toutes' || (status === 'vide' ? !t.status : sameStatus(t.status, status)));
  const count = (s: string) => scoped.filter((t) => sameStatus(t.status, s)).length;
  const blockedElsewhere = index === undefined ? 0 : board.tasks.filter((t) => sameStatus(t.status, 'Bloqué') && !t.weeks[index] && (!company || t.company === company)).length;
  const dirty = hasUnexported(file);
  const roll = async () => {
    let plan; try { plan = planRollover(board, today); } catch (e) { return toast((e as Error).message, true); }
    const leaving = plan.leaving.length ? `\n\nAttention : ${plan.leaving.length} tâche(s) non terminée(s) n'avaient de point que sur la ${board.weeks[0].label} et n'en auront plus (elles restent dans « Tout »).` : '';
    if (await confirmAsk('Passer à la semaine suivante ?', `Les points glissent d'une colonne vers la gauche.\nColonnes : ${plan.weeks[0].label} à ${plan.weeks.at(-1)!.label} (la dernière est vide, à remplir).\nSemaine actuelle : ${plan.currentWeek}, ${plan.currentRange}.\nEn-tête : ${plan.statusTitle}.${leaving}`, 'Passer')
      && await act(() => editBoard((d) => rollover(d, today)), 'Semaine suivante prête')) { setMenu(false); setWeek('0'); }
  };
  const editing = board.tasks.find((t) => t.row === edit);

  return (<>
    {picker}
    <Card>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1"><p className="font-bold text-nuit">{index === undefined ? 'Toutes les tâches' : `${board.weeks[index].label} · ${board.weeks[index].range}`}</p>
          <p className="truncate text-xs text-slate-500">{file.fileName} · importé le {when(file.importedAt)}</p></div>
        <Btn aria-label="Options du tableau" onClick={() => setMenu(true)}><Settings2 size={18} /></Btn>
      </div>
      <p className={`mt-2 text-sm font-semibold ${dirty ? 'text-alerte' : 'text-slate-500'}`}>{dirty ? 'Modifications pas encore exportées vers SharePoint' : file.changedAt ? 'Dernières modifications exportées (pensez à déposer le fichier sur SharePoint)' : 'Aucune modification depuis l\'import'}</p>
      <div className="mt-2 flex gap-2"><Btn variant={dirty ? 'accent' : 'ghost'} className="flex-1 whitespace-nowrap !px-2" onClick={exportFile}><Download size={18} className="shrink-0" />Exporter Excel</Btn><Btn className="flex-1" onClick={() => input.current?.click()}><FileUp size={18} />Importer</Btn></div>
    </Card>
    <div className="mt-3"><Chips value={selected} onChange={setWeek} options={[...board.weeks.map((w, i) => [String(i), `${i === nowIndex ? '• ' : ''}S${w.num}`] as const), ['tout', 'Tout'] as const]} /></div>
    <div className="mt-2 grid grid-cols-4 gap-1.5">{BASE_STATUSES.map((s) => <button key={s} type="button" aria-pressed={status === s} aria-label={`Filtrer : ${s}`} onClick={() => setStatus(status === s ? 'toutes' : s)}
      className={`rounded-xl border-2 px-1 py-1.5 ${tone(s).pill} ${status === s ? 'ring-2 ring-nuit' : status === 'toutes' ? '' : 'opacity-50'}`}><span className="block text-xl font-bold leading-tight">{count(s)}</span><span className="block text-[11px] font-semibold leading-tight">{s}</span></button>)}</div>
    <div className="mt-2 flex gap-2"><select className="champ min-w-0 flex-1" aria-label="Filtrer par entreprise" value={company} onChange={(e) => setCompany(e.target.value)}><option value="">Toutes les entreprises</option>{board.companies.map((c) => <option key={c} value={c}>{c}</option>)}</select>
      <Btn variant="primary" onClick={() => setAdding(true)}><Plus size={18} />Tâche</Btn></div>
    {blockedElsewhere > 0 && <button type="button" onClick={() => { setWeek('tout'); setStatus('Bloqué'); }} className="mt-3 flex min-h-11 w-full items-center gap-2 rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-left text-sm font-semibold text-red-800"><AlertTriangle size={16} className="shrink-0" />{blockedElsewhere} tâche(s) bloquée(s) sans point sur cette semaine : voir</button>}
    {!shown.length && <div className="mt-4"><Empty>Aucune tâche avec ces filtres.</Empty></div>}
    {board.companies.filter((c) => shown.some((t) => t.company === c)).map((c) => <section key={c} className="mt-4">
      <h2 className="mb-2 flex items-center gap-2 rounded-lg bg-orange-100 px-3 py-1.5 font-bold text-nuit"><span className="min-w-0 flex-1 truncate">{c}</span><span className="text-sm">{shown.filter((t) => t.company === c).length}</span></h2>
      <div className="grid grid-cols-1 gap-2 md:grid-cols-2">{shown.filter((t) => t.company === c).map((t) => {
        const w = warning(t, today); const dates = [short(t.start), short(t.end)];
        return (<div key={t.row} data-testid="tache-tableau" className={`rounded-2xl border border-l-[6px] border-trait bg-white p-3 ${tone(t.status).bar}`}>
          <button type="button" className="block w-full text-left" onClick={() => setEdit(t.row)}>
            <span className="block font-semibold leading-snug break-words">{t.task || t.lot || t.zone || 'Tâche sans libellé'}</span>
            <span className="mt-0.5 block text-[13px] text-slate-500 break-words">{[t.zone, t.task ? t.lot : '', dates.some(Boolean) ? `${dates[0] || '…'} → ${dates[1] || '…'}` : ''].filter(Boolean).join(' · ')}</span>
            {(t.who || t.what || short(t.when)) && <span className="mt-1.5 block rounded-lg bg-slate-100 px-2 py-1 text-[13px] break-words">{[t.who && `Qui : ${t.who}`, t.what, short(t.when) && `Quand : ${short(t.when)}`].filter(Boolean).join(' · ')}</span>}
            {w && <span className="mt-1.5 flex items-center gap-1 text-[13px] font-semibold text-orange-800"><AlertTriangle size={14} />{w}</span>}
          </button>
          <div className="mt-2 flex items-center gap-2">
            <button type="button" onClick={() => setEdit(t.row)} className="flex flex-1 gap-1" aria-label={`Semaines prévues : ${board.weeks.filter((_, i) => t.weeks[i]).map((x) => x.label).join(', ') || 'aucune'}`}>
              {board.weeks.map((x, i) => <span key={x.col} className={`grid h-7 min-w-0 flex-1 place-items-center rounded-md text-[10px] font-bold ${t.weeks[i] ? 'bg-bleu text-white' : 'bg-slate-100 text-slate-400'} ${i === index ? 'ring-1 ring-nuit' : ''}`}>{x.num}</span>)}
            </button>
            <select aria-label={`État : ${t.task || t.lot}`} value={t.status} onChange={(e) => { const s = e.target.value; act(() => editBoard((d) => updateTask(d, t.row, { ...t, status: s })), `État : ${s || 'vide'}`); }}
              className={`min-h-11 w-28 shrink-0 rounded-xl border px-2 text-base font-semibold ${tone(t.status).pill}`}>{!t.status && <option value="">État ?</option>}{options(board, t.status).map((s) => <option key={s} value={s}>{s}</option>)}</select>
          </div>
        </div>);
      })}</div>
    </section>)}
    {editing && <TaskForm key={editing.row} board={board} task={editing} onClose={() => setEdit(undefined)} />}
    {adding && <TaskForm board={board} week={index} company={company} onClose={() => setAdding(false)} />}
    {menu && <Modal title="Options du tableau" onClose={() => setMenu(false)}>
      <Btn className="w-full" onClick={roll}>Passer à la semaine suivante</Btn>
      <p className="mt-1 text-xs text-slate-500">Pour la mise à jour hebdomadaire. À faire une fois par semaine, après vérification de l'aperçu.</p>
      <Btn variant="danger" className="mt-4 w-full" disabled={!file.changedAt} onClick={async () => { if (await confirmAsk('Annuler mes modifications ?', 'Le tableau revient exactement au dernier fichier importé.', 'Revenir au fichier importé', true) && await act(revertBoard, 'Fichier importé restauré')) setMenu(false); }}>Revenir au fichier importé</Btn>
    </Modal>}
    {importModal}
  </>);
}
