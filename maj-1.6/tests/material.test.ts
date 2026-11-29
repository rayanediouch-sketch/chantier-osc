import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../src/data/db';
import { buildBackup, parseBackup, restoreBackup, wipeAll } from '../src/exports/backup';
import { matchMaterial, parseSlip, similarity } from '../src/material/parse';
import { stockOf } from '../src/material/stock';
import { deleteMaterial, deleteSlip, saveMaterial, saveSlip, type DraftSlip } from '../src/material/repo';
import type { Material } from '../src/data/models';

// Matériel et bons entièrement fictifs.
const mat = (id: string, name: string, code?: string, aliases: string[] = []): Material => ({ id, name, code, aliases, createdAt: '', updatedAt: '' });
const LIST = [mat('a', 'Étai tirant-poussant 350', 'ZZ-ET350', ['étai titan 350']), mat('b', 'Étai tirant-poussant 300', 'ZZ-ET300'), mat('c', 'Panier de rangement', 'ZZ-PAN01'), mat('d', 'Plateau échafaudage 600')];
const draft = (x: Partial<DraftSlip> = {}): DraftSlip => ({ kind: 'entree', number: '1001', date: '2026-11-27', party: 'Parc Démo', source: 'manuel', lines: [{ materialId: '', newName: 'Étai démo', qty: 5 }], ...x });
beforeEach(async () => { await wipeAll(); });

describe('lecture d’un bon', () => {
  it('type, numéro, date et lignes', () => {
    const r = parseSlip(`LOUEUR DEMO\nBON DE LIVRAISON N° 45012\nDate : 12/11/2026\nTél : 0262 00 00 00\nDésignation Quantité\nZZ-ET350 Étai 12\nPanier de rangement 4 u\n6 x Étai tirant poussant 300\nSignature`, LIST);
    expect([r.kind, r.number, r.date]).toEqual(['entree', '45012', '2026-11-12']);
    expect(r.lines.map((l) => [l.materialId, l.qty])).toEqual([['a', 12], ['c', 4], ['b', 6]]);
  });
  it('bon de retour, date en lettres, autre nom reconnu', () => {
    const r = parseSlip('Bon de retour n° BR-7788\nLe 3 novembre 2026\nétai titan 350   8', LIST);
    expect([r.kind, r.number, r.date]).toEqual(['sortie', 'BR-7788', '2026-11-03']);
    expect(r.lines[0]).toMatchObject({ materialId: 'a', qty: 8 });
  });
  it('ne devine pas quand les deux types figurent, ni sans information', () => {
    const r = parseSlip('Bon de livraison [ ]  Bon de retour [ ]\n31/02/2026', LIST);
    expect([r.kind, r.number, r.date, r.lines.length]).toEqual([undefined, undefined, undefined, 0]);
  });
  it('une dimension différente n’est jamais rapprochée d’office', () => {
    expect(matchMaterial('Étai tirant poussant 400', LIST).sure).toBeUndefined();
    expect(similarity('Table 4,50', 'Table 4.5')).toBe(1);
    expect(matchMaterial('Etais tirant-poussant', LIST).sure).toBeUndefined();
  });
  it('un nombre qui fait partie du nom n’est pas pris pour la quantité', () => {
    expect(parseSlip('Plateau échafaudage 600', LIST).lines[0]).toMatchObject({ materialId: 'd', qty: undefined });
    expect(parseSlip('Plateau échafaudage 600  3', LIST).lines[0]).toMatchObject({ qty: 3, doubt: expect.stringContaining('Deux nombres') });
  });
});

describe('enregistrement et stock', () => {
  it('lire un bon n’écrit rien en base', async () => {
    parseSlip('Bon de livraison n° 1234\nObjet inconnu 5', []);
    expect([await db.slips.count(), await db.materials.count()]).toEqual([0, 0]);
  });
  it('10 + 5 − 3 = 12 ; sans quantité de départ le stock reste inconnu', async () => {
    await saveSlip(draft()); const m = (await db.materials.toArray())[0];
    await saveSlip(draft({ kind: 'sortie', number: '1002', lines: [{ materialId: m.id, qty: 3 }] }));
    expect(stockOf(m, await db.slips.toArray())).toMatchObject({ entries: 5, exits: 3, current: undefined });
    await saveMaterial({ ...m, initialQty: 10, initialDate: '2026-11-01' }, m.id);
    expect(stockOf((await db.materials.get(m.id))!, await db.slips.toArray()).current).toBe(12);
    await saveMaterial({ ...m, initialQty: 10, initialDate: '2026-11-27' }, m.id);
    expect(stockOf((await db.materials.get(m.id))!, await db.slips.toArray())).toMatchObject({ current: 10, ignored: 2 });
  });
  it('refuse les bons incomplets sans rien écrire', async () => {
    for (const bad of [draft({ number: ' ' }), draft({ party: '' }), draft({ lines: [] }), draft({ lines: [{ materialId: '', newName: 'x', qty: 0 }] }), draft({ lines: [{ materialId: '', newName: 'x', qty: 1.5 }] }), draft({ lines: [{ materialId: '', newName: 'ok', qty: 1 }, { materialId: 'disparu', qty: 1 }] })])
      await expect(saveSlip(bad)).rejects.toThrow();
    expect([await db.slips.count(), await db.materials.count()]).toEqual([0, 0]);
  });
  it('pas de doublon d’article ; autre nom mémorisé une seule fois', async () => {
    await saveSlip(draft({ lines: [{ materialId: '', newName: 'Étai démo', qty: 1 }, { materialId: '', newName: 'etai DEMO', qty: 2 }] }));
    expect(await db.materials.count()).toBe(1);
    const m = (await db.materials.toArray())[0];
    for (let i = 0; i < 2; i++) await saveSlip(draft({ number: `2${i}`, lines: [{ materialId: m.id, qty: 1, read: 'etai rouge', remember: true }] }));
    expect((await db.materials.get(m.id))!.aliases).toEqual(['etai rouge']);
  });
  it('modification sans doublon, suppression avec son scan, article utilisé protégé', async () => {
    const id = await saveSlip(draft(), { name: 'bon.jpg', mime: 'image/jpeg', data: new Uint8Array([1, 2]).buffer });
    const m = (await db.materials.toArray())[0];
    await saveSlip(draft({ lines: [{ materialId: m.id, qty: 9 }] }), undefined, id);
    expect((await db.slips.toArray()).map((s) => s.lines[0].qty)).toEqual([9]);
    await expect(deleteMaterial(m.id)).rejects.toThrow();
    await deleteSlip(id);
    expect([await db.slips.count(), await db.attachments.count()]).toEqual([0, 0]);
  });
  it('sauvegarde complète puis restauration ; ancienne sauvegarde sans matériel acceptée', async () => {
    await saveSlip(draft(), { name: 'bon.jpg', mime: 'image/jpeg', data: new Uint8Array([7]).buffer });
    const json = await buildBackup(); await wipeAll(); await restoreBackup(parseBackup(json), 'replace');
    expect([await db.slips.count(), await db.materials.count(), (await db.attachments.toArray())[0].data.byteLength]).toEqual([1, 1, 1]);
    const old = JSON.parse(json); delete old.tables.slips; delete old.tables.materials;
    await restoreBackup(parseBackup(JSON.stringify(old)), 'replace');
    expect(await db.slips.count()).toBe(1);
  });
});

describe('texte issu d’une photo', () => {
  it('plusieurs nombres : quantité laissée vide, jamais devinée', () => {
    const [l] = parseSlip(' Plateau échafaudage                          8                 5', []).lines;
    expect(l).toMatchObject({ label: 'Plateau échafaudage', qty: undefined, doubt: expect.stringContaining('Plusieurs nombres') });
  });
  it('les restes de traits sont ignorés', () => {
    const r = parseSlip('Étai tirant-poussant 350                    12                   ‘       |\nj Sangle de levage        |  16               ;     |\n|                  cu', []);
    expect(r.lines.map((l) => [l.label, l.qty])).toEqual([['Étai tirant-poussant 350', 12], ['Sangle de levage', 16]]);
  });
  it('quantité illisible : la ligne reste visible, case vide', () => {
    const r = parseSlip('Panier de rangement                      C\nPlateau échataudage              $', []);
    expect(r.lines.map((l) => [l.label, l.qty, l.doubt])).toEqual([['Panier de rangement', undefined, 'Quantité non lue'], ['Plateau échataudage', undefined, 'Quantité non lue']]);
  });
});
