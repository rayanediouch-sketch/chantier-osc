/** Notifications, confirmations et gestion d'erreurs, appelables de partout. */
import { useEffect, useState } from 'react';
import { CheckCircle2, AlertTriangle } from 'lucide-react';

type Toast = { id: number; text: string; error?: boolean };
type Ask = { title: string; message: string; ok: string; danger?: boolean; resolve: (v: boolean) => void };
let pushToast: (t: Toast) => void = () => {};
let pushAsk: (a: Ask) => void = () => {};
export const toast = (text: string, error = false) => pushToast({ id: Date.now() + Math.random(), text, error });
export const confirmAsk = (title: string, message: string, ok = 'Confirmer', danger = false) =>
  new Promise<boolean>((resolve) => pushAsk({ title, message, ok, danger, resolve }));
/** Exécute une écriture et affiche toujours un retour visuel. */
export async function act(fn: () => unknown | Promise<unknown>, success?: string): Promise<boolean> {
  try { await fn(); if (success) toast(success); return true; }
  catch (e) {
    const err = e as Error;
    toast(err.name === 'QuotaExceededError' ? "Espace de stockage insuffisant sur l'appareil." : err.message || 'Une erreur est survenue.', true);
    return false;
  }
}

export function FeedbackHost() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [ask, setAsk] = useState<Ask | null>(null);
  useEffect(() => {
    pushToast = (t) => { setToasts((l) => [...l.slice(-2), t]); setTimeout(() => setToasts((l) => l.filter((x) => x.id !== t.id)), t.error ? 6000 : 2600); };
    pushAsk = setAsk;
  }, []);
  const answer = (v: boolean) => { ask?.resolve(v); setAsk(null); };
  return (
    <>
      <div className="pointer-events-none fixed inset-x-0 z-[80] flex flex-col items-center gap-2 px-4" style={{ top: 'calc(env(safe-area-inset-top) + 8px)' }} role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`flex max-w-md items-center gap-2 rounded-xl px-4 py-3 text-sm font-medium text-white shadow-lg ${t.error ? 'bg-red-700' : 'bg-ok'}`}>
            {t.error ? <AlertTriangle size={18} /> : <CheckCircle2 size={18} />}{t.text}
          </div>
        ))}
      </div>
      {ask && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-5">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5" role="alertdialog" aria-label={ask.title}>
            <h2 className="text-lg font-bold">{ask.title}</h2>
            <p className="mt-2 whitespace-pre-line text-sm text-slate-600">{ask.message}</p>
            <div className="mt-5 flex gap-3">
              <button className="min-h-12 flex-1 rounded-xl border border-trait font-semibold" onClick={() => answer(false)}>Annuler</button>
              <button className={`min-h-12 flex-1 rounded-xl font-semibold text-white ${ask.danger ? 'bg-red-700' : 'bg-bleu'}`} onClick={() => answer(true)}>{ask.ok}</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
