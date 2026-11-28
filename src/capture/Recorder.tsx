/** Enregistrement du vocal d'origine : démarrer, pause, arrêter, écouter, supprimer. */
import { useEffect, useRef, useState } from 'react';
import { Mic, Pause, Play, Square, Trash2 } from 'lucide-react';
import { canRecord, startRecorder } from '../services/audio';
import { useObjectURL } from '../ui/hooks';
import { Btn } from '../ui/kit';
import { act, confirmAsk } from '../ui/feedback';

export interface Clip { data: ArrayBuffer; mime: string; duration: number }
const mmss = (n: number) => `${Math.floor(n / 60)}:${String(Math.floor(n % 60)).padStart(2, '0')}`;

export function Recorder({ clip, onChange, onRecording, autoStart }: { clip?: Clip; onChange: (c?: Clip) => void; onRecording?: (v: boolean) => void; autoStart?: boolean }) {
  const rec = useRef<Awaited<ReturnType<typeof startRecorder>>>(undefined);
  const [state, setState] = useState<'idle' | 'starting' | 'rec' | 'pause'>('idle');
  const [sec, setSec] = useState(0);
  const url = useObjectURL(clip?.data, clip?.mime);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; rec.current?.cancel(); }; }, []);
  useEffect(() => { onRecording?.(state === 'rec' || state === 'pause'); }, [state]);
  useEffect(() => { if (state !== 'rec') return; const i = setInterval(() => setSec((s) => s + 0.5), 500); return () => clearInterval(i); }, [state]);
  const start = () => act(async () => {
    setState('starting');
    try {
      const r = await startRecorder();
      if (!alive.current) return r.cancel();
      rec.current = r; setSec(0); setState('rec');
    } catch { setState('idle'); throw new Error("Micro inaccessible. Autorisez-le dans les réglages, ou saisissez le texte."); }
  });
  const started = useRef(false);
  useEffect(() => { if (autoStart && !started.current && canRecord() && !clip) { started.current = true; start(); } }, []);
  const stop = async () => { const r = await rec.current!.stop(); const data = await r.data; rec.current = undefined; setState('idle'); onChange({ data, mime: r.mime, duration: Math.round(sec) }); };
  if (!canRecord()) return <p className="rounded-xl bg-orange-50 p-3 text-sm">L'enregistrement audio n'est pas disponible dans ce navigateur (il exige une adresse HTTPS). Utilisez la saisie texte ou la dictée du clavier.</p>;
  return (<div className="rounded-2xl border border-trait bg-white p-3">
    {state === 'rec' || state === 'pause' ? (<>
      <div className="mb-3 flex items-center justify-center gap-2 text-2xl font-bold tabular-nums"><span className={`size-3 rounded-full ${state === 'rec' ? 'animate-pulse bg-red-600' : 'bg-slate-400'}`} />{mmss(sec)}<span className="text-sm font-medium text-slate-500">{state === 'pause' ? 'en pause' : 'enregistrement'}</span></div>
      <div className="grid grid-cols-2 gap-2">
        {rec.current?.canPause && <Btn className="min-h-14" onClick={() => { if (state === 'rec') { rec.current!.pause(); setState('pause'); } else { rec.current!.resume(); setState('rec'); } }}>{state === 'rec' ? <><Pause size={20} />Pause</> : <><Play size={20} />Reprendre</>}</Btn>}
        <Btn variant="accent" className="min-h-14" onClick={stop}><Square size={20} />Arrêter</Btn>
      </div></>)
    : clip ? (<>
      <audio controls src={url} className="w-full" />
      <div className="mt-2 flex items-center justify-between text-sm text-slate-500"><span>Vocal de {mmss(clip.duration)} — conservé avec la saisie</span>
        <Btn variant="danger" onClick={async () => { if (await confirmAsk('Supprimer le vocal ?', "L'enregistrement sera perdu.", 'Supprimer', true)) onChange(undefined); }}><Trash2 size={17} />Supprimer</Btn></div></>)
    : <Btn variant="accent" className="min-h-16 w-full text-lg" disabled={state === 'starting'} onClick={start}><Mic size={24} />Démarrer l'enregistrement</Btn>}
  </div>);
}
