import { db } from './db';
import type { BoardFile } from './models';

export const BOARD_ID = 'visibilite';
const buffer = (b: Uint8Array): ArrayBuffer => new Uint8Array(b).buffer as ArrayBuffer;
export const getBoard = () => db.boards.get(BOARD_ID);

export async function importBoard(fileName: string, data: ArrayBuffer) {
  const now = new Date().toISOString();
  await db.boards.put({ id: BOARD_ID, createdAt: now, updatedAt: now, importedAt: now, fileName, data, original: data.slice(0) });
}
/** Lecture, retouche et écriture dans une seule transaction : une modification n'en écrase jamais une autre. */
export async function editBoard(change: (data: Uint8Array) => Uint8Array) {
  await db.transaction('rw', db.boards, async () => {
    const b = await getBoard();
    if (!b) throw new Error('Aucun tableau importé.');
    const now = new Date().toISOString();
    await db.boards.put({ ...b, data: buffer(change(new Uint8Array(b.data))), changedAt: now, updatedAt: now });
  });
}
export async function revertBoard() {
  const b = await getBoard();
  if (b) await db.boards.put({ ...b, data: b.original.slice(0), changedAt: undefined, exportedAt: undefined, updatedAt: new Date().toISOString() });
}
export async function markExported(version: string | undefined) {
  // Une modification faite pendant l'export reste signalée comme non exportée.
  await db.boards.update(BOARD_ID, { exportedAt: version ?? new Date().toISOString() });
}
export const hasUnexported = (b: BoardFile) => !!b.changedAt && (!b.exportedAt || b.changedAt > b.exportedAt);
