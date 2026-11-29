import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { AlertTriangle, ArrowDownToLine, ArrowUpFromLine, Camera, ClipboardPaste, FileUp, Plus, Trash2 } from 'lucide-react';
import { db } from '../data/db';
import { SLIP_KINDS, type Material, type Slip, type SlipKind } from '../data/models';
import { parseSlip, norm, type ReadSlip } from '../material/parse';
import { stockOf } from '../material/stock';
import { checkSlip, deleteMaterial, deleteSlip, sameNumber, saveMaterial, saveSlip, type DraftLine, type ScanFile } from '../material/repo';
import { readSlipFile } from '../material/ocr';
import { compressImage } from '../services/photo';
import { fmt } from '../logic/dates';
import { Badge, Btn, Card, Chips, Empty, Header, Label, List, Modal, Row } from '../ui/kit';
import { FileButton, LinkedFiles } from '../ui/media';
import { act, confirmAsk, toast } from '../ui/feedback';
import { useObjectURL, useToday } from '../ui/hooks';

interface FormLine { key: number; choice: string; newName: string; qty: string; read?: string; doubt?: string; suggestions: string[]; remember: boolean }
interface Form { id?: string; kind: SlipKind | ''; number: string; date: string; party: string; lines: FormLine[]; source: Slip['source']; scan?: ScanFile; readText?: string; confidence?: number; flags: string[] }
const NEW = '+';
let seq = 0;
const emptyLine = (): FormLine => ({ key: ++seq, choice: '', newName: '', qty: '', suggestions: [], remember: false });

function fromReading(read: ReadSlip, today: string, base: Pick<Form, 'source' | 'scan' | 'readText' | 'confidence'>): Form {
  const flags: string[] = [];
  if (!read.kind) flags.push('Type de bon non reconnu : choisissez livraison ou retour.');
  if (!read.number) flags.push('Numéro non lu : à saisir.');
  if (!read.date) flags.push("Date non lue : la date du jour est proposée, vérifiez-la.");
  if (!read.lines.length) flags.push("Aucune ligne de matériel reconnue : ajoutez-les à la main.");
  return { ...base, kind: read.kind ?? '', number: read.number ?? '', date: read.date ?? today, party: '', flags,
    lines: read.lines.length ? read.lines.map((l) => ({ ...emptyLine(), choice: l.materialId ?? '', newName: l.label, qty: l.qty === undefined ? '' : String(l.qty), read: l.label, doubt: l.doubt, suggestions: l.suggestions, remember: true })) : [emptyLine()] };
}

function ScanPreview({ scan }: { scan: ScanFile }) {
  const url = useObjectURL(scan.data, scan.mime);
  return scan.mime.startsWith('image/')
    ? <a href={url} target="_blank" rel="noreferrer" className="block"><img src={url} alt="Bon scanné" className="max-h-64 w-full rounded-xl border border-trait bg-white object-contain" /></a>
    : <a href={url} target="_blank" rel="noreferrer" className="block rounded-xl border border-trait bg-white p-3 text-sm font-semibold text-bleu">Ouvrir le PDF : {scan.name}</a>;
}

function SlipForm({ initial, materials, slips, onClose }: { initial: Form; materials: Material[]; slips: Slip[]; onClose: () => void }) {
  const [f, setF] = useState(initial); const [checked, setChecked] = useState(false); const [busy, setBusy] = useState(false);
  const assisted = !!f.readText;
  const set = (x: Partial<Form>) => setF((o) => ({ ...o, ...x }));
  const line = (key: number, x: Partial<FormLine>) => { setChecked(false); setF((o) => ({ ...o, lines: o.lines.map((l) => (l.key === key ? { ...l, ...x } : l)) })); };
  const sorted = [...materials].sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  const parties = [...new Set(slips.map((s) => s.party))];
  const byId = new Map(materials.map((m) => [m.id, m]));
  const dirty = () => JSON.stringify(f) !== JSON.stringify(initial) || assisted;
  const close = async () => { if (!dirty() || await confirmAsk('Abandonner ce bon ?', "Rien n'a été enregistré.", 'Abandonner', true)) onClose(); };
  const validate = async () => {
    const draft = { kind: f.kind as SlipKind, number: f.number, date: f.date, party: f.party, source: f.source,
      lines: f.lines.map((l): DraftLine => ({ materialId: l.choice === NEW ? '' : l.choice, newName: l.choice === NEW ? l.newName : undefined, qty: /^\d+$/.test(l.qty.trim()) ? Number(l.qty) : NaN, read: l.read, remember: l.remember })) };
    try { checkSlip(draft); } catch (e) { return toast((e as Error).message, true); }
    if (assisted && !checked) return toast('Cochez « J’ai comparé avec le bon » avant de valider.', true);
    const warnings: string[] = [];
    const twins = sameNumber(slips, draft, f.id);
    if (twins.length) warnings.push(`Un ${draft.kind === 'entree' ? 'bon de livraison' : 'bon de retour'} n° ${f.number.trim()} existe déjà (${twins.map((s) => fmt(s.date)).join(', ')}). Risque de double saisie.`);
    const others = slips.filter((s) => s.id !== f.id);
    for (const id of new Set(draft.lines.map((l) => l.materialId).filter(Boolean))) {
      const m = byId.get(id)!; const lines = draft.lines.filter((l) => l.materialId === id).map((l) => ({ materialId: id, qty: l.qty }));
      const after = stockOf(m, [...others, { ...draft, id: 'x', createdAt: '', updatedAt: '', lines }]).current;
      if (after !== undefined && after < 0) warnings.push(`${m.name} : le stock deviendrait négatif (${after}).`);
    }
    const summary = `${SLIP_KINDS[draft.kind]} n° ${f.number.trim()} du ${fmt(f.date)}\n${f.lines.length} ligne(s), ${draft.lines.reduce((n, l) => n + l.qty, 0)} élément(s)`;
    if (!(await confirmAsk(warnings.length ? 'À vérifier avant enregistrement' : 'Enregistrer ce bon ?', [summary, ...warnings].join('\n\n'), warnings.length ? 'Enregistrer quand même' : 'Enregistrer', !!warnings.length))) return;
    setBusy(true);
    const ok = await act(() => saveSlip(draft, f.scan, f.id), 'Bon enregistré');
    setBusy(false);
    if (ok) onClose();
  };
  return (<Modal title={f.id ? 'Modifier le bon' : assisted ? 'Vérifier le bon lu' : 'Nouveau bon'} onClose={close}
    footer={<div className="flex gap-3"><Btn className="flex-1" onClick={close}>Annuler</Btn><Btn variant="primary" className="flex-1" disabled={busy} onClick={validate}>Valider le bon</Btn></div>}>
    {assisted && <div className="mb-3 rounded-2xl border-2 border-orange-300 bg-orange-50 p-3 text-sm text-orange-950">
      <p className="font-bold">Proposition automatique, peut contenir des erreurs. Rien n'est enregistré.</p>
      {f.confidence !== undefined && f.confidence < 75 && <p className="mt-1 font-semibold">Lecture peu sûre : comparez chaque chiffre.</p>}
      {f.flags.map((x) => <p key={x} className="mt-1">• {x}</p>)}
    </div>}
    {f.scan && <ScanPreview scan={f.scan} />}
    {assisted && <details className="mt-2 text-sm"><summary className="min-h-9 cursor-pointer font-semibold text-bleu">Voir le texte lu</summary><pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded-xl bg-white p-3 text-xs">{f.readText || '(rien)'}</pre></details>}
    <div className="mt-3 grid grid-cols-2 gap-3">
      <div className="col-span-2 grid grid-cols-2 gap-2">{(['entree', 'sortie'] as const).map((k) => <button key={k} type="button" aria-pressed={f.kind === k} onClick={() => set({ kind: k })}
        className={`flex min-h-14 flex-col items-center justify-center rounded-xl border-2 text-sm font-bold ${f.kind === k ? (k === 'entree' ? 'border-ok bg-green-50 text-green-900' : 'border-alerte bg-orange-50 text-orange-900') : 'border-trait bg-white text-slate-500'}`}>{k === 'entree' ? <ArrowDownToLine size={20} /> : <ArrowUpFromLine size={20} />}{SLIP_KINDS[k]}</button>)}</div>
      <Label label="Numéro du bon"><input className="champ" aria-label="Numéro du bon" value={f.number} onChange={(e) => set({ number: e.target.value })} /></Label>
      <Label label="Date du bon"><input className="champ" type="date" aria-label="Date du bon" value={f.date} onChange={(e) => set({ date: e.target.value })} /></Label>
      <Label label="Fournisseur ou parc" wide><input className="champ" aria-label="Fournisseur ou parc" list="parcs" value={f.party} onChange={(e) => set({ party: e.target.value })} /><datalist id="parcs">{parties.map((x) => <option key={x} value={x} />)}</datalist></Label>
    </div>
    <h3 className="mb-2 mt-4 font-bold text-nuit">Matériel ({f.lines.length})</h3>
    <div className="space-y-2">{f.lines.map((l, i) => (<div key={l.key} data-testid="ligne-bon" className={`rounded-2xl border bg-white p-3 ${l.doubt || (assisted && !l.choice) ? 'border-orange-400' : 'border-trait'}`}>
      {l.read && <p className="mb-1 text-xs text-slate-500">Lu : « {l.read} »</p>}
      <div className="flex gap-2">
        <select className="champ min-w-0 flex-1" aria-label={`Matériel ligne ${i + 1}`} value={l.choice} onChange={(e) => line(l.key, { choice: e.target.value })}>
          <option value="">Choisir le matériel…</option><option value={NEW}>➕ Nouvel article…</option>
          {sorted.map((m) => <option key={m.id} value={m.id}>{m.name}{m.code ? ` (${m.code})` : ''}</option>)}
        </select>
        <input className="champ !w-20 shrink-0 text-center font-bold" inputMode="numeric" aria-label={`Quantité ligne ${i + 1}`} placeholder="Qté" value={l.qty} onChange={(e) => line(l.key, { qty: e.target.value, doubt: undefined })} />
        <button type="button" aria-label={`Supprimer la ligne ${i + 1}`} className="grid w-9 shrink-0 place-items-center text-red-700" onClick={() => { setChecked(false); set({ lines: f.lines.filter((x) => x.key !== l.key) }); }}><Trash2 size={18} /></button>
      </div>
      {!l.choice && l.suggestions.length > 0 && <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs"><span className="font-semibold text-slate-600">Proches :</span>
        {l.suggestions.map((id) => byId.get(id) && <button key={id} type="button" className="min-h-9 rounded-full border border-bleu px-3 font-semibold text-bleu" onClick={() => line(l.key, { choice: id })}>{byId.get(id)!.name}</button>)}</div>}
      {l.choice === NEW && <input className="champ mt-2" aria-label={`Désignation du nouvel article ligne ${i + 1}`} placeholder="Désignation du nouvel article" value={l.newName} onChange={(e) => line(l.key, { newName: e.target.value })} />}
      {l.read && l.choice && l.choice !== NEW && byId.get(l.choice) && ![byId.get(l.choice)!.name, ...byId.get(l.choice)!.aliases].some((n) => norm(n) === norm(l.read!)) &&
        <label className="mt-2 flex min-h-9 items-center gap-2 text-xs"><input type="checkbox" className="size-5" checked={l.remember} onChange={(e) => line(l.key, { remember: e.target.checked })} />Retenir « {l.read} » comme autre nom de cet article</label>}
      {l.doubt && <p className="mt-1.5 flex items-center gap-1 text-[13px] font-semibold text-orange-800"><AlertTriangle size={14} />{l.doubt}</p>}
    </div>))}</div>
    <Btn className="mt-2 w-full" onClick={() => { setChecked(false); set({ lines: [...f.lines, emptyLine()] }); }}><Plus size={18} />Ajouter une ligne</Btn>
    {assisted && <label className="mt-3 flex min-h-12 items-center gap-3 rounded-xl border-2 border-nuit bg-white p-3 text-sm font-semibold"><input type="checkbox" className="size-6 shrink-0" checked={checked} onChange={(e) => setChecked(e.target.checked)} />J’ai comparé avec le bon : numéro, date, chaque ligne, et aucune ligne ne manque</label>}
  </Modal>);
}

function MaterialForm({ m, used, onClose }: { m?: Material; used: boolean; onClose: () => void }) {
  const [name, setName] = useState(m?.name ?? ''); const [code, setCode] = useState(m?.code ?? ''); const [aliases, setAliases] = useState(m?.aliases.join('\n') ?? '');
  const [qty, setQty] = useState(m?.initialQty === undefined ? '' : String(m.initialQty)); const [date, setDate] = useState(m?.initialDate ?? '');
  const save = async () => { if (await act(() => saveMaterial({ name, code, aliases: aliases.split('\n'), initialQty: qty.trim() === '' ? undefined : Number(qty), initialDate: date || undefined }, m?.id), 'Article enregistré')) onClose(); };
  return (<Modal title={m ? 'Article' : 'Nouvel article'} onClose={onClose} footer={<div className="flex gap-3">
    {m && !used && <Btn variant="danger" aria-label="Supprimer l'article" onClick={async () => { if (await confirmAsk('Supprimer cet article ?', m.name, 'Supprimer', true) && await act(() => deleteMaterial(m.id), 'Supprimé')) onClose(); }}><Trash2 size={18} /></Btn>}
    <Btn className="flex-1" onClick={onClose}>Annuler</Btn><Btn variant="primary" className="flex-1" onClick={save}>Enregistrer</Btn></div>}>
    <div className="grid grid-cols-2 gap-3">
      <Label label="Désignation" wide><input className="champ" aria-label="Désignation" value={name} onChange={(e) => setName(e.target.value)} /></Label>
      <Label label="Référence / code" wide><input className="champ" aria-label="Référence / code" value={code} onChange={(e) => setCode(e.target.value)} /></Label>
      <Label label="Autres noms (un par ligne)" wide><textarea className="champ" rows={3} aria-label="Autres noms (un par ligne)" value={aliases} onChange={(e) => setAliases(e.target.value)} /></Label>
      <Label label="Quantité de départ"><input className="champ" inputMode="numeric" aria-label="Quantité de départ" placeholder="Vide = inconnue" value={qty} onChange={(e) => setQty(e.target.value)} /></Label>
      <Label label="Valable à la date du"><input className="champ" type="date" aria-label="Valable à la date du" value={date} onChange={(e) => setDate(e.target.value)} /></Label>
      <p className="col-span-2 text-xs text-slate-500">La quantité de départ vaut à la fin de cette date. Seuls les bons datés après sont ajoutés ou retirés.</p>
    </div>
  </Modal>);
}

export function MaterialPage({ id }: { id?: string }) {
  const today = useToday();
  const data = useLiveQuery(async () => ({ materials: await db.materials.toArray(), slips: await db.slips.toArray() }), []);
  const [tab, setTab] = useState<'bons' | 'stock'>('bons'); const [form, setForm] = useState<Form>(); const [material, setMaterial] = useState<Material | 'new'>();
  const [reading, setReading] = useState<{ label: string; ratio?: number }>(); const [paste, setPaste] = useState<string>(); const [q, setQ] = useState(''); const [day, setDay] = useState('');
  const [job] = useState(() => ({ n: 0 }));
  if (!data) return null;
  const { materials, slips } = data; const byId = new Map(materials.map((m) => [m.id, m]));
  const blank = (kind: SlipKind): Form => ({ kind, number: '', date: today, party: '', lines: [emptyLine()], source: 'manuel', flags: [] });
  const scan = async (files: File[]) => {
    const file = files[0]; const mine = ++job.n; setReading({ label: 'Ouverture du fichier' });
    await act(async () => {
      const pdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
      const kept: ScanFile = pdf ? { name: file.name, mime: 'application/pdf', data: await file.arrayBuffer() } : { name: file.name.replace(/\.\w+$/, '') + '.jpg', ...(await compressImage(file, 2000, 0.8)) };
      let result: { text: string; confidence?: number } = { text: '' };
      try { result = await readSlipFile(file, (label, ratio) => { if (job.n === mine) setReading({ label, ratio }); }); }
      catch (e) { if (job.n === mine) toast((e as Error).message, true); }
      if (job.n !== mine) return; // annulé
      setForm(fromReading(parseSlip(result.text, materials), today, { source: pdf ? 'pdf' : 'photo', scan: kept, readText: result.text || ' ', confidence: result.confidence }));
    });
    if (job.n === mine) setReading(undefined);
  };
  const detail = slips.find((s) => s.id === id);
  const edit = (s: Slip) => setForm({ id: s.id, kind: s.kind, number: s.number, date: s.date, party: s.party, source: s.source, flags: [], lines: s.lines.map((l) => ({ ...emptyLine(), choice: l.materialId, qty: String(l.qty), read: l.read, suggestions: [] })) });
  const forms = <>
    {form && <SlipForm key={form.id ?? 'new'} initial={form} materials={materials} slips={slips} onClose={() => setForm(undefined)} />}
    {material && <MaterialForm m={material === 'new' ? undefined : material} used={material !== 'new' && slips.some((s) => s.lines.some((l) => l.materialId === material.id))} onClose={() => setMaterial(undefined)} />}
  </>;

  if (detail) return (<>
    <Header title={`Bon n° ${detail.number}`} back="materiel" />
    <Card><Badge tone={detail.kind === 'entree' ? 'vert' : 'orange'}>{SLIP_KINDS[detail.kind]}</Badge>
      <p className="mt-2 font-semibold">{fmt(detail.date)} · {detail.party}</p>
      <ul className="mt-3 divide-y divide-trait">{detail.lines.map((l, i) => <li key={i} className="flex gap-3 py-2"><span className="min-w-0 flex-1 break-words">{byId.get(l.materialId)?.name ?? 'Article inconnu'}</span><b>{detail.kind === 'entree' ? '+' : '−'}{l.qty}</b></li>)}</ul>
    </Card>
    <LinkedFiles refId={detail.id} />
    <div className="mt-3 flex gap-3"><Btn className="flex-1" onClick={() => edit(detail)}>Modifier</Btn><Btn variant="danger" className="flex-1" onClick={async () => { if (await confirmAsk('Supprimer ce bon ?', 'Ses quantités seront retirées du calcul et le scan joint sera effacé.', 'Supprimer', true) && await act(() => deleteSlip(detail.id), 'Bon supprimé')) location.hash = '#/materiel'; }}>Supprimer</Btn></div>
    {forms}
  </>);

  const query = norm(q);
  const found = slips.filter((s) => (!day || s.date === day) && (!query || norm(`${s.number} ${fmt(s.date)} ${s.date} ${s.party}`).includes(query) || s.lines.some((l) => norm(`${byId.get(l.materialId)?.name} ${byId.get(l.materialId)?.code ?? ''}`).includes(query))))
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  const stock = materials.filter((m) => !query || norm(`${m.name} ${m.code ?? ''} ${m.aliases.join(' ')}`).includes(query)).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  const unknown = materials.filter((m) => m.initialQty === undefined).length;
  return (<>
    <Header title="Matériel" back="" />
    <div className="grid grid-cols-2 gap-2">
      <Btn variant="ok" className="!min-h-16 flex-col !gap-1" onClick={() => setForm(blank('entree'))}><ArrowDownToLine size={22} />Livraison</Btn>
      <Btn variant="accent" className="!min-h-16 flex-col !gap-1" onClick={() => setForm(blank('sortie'))}><ArrowUpFromLine size={22} />Retour</Btn>
    </div>
    <Card className="mt-3">
      <p className="font-bold text-nuit">Scanner un bon</p>
      <p className="text-xs text-slate-500">Préremplit une partie du bon, à vérifier. Fiable surtout sur le texte imprimé ; l'écriture manuscrite est souvent mal lue.</p>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <FileButton label="Prendre en photo" icon={<Camera size={18} />} accept="image/*" capture onFiles={scan} />
        <FileButton label="Photo ou PDF" icon={<FileUp size={18} />} accept="image/*,application/pdf,.pdf" onFiles={scan} />
      </div>
      <Btn className="mt-2 w-full" onClick={() => setPaste('')}><ClipboardPaste size={18} />Coller le texte d'un bon</Btn>
    </Card>
    <div className="mt-3"><Chips value={tab} onChange={(v) => { setTab(v); setQ(''); setDay(''); }} options={[['bons', `Historique (${slips.length})`], ['stock', `Articles (${materials.length})`]]} /></div>
    <div className="mt-2 flex gap-2"><input type="search" className="champ min-w-0 flex-1" aria-label="Rechercher" placeholder={tab === 'bons' ? 'N° de bon, date, parc, article' : 'Désignation ou code'} value={q} onChange={(e) => setQ(e.target.value)} />
      {tab === 'stock' && <Btn variant="primary" onClick={() => setMaterial('new')}><Plus size={18} />Article</Btn>}</div>
    {tab === 'bons' && <label className="mt-2 flex items-center gap-2 text-sm font-semibold text-slate-600">Date<input type="date" className="champ min-w-0 flex-1" aria-label="Filtrer par date" value={day} onChange={(e) => setDay(e.target.value)} />{day && <Btn onClick={() => setDay('')}>Effacer</Btn>}</label>}
    <div className="mt-3">
      {tab === 'bons' ? (found.length ? <List>{found.map((s) => <Row key={s.id} href={`#/materiel/${s.id}`} title={`N° ${s.number} · ${s.party}`}
        left={<span className={`grid size-10 shrink-0 place-items-center rounded-xl text-white ${s.kind === 'entree' ? 'bg-ok' : 'bg-alerte'}`} aria-label={SLIP_KINDS[s.kind]}>{s.kind === 'entree' ? <ArrowDownToLine size={20} /> : <ArrowUpFromLine size={20} />}</span>}
        meta={`${fmt(s.date)} · ${s.lines.length} ligne(s) : ${s.lines.map((l) => `${l.qty} × ${byId.get(l.materialId)?.name ?? '?'}`).join(', ')}`} />)}</List> : <Empty>{slips.length ? 'Aucun bon trouvé.' : 'Aucun bon enregistré.'}</Empty>)
        : (<>
          {unknown > 0 && <p className="mb-2 rounded-xl bg-orange-50 p-3 text-sm text-orange-950">{unknown} article(s) sans quantité de départ : seul le total des entrées et sorties est affiché, <b>pas le stock réel</b>.</p>}
          {stock.length ? <List>{stock.map((m) => { const s = stockOf(m, slips); return <Row key={m.id} onClick={() => setMaterial(m)} title={m.name}
            meta={<>{m.code && `${m.code} · `}{m.initialQty !== undefined && `Départ ${m.initialQty} au ${fmt(m.initialDate!)} · `}entrées {s.entries} · sorties {s.exits}{s.ignored > 0 && ` · ${s.ignored} ligne(s) antérieure(s) non comptée(s)`}</>}
            badges={s.current === undefined ? <Badge>Stock inconnu</Badge> : <Badge tone={s.current < 0 ? 'rouge' : 'bleu'}>Sur chantier : {s.current}</Badge>} />; })}</List> : <Empty>{materials.length ? 'Aucun article trouvé.' : 'Les articles se créent depuis un bon, ou avec « + Article ».'}</Empty>}
        </>)}
    </div>
    {reading && <Modal title="Lecture du bon" onClose={() => { job.n++; setReading(undefined); }}>
      <p role="status" className="font-semibold">{reading.label}…</p>
      <div className="mt-3 h-3 overflow-hidden rounded-full bg-slate-200"><div className="h-full bg-bleu transition-all" style={{ width: `${Math.round((reading.ratio ?? 0.05) * 100)}%` }} /></div>
      <p className="mt-3 text-sm text-slate-500">Tout se passe sur cet appareil, le bon n'est envoyé nulle part.</p>
    </Modal>}
    {paste !== undefined && <Modal title="Coller le texte d'un bon" onClose={() => setPaste(undefined)} footer={<Btn variant="primary" className="w-full" disabled={!paste.trim()} onClick={() => { setForm(fromReading(parseSlip(paste, materials), today, { source: 'texte', readText: paste })); setPaste(undefined); }}>Préremplir le bon</Btn>}>
      <p className="mb-2 text-sm text-slate-600">Sur iPhone, ouvrez la photo, touchez l'icône de texte si elle apparaît, copiez, puis collez ici. Une ligne par article.</p>
      <textarea className="champ" rows={10} aria-label="Texte du bon" value={paste} onChange={(e) => setPaste(e.target.value)} />
    </Modal>}
    {forms}
  </>);
}
