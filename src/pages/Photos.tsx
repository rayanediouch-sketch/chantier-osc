import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Camera, ImagePlus } from 'lucide-react';
import { db } from '../data/db';
import type { Snapshot } from '../data/snapshot';
import { Chips, Empty, Header, Section } from '../ui/kit';
import { Compare, FileButton, Thumbs, addPhotos } from '../ui/media';
import { act } from '../ui/feedback';

export function Photos({ s }: { s: Snapshot }) {
  const photos = useLiveQuery(async () => (await db.photos.toArray()).sort((a, b) => b.createdAt.localeCompare(a.createdAt)), []) ?? [];
  const [phase, setPhase] = useState<'all' | 'avant' | 'apres' | 'autre'>('all'); const [co, setCo] = useState(''); const [bat, setBat] = useState(''); const [cmp, setCmp] = useState('');
  const list = photos.filter((p) => (phase === 'all' || p.phase === phase) && (!co || p.companyId === co) && (!bat || p.building === bat));
  const keyOf = (p: (typeof photos)[number]) => p.reservationId ?? p.observationId ?? p.eventId;
  const pairs = [...new Set(photos.map(keyOf).filter(Boolean) as string[])].filter((k) => { const l = photos.filter((p) => keyOf(p) === k); return l.some((p) => p.phase === 'avant') && l.some((p) => p.phase === 'apres'); });
  const label = (k: string) => { const r = s.reservations.find((x) => x.id === k); const o = s.observations.find((x) => x.id === (r?.observationId ?? k)); return r ? `${r.ref} ${o?.title}` : o?.title ?? s.events.find((e) => e.id === k)?.title ?? 'Élément'; };
  const add = (f: File[]) => act(() => addPhotos(f, { phase: 'autre', companyId: co || undefined, building: bat || undefined }), 'Photo ajoutée');
  return (<>
    <Header title="Photos" />
    <div className="grid grid-cols-2 gap-2"><FileButton label="Prendre une photo" icon={<Camera size={18} />} accept="image/*" capture onFiles={add} /><FileButton label="Importer" icon={<ImagePlus size={18} />} accept="image/*" multiple onFiles={add} /></div>
    <div className="mt-3"><Chips value={phase} onChange={setPhase} options={[['all', 'Toutes'], ['avant', 'Avant'], ['apres', 'Après'], ['autre', 'Autres']]} /></div>
    <div className="mt-2 grid grid-cols-2 gap-2">
      <select className="champ" aria-label="Filtrer par entreprise" value={co} onChange={(e) => setCo(e.target.value)}><option value="">Toutes entreprises</option>{s.companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
      <select className="champ" aria-label="Filtrer par bâtiment" value={bat} onChange={(e) => setBat(e.target.value)}><option value="">Tous bâtiments</option>{s.buildings.map((b) => <option key={b}>{b}</option>)}</select>
    </div>
    <div className="mt-3">{list.length ? <Thumbs photos={list} s={s} /> : <Empty>Aucune photo. Touchez une photo pour la légender et la rattacher à une fiche.</Empty>}</div>
    <Section title="Comparaison avant / après">
      {pairs.length ? <><select className="champ" aria-label="Élément à comparer" value={cmp || pairs[0]} onChange={(e) => setCmp(e.target.value)}>{pairs.map((k) => <option key={k} value={k}>{label(k)}</option>)}</select>
        <Compare key={cmp || pairs[0]} photos={photos.filter((p) => keyOf(p) === (pairs.includes(cmp) ? cmp : pairs[0]))} /></>
        : <Empty>Il faut une photo « Avant » et une photo « Après » liées à la même fiche.</Empty>}
    </Section>
  </>);
}
