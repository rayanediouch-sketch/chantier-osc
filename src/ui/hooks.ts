import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { loadSnapshot, type Snapshot } from '../data/snapshot';
import { todayISO } from '../logic/dates';

export const useSnapshot = (): Snapshot | undefined => useLiveQuery(loadSnapshot, []);

export function useRoute() {
  const read = () => location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  const [parts, set] = useState(read);
  useEffect(() => { const f = () => { set(read()); window.scrollTo(0, 0); }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  return parts;
}
export const go = (path: string) => { location.hash = `#/${path}`; };

/** La date change même si l'application reste ouverte en arrière-plan pendant la nuit. */
export function useToday() {
  const [d, set] = useState(todayISO);
  useEffect(() => {
    const f = () => set(todayISO()); const i = setInterval(f, 60_000); document.addEventListener('visibilitychange', f);
    return () => { clearInterval(i); document.removeEventListener('visibilitychange', f); };
  }, []);
  return d;
}
export function useOnline() {
  const [v, set] = useState(navigator.onLine);
  useEffect(() => { const f = () => set(navigator.onLine); addEventListener('online', f); addEventListener('offline', f); return () => { removeEventListener('online', f); removeEventListener('offline', f); }; }, []);
  return v;
}
export function useObjectURL(data?: ArrayBuffer | Blob, mime?: string) {
  const url = useMemo(() => (data ? URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type: mime })) : undefined), [data, mime]);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  return url;
}
