/** Photos (compression, légende, avant/après), audios et documents joints. */
import { useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Camera, ImagePlus, FileText, Trash2, Download } from 'lucide-react';
import { db } from '../data/db';
import { create, remove, update } from '../data/repo';
import type * as M from '../data/models';
import type { Snapshot } from '../data/snapshot';
import { compressImage } from '../services/photo';
import { saveFile } from '../exports/download';
import { fmt, todayISO } from '../logic/dates';
import { useObjectURL } from './hooks';
import { Btn, Modal } from './kit';
import { FormModal, type Field } from './forms';
import { act, confirmAsk } from './feedback';
import { place } from './shared';

export const PHASES = [['avant', 'Avant'], ['apres', 'Après'], ['autre', 'Autre']] as const;

export function FileButton({ label, icon, accept, capture, multiple, onFiles, className = '' }: {
  label: string; icon?: React.ReactNode; accept: string; capture?: boolean; multiple?: boolean; onFiles: (f: File[]) => void; className?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  return (<>
    <Btn className={className} onClick={() => ref.current?.click()}>{icon}{label}</Btn>
    <input ref={ref} type="file" className="hidden" accept={accept} multiple={multiple} data-testid={`file-${label}`} {...(capture ? { capture: 'environment' as const } : {})}
      onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) onFiles(f); }} />
  </>);
}

export function Img({ photo, className }: { photo: M.Photo; className?: string }) {
  const url = useObjectURL(photo.data, photo.mime);
  return <img src={url} alt={photo.caption || 'Photo de chantier'} className={className} />;
}

export function photoFields(s: Snapshot): Field[] {
  return [
    { key: 'caption', label: 'Légende', wide: true },
    { key: 'phase', label: 'Moment', type: 'select', options: PHASES, required: true },
    { key: 'takenAt', label: 'Date', type: 'date', required: true },
    { key: 'companyId', label: 'Entreprise', type: 'company' },
    { key: 'building', label: 'Bâtiment', type: 'building' },
    { key: 'observationId', label: 'Observation liée', type: 'select', wide: true, options: s.observations.map((o) => [o.id, o.title] as const) },
    { key: 'reservationId', label: 'Réserve liée', type: 'select', wide: true, options: s.reservations.map((r) => [r.id, `${r.ref} ${s.observations.find((o) => o.id === r.observationId)?.title ?? ''}`] as const) },
    { key: 'eventId', label: 'Intervention liée', type: 'select', wide: true, options: s.events.map((e) => [e.id, `${fmt(e.date)} ${e.title}`] as const) },
  ];
}

export function PhotoViewer({ photo, s, onClose }: { photo: M.Photo; s: Snapshot; onClose: () => void }) {
  const [edit, setEdit] = useState(false);
  if (edit) return <FormModal title="Modifier la photo" fields={photoFields(s)} initial={photo} s={s} onClose={onClose}
    onSave={(v) => update<M.Photo>('photos', photo.id, v)} onDelete={() => remove('photos', photo.id)} />;
  return (<Modal title={photo.caption || 'Photo'} onClose={onClose} footer={<div className="flex gap-3">
    <Btn className="flex-1" onClick={() => saveFile(`photo-${photo.takenAt}-${photo.id.slice(0, 6)}.jpg`, photo.data, photo.mime)}><Download size={18} />Enregistrer</Btn>
    <Btn variant="primary" className="flex-1" onClick={() => setEdit(true)}>Modifier / lier</Btn></div>}>
    <Img photo={photo} className="mx-auto max-h-[60dvh] rounded-xl" />
    <p className="mt-2 text-sm text-slate-600">{PHASES.find((p) => p[0] === photo.phase)?.[1]} · {fmt(photo.takenAt)} {place(photo)}</p>
  </Modal>);
}

export function Thumbs({ photos, s }: { photos: M.Photo[]; s: Snapshot }) {
  const [open, setOpen] = useState<string>();
  const sel = photos.find((p) => p.id === open);
  return (<>
    <div className="grid grid-cols-3 gap-2 md:grid-cols-5">
      {photos.map((p) => (<button key={p.id} type="button" className="relative overflow-hidden rounded-xl border border-trait bg-white" onClick={() => setOpen(p.id)}>
        <Img photo={p} className="aspect-square w-full object-cover" />
        <span className={`absolute left-1 top-1 rounded-md px-1.5 text-[11px] font-bold text-white ${p.phase === 'apres' ? 'bg-ok' : p.phase === 'avant' ? 'bg-alerte' : 'bg-nuit'}`}>{PHASES.find((x) => x[0] === p.phase)?.[1]}</span>
        {p.caption && <span className="block truncate px-1.5 py-1 text-left text-xs">{p.caption}</span>}
      </button>))}
    </div>
    {sel && <PhotoViewer photo={sel} s={s} onClose={() => setOpen(undefined)} />}
  </>);
}

/** Comparaison visuelle : curseur glissant entre la photo « avant » et la photo « après ». */
export function Compare({ photos }: { photos: M.Photo[] }) {
  const before = photos.filter((p) => p.phase === 'avant'), after = photos.filter((p) => p.phase === 'apres');
  const [a, setA] = useState(''); const [b, setB] = useState(''); const [x, setX] = useState(50);
  const pa = before.find((p) => p.id === a) ?? before[0], pb = after.find((p) => p.id === b) ?? after[after.length - 1];
  if (!pa || !pb) return null;
  const pick = (list: M.Photo[], cur: M.Photo, set: (v: string) => void, label: string) => list.length > 1 &&
    <select className="champ" aria-label={label} value={cur.id} onChange={(e) => set(e.target.value)}>{list.map((p, i) => <option key={p.id} value={p.id}>{label} {i + 1} — {fmt(p.takenAt)} {p.caption}</option>)}</select>;
  return (<div className="mt-3" data-testid="comparaison">
    <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl bg-slate-900">
      <Img photo={pb} className="absolute inset-0 size-full object-contain" />
      <div className="absolute inset-0 bg-slate-900" style={{ clipPath: `inset(0 ${100 - x}% 0 0)` }}><Img photo={pa} className="size-full object-contain" /></div>
      <div className="absolute inset-y-0 w-0.5 bg-white" style={{ left: `${x}%` }} />
      <span className="absolute bottom-2 left-2 rounded bg-alerte px-2 text-xs font-bold text-white">Avant · {fmt(pa.takenAt)}</span>
      <span className="absolute bottom-2 right-2 rounded bg-ok px-2 text-xs font-bold text-white">Après · {fmt(pb.takenAt)}</span>
    </div>
    <input type="range" min={0} max={100} value={x} onChange={(e) => setX(Number(e.target.value))} className="mt-2 h-8 w-full" aria-label="Curseur avant après" />
    <div className="grid gap-2 sm:grid-cols-2">{pick(before, pa, setA, 'Avant')}{pick(after, pb, setB, 'Après')}</div>
  </div>);
}

export async function addPhotos(files: File[], link: Partial<M.Photo>) {
  for (const f of files) {
    const c = await compressImage(f);
    await create<M.Photo>('photos', { ...c, caption: '', takenAt: todayISO(), phase: 'avant', ...link });
  }
}
export function PhotoPanel({ s, link, filter }: { s: Snapshot; link: Partial<M.Photo>; filter: Partial<M.Photo> }) {
  const [key, value] = Object.entries(filter)[0] as ['observationId' | 'reservationId' | 'eventId', string];
  const photos = useLiveQuery(() => db.photos.where(key).equals(value).sortBy('createdAt'), [key, value]) ?? [];
  const add = (phase: M.Photo['phase']) => (f: File[]) => act(() => addPhotos(f, { ...link, ...filter, phase }), 'Photo enregistrée');
  return (<div>
    <div className="mb-3 grid grid-cols-2 gap-2">
      <FileButton label="Photo avant" icon={<Camera size={18} />} accept="image/*" multiple onFiles={add('avant')} />
      <FileButton label="Photo après" icon={<ImagePlus size={18} />} accept="image/*" multiple onFiles={add('apres')} />
    </div>
    <Thumbs photos={photos} s={s} />
    <Compare photos={photos} />
  </div>);
}

function AudioItem({ a, onDelete }: { a: M.AudioRecording; onDelete: () => void }) {
  const url = useObjectURL(a.data, a.mime);
  return (<div className="rounded-xl border border-trait bg-white p-3">
    <div className="flex items-center gap-2"><audio controls src={url} className="h-10 min-w-0 flex-1" />
      <button type="button" aria-label="Supprimer l'audio" className="grid size-11 place-items-center text-red-700" onClick={onDelete}><Trash2 size={18} /></button></div>
    <button type="button" className="mt-1 min-h-9 text-sm font-semibold text-bleu" onClick={() => saveFile(`vocal-${a.createdAt.slice(0, 10)}.${a.mime.includes('mp4') ? 'm4a' : a.mime.includes('webm') ? 'webm' : 'audio'}`, a.data, a.mime)}>Exporter le fichier audio</button>
    {a.transcript && <p className="mt-1 text-sm text-slate-600">{a.transcript}</p>}
  </div>);
}

/** Audios et documents rattachés à une fiche. */
export function LinkedFiles({ refId }: { refId: string }) {
  const data = useLiveQuery(async () => ({ audios: await db.audios.where('refIds').equals(refId).toArray(), files: await db.attachments.where('refIds').equals(refId).toArray() }), [refId]);
  if (!data || (!data.audios.length && !data.files.length)) return null;
  const del = async (t: 'audios' | 'attachments', id: string) => { if (await confirmAsk('Supprimer ce fichier ?', 'Il sera retiré de toutes les fiches liées.', 'Supprimer', true)) await act(() => remove(t, id), 'Supprimé'); };
  return (<div className="mt-3 space-y-2">
    {data.audios.map((a) => <AudioItem key={a.id} a={a} onDelete={() => del('audios', a.id)} />)}
    {data.files.map((f) => (<div key={f.id} className="flex items-center gap-2 rounded-xl border border-trait bg-white p-2 pl-3">
      <FileText size={20} className="shrink-0 text-bleu" />
      <button type="button" className="min-h-11 min-w-0 flex-1 truncate text-left text-sm font-semibold" onClick={() => saveFile(f.name, f.data, f.mime)}>{f.name}</button>
      <button type="button" aria-label="Supprimer le document" className="grid size-11 place-items-center text-red-700" onClick={() => del('attachments', f.id)}><Trash2 size={18} /></button>
    </div>))}
  </div>);
}
