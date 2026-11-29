import 'fake-indexeddb/auto';
import { describe, expect, it, beforeEach } from 'vitest';
import Dexie from 'dexie';
import { strFromU8, unzipSync } from 'fflate';
import { addTask, clearTask, diffBoards, DOT, planRollover, readBoard, rollover, updateTask, type TaskFields } from '../src/excel/board';
import { Workbook } from '../src/excel/xlsx';
import { ChantierDB, db } from '../src/data/db';
import { editBoard, getBoard, hasUnexported, importBoard, markExported, revertBoard } from '../src/data/boardRepo';
import { buildBackup, parseBackup, restoreBackup, wipeAll } from '../src/exports/backup';
import { fixtureWorkbook } from './boardFixture';

const empty: TaskFields = { lot: '', zone: '', task: '', start: {}, end: {}, weeks: ['', '', '', '', ''], status: 'À faire', who: '', what: '', when: {} };
const f = fixtureWorkbook();
const sheet = (d: Uint8Array) => strFromU8(unzipSync(d)['xl/worksheets/sheet1.xml']);

describe('tableau de visibilité Excel', () => {
  it('lit les colonnes, les entreprises fusionnées, les dates et le texte libre', () => {
    const b = readBoard(f);
    expect(b.weeks.map((w) => w.num)).toEqual([48, 49, 50, 51, 52]);
    expect(b.tasks.map((t) => [t.row, t.company, t.task])).toEqual([[6, 'ALFA', 'Pose réseaux'], [7, 'ALFA', 'Essais'], [9, 'BRAVO', 'Supports'], [10, 'BRAVO', 'Reprises']]);
    expect(b.tasks[0].start).toEqual({ date: '2026-11-23' });
    expect(b.tasks[1].start).toEqual({ text: 'à confirmer' });
  });
  it('une modification ne touche que les cellules changées ; les autres parties restent identiques', () => {
    const t = readBoard(f).tasks[0];
    const out = updateTask(f, 6, { ...t, status: 'Terminé', end: { date: '2026-12-04' }, weeks: [DOT, DOT, DOT, '', ''], what: 'A <&> "B"' });
    const got = readBoard(out).tasks[0];
    expect(got).toMatchObject({ status: 'Terminé', end: { date: '2026-12-04' }, weeks: [DOT, DOT, DOT, '', ''], what: 'A <&> "B"' });
    for (const [name, bytes] of Object.entries(unzipSync(f))) if (name !== 'xl/worksheets/sheet1.xml' && name !== 'xl/styles.xml') expect(unzipSync(out)[name]).toEqual(bytes);
    const wb = new Workbook(out);
    expect(wb.isDateStyle(wb.style(6, 6))).toBe(true);           // la nouvelle date s'affiche comme une date
    expect(wb.fontOf(wb.style(6, 9))).toBe('1');                 // le nouveau point est bleu comme les autres
    expect(updateTask(f, 6, t)).toBeDefined();
    expect(sheet(updateTask(f, 6, t))).toBe(sheet(new Workbook(f).toBytes()));
  });
  it('ajoute dans une ligne libre, puis insère en décalant fusions, listes et couleurs', () => {
    const first = addTask(f, 'ALFA', { ...empty, task: 'Nouvelle 1' });
    expect(first.row).toBe(8);
    const second = addTask(first.data, 'ALFA', { ...empty, task: 'Nouvelle 2' });
    const b = readBoard(second.data);
    expect(b.tasks.map((t) => `${t.company}:${t.task}`)).toEqual(['ALFA:Pose réseaux', 'ALFA:Essais', 'ALFA:Nouvelle 2', 'ALFA:Nouvelle 1', 'BRAVO:Supports', 'BRAVO:Reprises']);
    const xml = sheet(second.data);
    expect(xml).toContain('<mergeCell ref="A6:A9"/>'); expect(xml).toContain('<mergeCell ref="A10:A11"/>');
    expect(xml).toContain('<conditionalFormatting sqref="L6:L11">'); expect(xml).toContain('sqref="L6:L11"><formula1>');
    expect(xml).toContain('<dimension ref="A1:O11"/>');
  });
  it('ajoute une nouvelle entreprise en bas du tableau', () => {
    const out = addTask(f, 'CHARLIE', { ...empty, task: 'Première' });
    expect(out.row).toBe(11);
    expect(readBoard(out.data).tasks.at(-1)).toMatchObject({ company: 'CHARLIE', task: 'Première' });
    expect(sheet(out.data)).toContain('L6:L10 L11');
  });
  it('vide une ligne sans la supprimer', () => {
    const out = clearTask(f, 7);
    expect(readBoard(out).tasks.map((t) => t.row)).toEqual([6, 9, 10]);
    expect(sheet(out)).toContain('<row r="7"');
  });
  it('passe à la semaine suivante, y compris la semaine 53 de 2026', () => {
    const plan = planRollover(readBoard(f), '2026-11-28');
    expect(plan.weeks.at(-1)).toEqual({ label: 'Semaine 53', range: '28/12 - 01/01' });
    expect(plan.leaving).toHaveLength(1);
    const b = readBoard(rollover(f, '2026-11-28'));
    expect(b.weeks.map((w) => w.num)).toEqual([49, 50, 51, 52, 53]);
    expect(b).toMatchObject({ currentWeek: '49', currentRange: '30/11 au 04/12', statusTitle: 'ETAT le 28/11' });
    expect(b.tasks.map((t) => t.weeks.map((w) => (w ? 1 : 0)).join(''))).toEqual(['10000', '10000', '00000', '01000']);
  });
  it('liste les différences, même après insertion de lignes', () => {
    expect(diffBoards(readBoard(f), readBoard(f))).toEqual([]);
    const a = addTask(f, 'ALFA', { ...empty, task: 'X1' }).data; const b = addTask(a, 'ALFA', { ...empty, task: 'X2' }).data;
    expect(diffBoards(readBoard(f), readBoard(b)).sort()).toEqual(['ALFA · X1 : ajoutée', 'ALFA · X2 : ajoutée']);
    const t = readBoard(f).tasks[2];
    expect(diffBoards(readBoard(f), readBoard(updateTask(f, 9, { ...t, status: 'Terminé' })))).toEqual(['BRAVO · Supports : état À faire → Terminé']);
  });
  it('refuse un fichier qui ne ressemble pas au tableau', () => {
    expect(() => readBoard(new TextEncoder().encode('pas un excel'))).toThrow(/Excel/);
  });
});

describe('stockage du tableau sur l\'appareil', () => {
  beforeEach(async () => { await wipeAll(); });
  const buf = () => new Uint8Array(f).buffer as ArrayBuffer;
  const finish = async () => editBoard((d) => updateTask(d, 6, { ...readBoard(d).tasks[0], status: 'Terminé' }));
  it('suit les modifications non exportées et permet de revenir au fichier importé', async () => {
    await importBoard('t.xlsx', buf()); expect(hasUnexported((await getBoard())!)).toBe(false);
    await finish(); expect(hasUnexported((await getBoard())!)).toBe(true);
    await markExported((await getBoard())!.changedAt); expect(hasUnexported((await getBoard())!)).toBe(false);
    await revertBoard(); expect(readBoard((await getBoard())!.data).tasks[0].status).toBe('En cours');
  });
  it('est inclus dans la sauvegarde ; une ancienne sauvegarde ne l\'efface pas', async () => {
    await importBoard('t.xlsx', buf()); await finish();
    const json = await buildBackup(); await wipeAll(); await restoreBackup(parseBackup(json), 'replace');
    expect(readBoard((await getBoard())!.data).tasks[0].status).toBe('Terminé');
    expect(readBoard((await getBoard())!.original).tasks[0].status).toBe('En cours');
    const old = JSON.parse(json); delete old.tables.boards;
    await restoreBackup(parseBackup(JSON.stringify(old)), 'replace');
    expect(await db.boards.count()).toBe(1);
  });
  it('la mise à jour de la base (version 1 → 2) conserve les données existantes', async () => {
    const name = 'migration-test';
    const v1 = new Dexie(name); v1.version(1).stores({ companies: 'id,name', lookAhead: 'id,startDate,companyId', meta: 'key' });
    await v1.table('companies').add({ id: 'c1', name: 'ALFA' }); await v1.table('lookAhead').add({ id: 'l1', title: 'Ancienne ligne', startDate: '2026-12-01' }); v1.close();
    const v2 = new ChantierDB(name); await v2.open();
    expect(await v2.companies.count()).toBe(1); expect((await v2.lookAhead.get('l1'))?.title).toBe('Ancienne ligne'); expect(await v2.boards.count()).toBe(0);
    await v2.delete();
  });
});
