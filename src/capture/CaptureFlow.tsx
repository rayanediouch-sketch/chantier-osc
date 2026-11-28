/** JE PARLE → L'APPLICATION STRUCTURE → JE VALIDE → ELLE ORGANISE. */
import { useEffect, useState } from 'react';
import { Sparkles, Camera, ImagePlus, FileUp, Plus, FileText, X } from 'lucide-react';
import { rulesEngine } from '../ai/engine';
import { commitDrafts, draftError } from '../ai/commit';
import type { Draft, DraftKind } from '../ai/types';
import type { Snapshot } from '../data/snapshot';
import { compressImage } from '../services/photo';
import { pdfText } from '../services/pdfText';
import { todayISO } from '../logic/dates';
import { useObjectURL } from '../ui/hooks';
import { Btn, Modal } from '../ui/kit';
import { FileButton } from '../ui/media';
import { act, confirmAsk, toast } from '../ui/feedback';
import { Recorder, type Clip } from './Recorder';
import { Dictation } from './Dictation';
import { DraftCard, KINDS } from './DraftCard';

export interface CaptureStart { mode: 'texte' | 'vocal' | 'photo'; photos?: File[]; files?: File[] }
type P = { data: ArrayBuffer; mime: string; caption: string };
type F = { data: ArrayBuffer; mime: string; name: string };

const blank = (kind: DraftKind, title: string): Draft => ({
  key: `m${Math.random().toString(36).slice(2, 8)}`, kind, source: '', title, description: '', obsKind: 'note', eventType: 'intervention',
  priority: 'normale', date: todayISO(), warnings: [],
});

function Thumb({ p, onRemove }: { p: P; onRemove: () => void }) {
  const url = useObjectURL(p.data, p.mime);
  return <div className="relative"><img src={url} alt="" className="size-20 rounded-xl object-cover" /><button type="button" aria-label="Retirer la photo" onClick={onRemove} className="absolute -right-1.5 -top-1.5 grid size-7 place-items-center rounded-full bg-nuit text-white"><X size={15} /></button></div>;
}

/** Brouillon de saisie conservé : un appel ou une fermeture d'iOS ne fait pas perdre le texte. */
const draftStore = { get: () => { try { return localStorage.getItem('saisie-en-cours') ?? ''; } catch { return ''; } }, set: (v: string) => { try { v ? localStorage.setItem('saisie-en-cours', v) : localStorage.removeItem('saisie-en-cours'); } catch { /* facultatif */ } } };

export function CaptureFlow({ s, start, onClose }: { s: Snapshot; start: CaptureStart; onClose: () => void }) {
  const [text, setText] = useState(draftStore.get);
  const [clip, setClip] = useState<Clip>(); const [recording, setRecording] = useState(false);
  const [photos, setPhotos] = useState<P[]>([]); const [files, setFiles] = useState<F[]>([]);
  const [drafts, setDrafts] = useState<Draft[]>(); const [engine, setEngine] = useState('');
  const [open, setOpen] = useState<Set<string>>(new Set()); const [ok, setOk] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  /** Retour au texte sans rien changer : les corrections déjà faites sont conservées. */
  const [back, setBack] = useState(false); const [analyzed, setAnalyzed] = useState('');
  useEffect(() => draftStore.set(text), [text]);
  const append = (t: string) => setText((x) => (x ? `${x.replace(/\s+$/, '')} ${t}` : t));

  const addPhotos = (list: File[]) => act(async () => { for (const f of list) { const c = await compressImage(f); setPhotos((x) => [...x, { ...c, caption: '' }]); } });
  const addFiles = (list: File[]) => act(async () => {
    for (const f of list) {
      if (f.size > 20e6) throw new Error(`« ${f.name} » dépasse 20 Mo.`);
      const data = await f.arrayBuffer(); setFiles((x) => [...x, { data, mime: f.type || 'application/octet-stream', name: f.name }]);
    }
  });
  const importPdfText = (f: F) => act(async () => { const t = await pdfText(f.data); if (!t) throw new Error('Aucun texte dans ce PDF (document scanné ?). La reconnaissance d\'images n\'est pas disponible.'); append(t); });
  useEffect(() => { if (start.photos?.length) addPhotos(start.photos); if (start.files?.length) addFiles(start.files); }, []);

  const hasContent = !!text.trim() || !!clip || photos.length > 0 || files.length > 0;
  const signature = JSON.stringify([text.trim(), photos.length, files.length, !!clip]);
  const analyze = () => act(async () => {
    if (drafts?.length && signature === analyzed) return setBack(false);
    if (drafts && !(await confirmAsk('Relancer l\'analyse ?', 'La saisie a changé : les éléments seront recalculés et vos corrections précédentes remplacées.', 'Relancer'))) return;
    const companies = s.companies.map((c) => ({ id: c.id, name: c.name, aliases: c.aliases }));
    const r = text.trim() ? await rulesEngine.analyze(text.trim(), { today: todayISO(), companies, buildings: s.buildings }) : { drafts: [], engine: 'Aucun texte à analyser' };
    let list = r.drafts;
    // Média sans texte : une note est proposée pour qu'il reste retrouvable.
    if (!list.length) list = [{ ...blank('observation', photos.length ? 'Photo de chantier' : files.length ? `Document : ${files[0].name}` : 'Note vocale'), warnings: ['Sans texte, rien ne peut être extrait automatiquement : donnez un titre et complétez.'] }];
    setDrafts(list); setBack(false); setAnalyzed(signature); setEngine(r.engine); setOk(new Set()); setOpen(new Set(text.trim() ? [] : list.map((d) => d.key)));
  });

  /** Une correction sur le constat se répercute sur les éléments qui lui sont reliés et avaient la même valeur. */
  const change = (key: string, k: string, v: any) => setDrafts((list) => {
    const old = list!.find((d) => d.key === key)!;
    return list!.map((d) => {
      if (d.key === key) return { ...d, [k]: v };
      if (d.linkTo !== key) return d;
      if (['companyId', 'building', 'level', 'room'].includes(k) && (d as any)[k] === (old as any)[k]) return { ...d, [k]: v };
      if (k === 'dueDate' && d.date === old.dueDate) return { ...d, date: v };
      return d;
    });
  });
  const changeKind = (key: string, kind: DraftKind) => {
    setDrafts((list) => list!.map((d) => d.key !== key ? d : {
      ...d, kind, date: d.date ?? (kind === 'evenement' ? d.dueDate : kind === 'tache' ? d.date : todayISO()),
      dueDate: kind === 'tache' ? d.dueDate ?? (d.kind === 'evenement' ? d.date : undefined) : d.dueDate,
    }));
    setOpen((o) => new Set(o).add(key));
  };

  const unchecked = drafts?.filter((d) => d.warnings.length && !ok.has(d.key)).length ?? 0;
  const invalid = drafts?.filter(draftError).length ?? 0;
  const save = async () => {
    if (busy || !drafts?.length) return; setBusy(true);
    const done = await act(async () => {
      const n = await commitDrafts(drafts, text.trim(), { photos, files, audio: clip });
      draftStore.set(''); toast(`${n} élément(s) enregistré(s)`);
      navigator.storage?.persist?.();
    });
    setBusy(false); if (done) onClose();
  };
  const cancel = async () => {
    if (recording || hasContent) { if (!(await confirmAsk('Abandonner la saisie ?', 'Le texte, le vocal et les photos non enregistrés seront perdus.', 'Abandonner', true))) return; }
    draftStore.set(''); onClose();
  };

  if (drafts && !back) return (
    <Modal title="Vérifier avant d'enregistrer" onClose={cancel} footer={<>
      {(invalid > 0 || unchecked > 0) && <p className="mb-2 text-center text-sm font-semibold text-alerte" data-testid="blocage">{invalid > 0 ? `${invalid} élément(s) à compléter. ` : ''}{unchecked > 0 ? `${unchecked} élément(s) avec points à vérifier.` : ''}</p>}
      <div className="flex gap-2"><Btn onClick={cancel}>Annuler</Btn><Btn onClick={() => setBack(true)}>Modifier</Btn>
        <Btn variant="ok" className="flex-1" disabled={busy || invalid > 0 || unchecked > 0 || !drafts.length} onClick={save}>Confirmer et enregistrer</Btn></div></>}>
      <div className="rounded-2xl border border-trait bg-white p-3"><h3 className="text-xs font-bold uppercase text-slate-500">Transcription</h3><p className="mt-1 whitespace-pre-line">{text.trim() || <span className="text-slate-400">Aucun texte</span>}</p></div>
      <div className="mt-2 rounded-2xl bg-nuit p-3 text-white" data-testid="synthese"><h3 className="text-xs font-bold uppercase opacity-70">Synthèse</h3>
        <p className="mt-1 font-semibold">{drafts.length} élément(s) : {Object.entries(KINDS).map(([k, v]) => [drafts.filter((d) => d.kind === k).length, v.label] as const).filter(([n]) => n).map(([n, l]) => `${n} × ${l.toLowerCase()}`).join(', ')}</p>
        <p className="mt-1 text-sm opacity-80">{[photos.length && `${photos.length} photo(s)`, files.length && `${files.length} document(s)`, clip && 'vocal d\'origine'].filter(Boolean).join(' · ')}</p>
        <p className="mt-1 text-xs opacity-70">{engine}. Découpage et classement par règles et mots-clés : ce n'est pas une compréhension du sens. Relisez chaque élément.</p></div>
      <div className="mt-3 space-y-3">{drafts.map((d, i) => <DraftCard key={d.key} d={d} index={i} all={drafts} s={s} editing={open.has(d.key)} checked={ok.has(d.key)}
        onCheck={(v) => setOk((o) => { const n = new Set(o); v ? n.add(d.key) : n.delete(d.key); return n; })}
        onEdit={() => setOpen((o) => { const n = new Set(o); n.has(d.key) ? n.delete(d.key) : n.add(d.key); return n; })}
        onChange={(k, v) => change(d.key, k, v)} onKind={(k) => changeKind(d.key, k)}
        onRemove={() => setDrafts(drafts.filter((x) => x.key !== d.key).map((x) => x.linkTo === d.key ? { ...x, linkTo: undefined } : x))} />)}</div>
      <Btn className="mt-3 w-full" onClick={() => { const d = blank('observation', ''); setDrafts([...drafts, d]); setOpen((o) => new Set(o).add(d.key)); }}><Plus size={18} />Ajouter un élément oublié</Btn>
    </Modal>);

  return (
    <Modal title={start.mode === 'vocal' ? 'Saisie vocale' : 'Nouvelle saisie'} onClose={cancel} footer={<>
      {clip && !text.trim() && <p className="mb-2 text-center text-xs text-slate-600">Sans transcription, le vocal est conservé mais rien n'en est extrait.</p>}
      <Btn variant="primary" className="w-full" disabled={!hasContent || recording} onClick={analyze}><Sparkles size={19} />{recording ? "Arrêtez l'enregistrement pour continuer" : 'Analyser et vérifier'}</Btn></>}>
      {(start.mode === 'vocal' || clip) && <Recorder clip={clip} onChange={setClip} onRecording={setRecording} autoStart={start.mode === 'vocal'} />}
      <label className="mt-3 block"><span className="mb-1 block text-sm font-bold text-nuit">Transcription / texte</span>
        <textarea className="champ" rows={6} autoFocus={start.mode === 'texte'} value={text} onChange={(e) => setText(e.target.value)}
          placeholder="Ex. : J'ai vu trois électriciens au R+1 et j'ai remarqué une fuite dans le local technique. Le plombier doit intervenir demain." /></label>
      <div className="mt-1 rounded-xl bg-blue-50 p-3 text-sm text-blue-950"><b>Le plus fiable sur iPhone :</b> touchez la zone de texte puis le micro 🎤 du clavier. Séparez les sujets par des points.{start.mode === 'vocal' && " Un vocal enregistré ici n'est pas transcrit automatiquement."}</div>
      <div className="mt-2"><Dictation append={append} disabled={recording} /></div>
      <div className="mt-3 flex flex-wrap gap-2">{photos.map((p, i) => <Thumb key={i} p={p} onRemove={() => setPhotos(photos.filter((_, j) => j !== i))} />)}</div>
      {files.map((f, i) => (<div key={i} className="mt-2 flex items-center gap-2 rounded-xl border border-trait bg-white p-2 pl-3"><FileText size={18} className="shrink-0" /><span className="min-w-0 flex-1 truncate text-sm font-semibold">{f.name}</span>
        {/pdf/i.test(f.mime + f.name) && <Btn onClick={() => importPdfText(f)}>Reprendre le texte</Btn>}<button type="button" className="grid size-10 place-items-center" aria-label="Retirer le document" onClick={() => setFiles(files.filter((_, j) => j !== i))}><X size={17} /></button></div>))}
      <div className="mt-3 grid grid-cols-3 gap-2">
        <FileButton label="Photo" icon={<Camera size={18} />} accept="image/*" capture onFiles={addPhotos} />
        <FileButton label="Galerie" icon={<ImagePlus size={18} />} accept="image/*" multiple onFiles={addPhotos} />
        <FileButton label="Document" icon={<FileUp size={18} />} accept=".pdf,.doc,.docx,.xls,.xlsx,.txt,application/pdf" multiple onFiles={addFiles} />
      </div>
      {start.mode !== 'vocal' && !clip && <details className="mt-3"><summary className="min-h-10 cursor-pointer text-sm font-semibold text-bleu">Joindre un vocal</summary><Recorder onChange={setClip} onRecording={setRecording} /></details>}
    </Modal>);
}
