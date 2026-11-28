import type { Snapshot } from '../data/snapshot';
export const companyName = (s: Snapshot, id?: string) => s.companies.find((c) => c.id === id)?.name;
export const place = (x: { building?: string; level?: string; room?: string; location?: string; zone?: string }) =>
  [x.building && `Bât. ${x.building}`, x.level, x.room, x.zone, x.location].filter(Boolean).join(' · ');
export const meta = (...p: (string | undefined | false | null)[]) => p.filter(Boolean).join(' · ');
