import { useRef } from 'react';
import { Mic, Keyboard, Camera, ImagePlus, FileUp, ListPlus } from 'lucide-react';
import { Modal } from '../ui/kit';
import type { CaptureStart } from './CaptureFlow';

export function AddMenu({ onStart, onTask, onClose }: { onStart: (c: CaptureStart) => void; onTask: () => void; onClose: () => void }) {
  const camera = useRef<HTMLInputElement>(null), gallery = useRef<HTMLInputElement>(null), doc = useRef<HTMLInputElement>(null);
  const files = (e: React.ChangeEvent<HTMLInputElement>, key: 'photos' | 'files') => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) onStart({ mode: 'photo', [key]: f }); };
  const items = [
    { label: 'Enregistrer un vocal', icon: Mic, color: 'bg-alerte', run: () => onStart({ mode: 'vocal' }) },
    { label: 'Saisir du texte', icon: Keyboard, color: 'bg-bleu', run: () => onStart({ mode: 'texte' }) },
    { label: 'Prendre une photo', icon: Camera, color: 'bg-nuit', run: () => camera.current!.click() },
    { label: 'Importer une photo', icon: ImagePlus, color: 'bg-nuit', run: () => gallery.current!.click() },
    { label: 'Importer un document', icon: FileUp, color: 'bg-nuit', run: () => doc.current!.click() },
    { label: 'Ajouter une tâche manuellement', icon: ListPlus, color: 'bg-ok', run: onTask },
  ];
  return (<Modal title="Ajouter" onClose={onClose}>
    <div className="grid gap-2" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
      {items.map((i) => <button key={i.label} type="button" onClick={i.run} className="flex min-h-16 items-center gap-4 rounded-2xl border border-trait bg-white px-4 text-left text-[17px] font-semibold">
        <span className={`grid size-11 place-items-center rounded-xl text-white ${i.color}`}><i.icon size={22} /></span>{i.label}</button>)}
    </div>
    <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" data-testid="menu-camera" onChange={(e) => files(e, 'photos')} />
    <input ref={gallery} type="file" accept="image/*" multiple className="hidden" data-testid="menu-galerie" onChange={(e) => files(e, 'photos')} />
    <input ref={doc} type="file" multiple accept=".pdf,.doc,.docx,.xls,.xlsx,.txt,application/pdf" className="hidden" data-testid="menu-document" onChange={(e) => files(e, 'files')} />
  </Modal>);
}
