import { useState } from 'react';
import { Plus, FileDown, Sparkles, Pencil, Trash2 } from 'lucide-react';
import type { Snapshot } from '../data/snapshot';
import { MEETING_ITEM_TYPES, type Meeting, type MeetingAction, type Task } from '../data/models';
import { create, remove, update } from '../data/repo';
import { db } from '../data/db';
import { extractMeeting, type MeetingDraft } from '../ai/meeting';
import { norm } from '../ai/entities';
import { meetingPDF } from '../exports/pdf';
import { pdfText } from '../services/pdfText';
import { fmt, todayISO } from '../logic/dates';
import { Badge, Btn, Card, Empty, Header, List, Modal, Row, Section, Status } from '../ui/kit';
import { FieldInput, FormModal, type Field } from '../ui/forms';
import { FileButton, LinkedFiles } from '../ui/media';
import { act, confirmAsk, toast } from '../ui/feedback';
import { companyName, meta } from '../ui/shared';
import { go } from '../ui/hooks';
import { Recorder } from '../capture/Recorder';
import { Dictation } from '../capture/Dictation';

const fields: Field[] = [
  { key: 'title', label: 'Objet', required: true, wide: true }, { key: 'date', label: 'Date', type: 'date', required: true },
  { key: 'time', label: 'Heure', type: 'time' }, { key: 'participants', label: 'Participants', type: 'textarea' },
];

export function Meetings({ s }: { s: Snapshot }) {
  const [adding, setAdding] = useState(false);
  const list = [...s.meetings].sort((a, b) => b.date.localeCompare(a.date));
  return (<>
    <Header title="Réunions" actions={<Btn variant="primary" onClick={() => setAdding(true)}><Plus size={18} />Réunion</Btn>} />
    {list.length ? <List>{list.map((m) => <Row key={m.id} href={`#/reunions/${m.id}`} title={m.title} meta={meta(fmt(m.date), m.time, `${s.meetingActions.filter((a) => a.meetingId === m.id).length} point(s) validé(s)`)} />)}</List> : <Empty>Aucune réunion enregistrée.</Empty>}
    {adding && <FormModal title="Nouvelle réunion" s={s} fields={fields} initial={{ date: todayISO(), title: 'Réunion de chantier' }} onClose={() => setAdding(false)}
      onSave={async (v) => { const m = await create<Meeting>('meetings', { ...v, notes: '', report: '' }); go(`reunions/${m.id}`); }} />}
  </>);
}

/** Enregistrement automatique : le texte n'est jamais perdu en changeant d'écran. */
function AutoText({ meeting, field, label, rows, placeholder }: { meeting: Meeting; field: 'notes' | 'report'; label: string; rows: number; placeholder: string }) {
  const [v, setV] = useState(meeting[field]);
  const [last, setLast] = useState(meeting[field]);
  if (meeting[field] !== last) { setLast(meeting[field]); setV(meeting[field]); }
  const save = (x: string) => db.meetings.update(meeting.id, { [field]: x, updatedAt: new Date().toISOString() });
  return (<textarea className="champ" rows={rows} aria-label={label} placeholder={placeholder} value={v} onChange={(e) => { setV(e.target.value); setLast(e.target.value); save(e.target.value); }} />);
}

type Candidate = MeetingDraft & { task: boolean };
function Validation({ s, meeting, initial, onClose }: { s: Snapshot; meeting: Meeting; initial: Candidate[]; onClose: () => void }) {
  const [list, setList] = useState(initial); const [busy, setBusy] = useState(false);
  const patch = (key: string, c: Partial<Candidate>) => setList((l) => l.map((x) => x.key === key ? { ...x, ...c } : x));
  const kept = list.filter((x) => x.include && x.text.trim());
  const save = async () => {
    setBusy(true);
    const ok = await act(() => db.transaction('rw', db.meetingActions, db.tasks, db.logs, async () => {
      for (const d of kept) {
        const task = d.type === 'action' && d.task ? await create<Task>('tasks', { title: d.text.slice(0, 120), description: `Réunion « ${meeting.title} » du ${fmt(meeting.date)} : ${d.text}`, companyId: d.companyId, dueDate: d.dueDate, priority: 'normale', status: 'À faire', meetingId: meeting.id }) : undefined;
        await create<MeetingAction>('meetingActions', { meetingId: meeting.id, type: d.type, text: d.text.trim(), companyId: d.companyId, dueDate: d.dueDate, taskId: task?.id });
      }
    }), `${kept.length} point(s) ajouté(s)`);
    setBusy(false); if (ok) onClose();
  };
  return (<Modal title="Valider les points extraits" onClose={onClose} footer={<div className="flex gap-2"><Btn onClick={onClose}>Annuler</Btn><Btn variant="ok" className="flex-1" disabled={busy || !kept.length} onClick={save}>Confirmer ({kept.length})</Btn></div>}>
    <p className="mb-3 text-sm text-slate-600">Les phrases sont reprises mot pour mot. Le type est proposé à partir de mots-clés : corrigez-le si besoin. Une entreprise n'est proposée que si elle est seule citée dans la phrase.</p>
    <div className="space-y-3">{list.map((d) => (<div key={d.key} data-testid="point" className={`rounded-2xl border bg-white p-3 ${d.include ? 'border-trait' : 'opacity-50'}`}>
      <div className="flex items-center gap-2"><input type="checkbox" className="size-6" aria-label="Conserver ce point" checked={d.include} onChange={(e) => patch(d.key, { include: e.target.checked })} />
        <select className="champ !min-h-10 !py-1 font-bold" aria-label="Type de point" value={d.type} onChange={(e) => patch(d.key, { type: e.target.value as Candidate['type'] })}>{Object.entries(MEETING_ITEM_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
      <textarea className="champ mt-2" rows={2} aria-label="Texte du point" value={d.text} onChange={(e) => patch(d.key, { text: e.target.value })} />
      <div className="mt-2 grid grid-cols-2 gap-2"><FieldInput f={{ key: 'c', label: 'Entreprise', type: 'company' }} s={s} value={d.companyId} onChange={(v) => patch(d.key, { companyId: v })} />
        <FieldInput f={{ key: 'd', label: 'Échéance', type: 'date' }} s={s} value={d.dueDate} onChange={(v) => patch(d.key, { dueDate: v })} /></div>
      {d.warnings.map((w) => <p key={w} className="mt-1 text-sm font-medium text-alerte">⚠ {w}</p>)}
      {d.type === 'action' && <label className="mt-2 flex min-h-10 items-center gap-2 text-sm font-semibold"><input type="checkbox" className="size-5" checked={d.task} onChange={(e) => patch(d.key, { task: e.target.checked })} />Créer aussi une tâche</label>}
    </div>))}</div>
  </Modal>);
}

export function MeetingDetail({ s, id }: { s: Snapshot; id: string }) {
  const [edit, setEdit] = useState(false); const [candidates, setCandidates] = useState<Candidate[]>();
  const m = s.meetings.find((x) => x.id === id);
  if (!m) return <><Header title="Réunion" back="reunions" /><Empty>Réunion introuvable.</Empty></>;
  const items = s.meetingActions.filter((a) => a.meetingId === id);
  const appendNotes = async (t: string) => { const cur = await db.meetings.get(id); await db.meetings.update(id, { notes: cur?.notes ? `${cur.notes}\n${t}` : t, updatedAt: new Date().toISOString() }); };
  const attach = (list: File[]) => act(async () => { for (const f of list) { if (f.size > 40e6) throw new Error('Fichier supérieur à 40 Mo.'); await create('attachments', { name: f.name, mime: f.type || 'application/octet-stream', data: await f.arrayBuffer(), refIds: [id] } as any); } }, 'Fichier ajouté');
  const importPdf = async (list: File[]) => {
    await attach(list);
    await act(async () => { const t = await pdfText(await list[0].arrayBuffer()); if (!t) throw new Error('PDF conservé, mais il ne contient pas de texte (scan) : pas de reconnaissance de caractères.'); await appendNotes(t); toast('Texte du PDF ajouté aux notes'); });
  };
  const extract = () => act(async () => {
    const source = [m.notes, m.report].filter((x) => x.trim()).join('\n');
    if (!source.trim()) throw new Error('Saisissez d\'abord des notes ou un compte rendu.');
    const done = new Set(items.map((a) => norm(a.text).trim()));
    const found = extractMeeting(source, m.date, s.companies).filter((d) => { const k = norm(d.text).trim(); if (done.has(k)) return false; done.add(k); return true; });
    if (!found.length) throw new Error('Aucun nouveau point à extraire.');
    setCandidates(found.map((d) => ({ ...d, task: true })));
  });
  return (<>
    <Header title={m.title} back="reunions" actions={<Btn onClick={() => setEdit(true)}><Pencil size={17} />Modifier</Btn>} />
    <p className="text-sm text-slate-600">{meta(fmt(m.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }), m.time)}{m.participants && <span className="block whitespace-pre-line">Participants : {m.participants}</span>}</p>
    <Section title="Notes"><AutoText meeting={m} field="notes" label="Notes de réunion" rows={7} placeholder={"Une idée par ligne.\nDécision : …\nLe plaquiste doit … avant vendredi\nEn attente de …"} />
      <p className="mt-1 text-xs text-slate-500">Enregistrement automatique.</p><div className="mt-2"><Dictation append={appendNotes} /></div>
      <div className="mt-2 grid grid-cols-2 gap-2"><FileButton label="Importer un PDF" accept="application/pdf,.pdf" onFiles={importPdf} /><FileButton label="Importer un audio" accept="audio/*,.m4a,.mp3,.wav" onFiles={attach} /></div>
      <details className="mt-2"><summary className="min-h-10 cursor-pointer pt-2 text-sm font-semibold text-bleu">Enregistrer un vocal</summary>
        <Recorder onChange={(c) => c && act(() => create('audios', { ...c, transcript: '', refIds: [id] } as any), 'Vocal enregistré')} /></details>
      <p className="mt-1 text-xs text-slate-500">Les fichiers audio sont conservés mais ne sont pas transcrits automatiquement.</p>
      <LinkedFiles refId={id} />
    </Section>
    <Section title="Compte rendu"><AutoText meeting={m} field="report" label="Compte rendu rédigé" rows={5} placeholder="Rédaction du compte rendu diffusable (facultatif)" /></Section>
    <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2"><Btn variant="primary" onClick={extract}><Sparkles size={18} />Extraire les points</Btn><Btn onClick={() => act(() => meetingPDF(m, s), 'PDF généré')}><FileDown size={18} />Exporter en PDF</Btn></div>
    {Object.entries(MEETING_ITEM_TYPES).map(([type, label]) => { const l = items.filter((a) => a.type === type); return l.length === 0 ? null : (
      <Section key={type} title={`${label} (${l.length})`}><div className="space-y-2">{l.map((a) => { const t = s.tasks.find((x) => x.id === a.taskId); return (
        <Card key={a.id} className="flex items-start gap-2 !p-3"><div className="min-w-0 flex-1"><p>{a.text}</p><p className="mt-1 text-[13px] text-slate-500">{meta(companyName(s, a.companyId), a.dueDate && `éch. ${fmt(a.dueDate)}`)}</p>
          {t && <a href={`#/taches/${t.id}`} className="mt-1 inline-flex min-h-8 items-center gap-2 text-sm font-semibold text-bleu">Tâche liée <Status value={t.status} /></a>}{a.type === 'action' && !t && <Badge>Sans tâche</Badge>}</div>
          <button type="button" aria-label="Supprimer le point" className="grid size-10 place-items-center text-red-700" onClick={async () => { if (await confirmAsk('Supprimer ce point ?', t ? 'La tâche liée est conservée.' : 'Suppression définitive.', 'Supprimer', true)) await act(() => remove('meetingActions', a.id), 'Supprimé'); }}><Trash2 size={17} /></button></Card>); })}</div></Section>); })}
    {edit && <FormModal title="Modifier la réunion" s={s} fields={fields} initial={m} onClose={() => setEdit(false)} onSave={(v) => update<Meeting>('meetings', id, v)}
      deleteMessage="La réunion, ses points et ses fichiers seront supprimés. Les tâches créées sont conservées." onDelete={async () => { await remove('meetings', id); go('reunions'); }} />}
    {candidates && <Validation s={s} meeting={m} initial={candidates} onClose={() => setCandidates(undefined)} />}
  </>);
}
