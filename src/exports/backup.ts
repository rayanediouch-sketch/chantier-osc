import { db } from '../data/db';

const FORMAT = 'chantier-os-backup';
export const BINARY_TABLES = ['photos', 'audios', 'attachments', 'boards'];
const BINARY_FIELDS = ['data', 'original'];
/** Tables ajoutées après la version 1 : absentes des anciennes sauvegardes. */
const ADDED_LATER = ['boards', 'materials', 'slips'];
const convert = (r: any, f: (v: any) => unknown) => ({ ...r, ...Object.fromEntries(BINARY_FIELDS.filter((k) => k in r).map((k) => [k, f(r[k])])) });
const toB64 = (buf: ArrayBuffer) => { const b = new Uint8Array(buf); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
const fromB64 = (s: string) => { const bin = atob(s); const b = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i); return b.buffer; };

export async function buildBackup(): Promise<string> {
  const tables: Record<string, unknown[]> = {};
  await db.transaction('r', db.tables, async () => { for (const t of db.tables) tables[t.name] = await t.toArray(); });
  for (const n of BINARY_TABLES) tables[n] = (tables[n] as any[]).map((r) => convert(r, toB64));
  return JSON.stringify({ format: FORMAT, version: 1, schema: db.verno, exportedAt: new Date().toISOString(), tables });
}

export interface ParsedBackup { exportedAt: string; tables: Record<string, any[]>; counts: Record<string, number> }
/** Validation complète AVANT toute écriture. */
export function parseBackup(json: string): ParsedBackup {
  let o: any;
  try { o = JSON.parse(json); } catch { throw new Error("Fichier illisible : ce n'est pas un JSON valide."); }
  if (o?.format !== FORMAT || typeof o.tables !== 'object') throw new Error("Ce fichier n'est pas une sauvegarde Chantier OS.");
  if (o.version > 1) throw new Error("Sauvegarde créée par une version plus récente de l'application.");
  const tables: Record<string, any[]> = {};
  for (const t of db.tables) {
    const rows = o.tables[t.name];
    if (rows === undefined && ADDED_LATER.includes(t.name)) continue; // restauration : on garde ce qui est sur l'appareil
    if (!Array.isArray(rows)) throw new Error(`Sauvegarde incomplète : table « ${t.name} » absente.`);
    const key = t.name === 'meta' ? 'key' : 'id';
    if (rows.some((r) => typeof r?.[key] !== 'string')) throw new Error(`Sauvegarde corrompue (table « ${t.name} »).`);
    tables[t.name] = BINARY_TABLES.includes(t.name) ? rows.map((r) => convert(r, fromB64)) : rows;
  }
  return { exportedAt: o.exportedAt, tables, counts: Object.fromEntries(Object.entries(tables).map(([k, v]) => [k, v.length])) };
}

/** « replace » remplace tout. « merge » ajoute et garde la version la plus récente de chaque fiche (les suppressions ne sont pas propagées). */
export async function restoreBackup(b: ParsedBackup, mode: 'replace' | 'merge') {
  await db.transaction('rw', db.tables, async () => {
    for (const t of db.tables) {
      if (!b.tables[t.name]) continue;
      if (mode === 'replace') { await t.clear(); await t.bulkAdd(b.tables[t.name]); continue; }
      if (t.name === 'meta') continue;
      for (const r of b.tables[t.name]) {
        const cur: any = await t.get(r.id);
        if (!cur || r.updatedAt > cur.updatedAt) await t.put(r);
      }
    }
    if (mode === 'merge') { // références de réserves en double après fusion de deux appareils
      const all = (await db.reservations.toArray()).sort((a, c) => a.createdAt.localeCompare(c.createdAt));
      const seen = new Set<string>(); let max = Math.max(0, ...all.map((r) => Number(r.ref.replace(/\D/g, '')) || 0));
      for (const r of all) { if (seen.has(r.ref)) await db.reservations.update(r.id, { ref: `RES-${String(++max).padStart(3, '0')}` }); else seen.add(r.ref); }
    }
  });
}
export async function wipeAll() {
  await db.delete(); await db.open();
}
