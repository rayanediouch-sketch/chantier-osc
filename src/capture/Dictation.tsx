/** Transcription facultative en direct via le navigateur. Jamais lancée automatiquement. */
import { useEffect, useRef, useState } from 'react';
import { MicVocal, Square } from 'lucide-react';
import { canTranscribe, startDictation } from '../services/audio';
import { db } from '../data/db';
import { Btn } from '../ui/kit';
import { act, confirmAsk } from '../ui/feedback';

export function Dictation({ append, disabled }: { append: (t: string) => void; disabled?: boolean }) {
  const stopRef = useRef<() => void>(undefined);
  const [on, setOn] = useState(false); const [interim, setInterim] = useState(''); const [error, setError] = useState<string>();
  useEffect(() => () => stopRef.current?.(), []);
  useEffect(() => { if (disabled) stopRef.current?.(); }, [disabled]);
  if (!canTranscribe()) return <p className="text-sm text-slate-600">Ce navigateur ne propose pas la transcription intégrée : utilisez le micro 🎤 du clavier.</p>;
  const start = async () => {
    if (!(await db.meta.get('dictationOk'))) {
      if (!(await confirmAsk('Dictée du navigateur', "Selon l'appareil, votre voix est envoyée aux serveurs d'Apple ou de Google pour être transcrite. Évitez d'y dicter des informations confidentielles.\n\nCette fonction est facultative.", "J'ai compris"))) return;
      await db.meta.put({ key: 'dictationOk', value: '1' });
    }
    setError(undefined);
    await act(() => {
      stopRef.current = startDictation((f, i) => { if (f) append(f.trim()); setInterim(i); }, (e) => { setOn(false); setInterim(''); setError(e); stopRef.current = undefined; });
      setOn(true);
    });
  };
  return (<div>
    {on ? <Btn variant="accent" className="w-full" onClick={() => stopRef.current?.()}><Square size={18} />Arrêter la dictée</Btn>
      : <Btn className="w-full" disabled={disabled} onClick={start}><MicVocal size={18} />Dictée en direct (navigateur)</Btn>}
    {interim && <p className="mt-1 text-sm italic text-slate-500">{interim}</p>}
    {error && <p className="mt-1 text-sm font-semibold text-red-700">{error} Utilisez le micro du clavier ou tapez le texte.</p>}
  </div>);
}
