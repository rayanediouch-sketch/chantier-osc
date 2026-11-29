import { db } from '../data/db';
import { log, uid } from '../data/repo';
import type { Material, Slip, SlipKind } from '../data/models';
import { norm } from './parse';

const now = () => new Date().toISOString();
export interface DraftLine { materialId: string; newName?: string; qty: number; read?: string; remember?: boolean }
export interface DraftSlip { kind: SlipKind; number: string; date: string; party: string; lines: DraftLine[]; source: Slip['source'] }
export interface ScanFile { name: string; mime: string; data: ArrayBuffer }

export function checkSlip(d: DraftSlip) {
  if (d.kind !== 'entree' && d.kind !== 'sortie') throw new Error('Choisissez : livraison ou retour.');
  if (!d.number.trim()) throw new Error('Indiquez le numéro du bon.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date)) throw new Error('Indiquez la date du bon.');
  if (!d.party.trim()) throw new Error('Indiquez le fournisseur ou le parc.');
  if (!d.lines.length) throw new Error('Ajoutez au moins une ligne de matériel.');
  d.lines.forEach((l, i) => {
    if (!l.materialId && !l.newName?.trim()) throw new Error(`Ligne ${i + 1} : choisissez le matériel.`);
    if (!Number.isInteger(l.qty) || l.qty <= 0) throw new Error(`Ligne ${i + 1} : la quantité doit être un nombre entier supérieur à zéro.`);
  });
}
export const sameNumber = (slips: Slip[], d: { kind: SlipKind; number: string }, except?: string) =>
  slips.filter((s) => s.id !== except && s.kind === d.kind && norm(s.number).replace(/ /g, '') === norm(d.number).replace(/ /g, ''));

/** Seul point d'écriture d'un bon : appelé par le bouton de validation. */
export async function saveSlip(d: DraftSlip, scan?: ScanFile, id?: string): Promise<string> {
  checkSlip(d);
  const slipId = id ?? uid();
  await db.transaction('rw', [db.materials, db.slips, db.attachments, db.logs], async () => {
    const materials = await db.materials.toArray(); const lines: Slip['lines'] = [];
    for (const l of d.lines) {
      let m = materials.find((x) => x.id === l.materialId);
      if (!m) {
        const name = l.newName?.trim(); if (!name) throw new Error("Un article de ce bon n'existe plus : choisissez-le à nouveau.");
        m = materials.find((x) => [x.name, ...x.aliases].some((n) => norm(n) === norm(name)));
        if (!m) { m = { id: uid(), createdAt: now(), updatedAt: now(), name, aliases: [] }; materials.push(m); await db.materials.add(m); }
      }
      // Mémorise l'appellation lue, sauf si elle désigne déjà un article.
      const alias = l.remember ? l.read?.trim() : undefined;
      if (alias && !materials.some((x) => [x.name, ...x.aliases].some((n) => norm(n) === norm(alias)))) {
        m.aliases = [...m.aliases, alias]; m.updatedAt = now(); await db.materials.put(m);
      }
      lines.push({ materialId: m.id, qty: l.qty, ...(l.read ? { read: l.read } : {}) });
    }
    const before = await db.slips.get(slipId);
    await db.slips.put({ id: slipId, createdAt: before?.createdAt ?? now(), updatedAt: now(), kind: d.kind, number: d.number.trim(), date: d.date, party: d.party.trim(), lines, source: before?.source ?? d.source });
    if (scan) await db.attachments.add({ id: uid(), createdAt: now(), updatedAt: now(), name: scan.name, mime: scan.mime, data: scan.data, refIds: [slipId] });
    await log(before ? 'modification' : 'création', 'Bon de matériel', slipId, `${d.kind === 'entree' ? 'Livraison' : 'Retour'} n° ${d.number.trim()} — ${lines.length} ligne(s)`);
  });
  return slipId;
}
export async function deleteSlip(id: string) {
  await db.transaction('rw', [db.slips, db.attachments, db.logs], async () => {
    const s = await db.slips.get(id); if (!s) return;
    await db.slips.delete(id);
    for (const a of await db.attachments.where('refIds').equals(id).toArray()) await db.attachments.delete(a.id);
    await log('suppression', 'Bon de matériel', id, `n° ${s.number}`);
  });
}
export async function saveMaterial(m: Pick<Material, 'name' | 'code' | 'aliases' | 'initialQty' | 'initialDate'>, id?: string) {
  const name = m.name.trim(); if (!name) throw new Error('La désignation est obligatoire.');
  if (m.initialQty !== undefined && (!Number.isInteger(m.initialQty) || m.initialQty < 0)) throw new Error('La quantité de départ doit être un nombre entier positif.');
  if (m.initialQty !== undefined && !m.initialDate) throw new Error('Indiquez la date à laquelle correspond la quantité de départ.');
  await db.transaction('rw', [db.materials, db.logs], async () => {
    const others = (await db.materials.toArray()).filter((x) => x.id !== id);
    const code = m.code?.trim() || undefined;
    if (others.some((x) => [x.name, ...x.aliases].some((n) => norm(n) === norm(name)))) throw new Error('Un article porte déjà cette désignation.');
    if (code && others.some((x) => x.code && norm(x.code) === norm(code))) throw new Error('Ce code est déjà utilisé.');
    const before = id ? await db.materials.get(id) : undefined; const rec: Material = { id: id ?? uid(), createdAt: before?.createdAt ?? now(), updatedAt: now(), name, code, aliases: m.aliases.map((a) => a.trim()).filter(Boolean), initialQty: m.initialQty, initialDate: m.initialQty === undefined ? undefined : m.initialDate };
    await db.materials.put(rec);
    await log(before ? 'modification' : 'création', 'Matériel', rec.id, name);
  });
}
export async function deleteMaterial(id: string) {
  await db.transaction('rw', [db.materials, db.slips], async () => {
    if ((await db.slips.toArray()).some((s) => s.lines.some((l) => l.materialId === id))) throw new Error('Cet article figure sur des bons : il ne peut pas être supprimé.');
    await db.materials.delete(id);
  });
}
