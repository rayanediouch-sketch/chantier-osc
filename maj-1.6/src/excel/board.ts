/** « Tableau de visibilité » : le planning hebdomadaire Excel, reconnu d'après ses en-têtes. */
import { addDays, isoWeek, weekStart } from '../logic/dates';
import { Workbook, serialToIso } from './xlsx';

export interface DateCell { date?: string; text?: string }
export interface BoardTask {
  row: number; company: string; lot: string; zone: string; task: string;
  start: DateCell; end: DateCell; weeks: string[]; status: string; who: string; what: string; when: DateCell;
}
export interface WeekColumn { col: number; label: string; range: string; num?: number }
export interface Board {
  weeks: WeekColumn[]; tasks: BoardTask[]; companies: string[]; statuses: string[];
  currentWeek: string; currentRange: string; statusTitle: string;
}
interface Layout {
  header: number; company: number; lot: number; zone: number; task: number; start: number; end: number;
  status: number; who: number; what: number; when: number; weeks: number[];
}
export const DOT = '●';
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

function layout(wb: Workbook): Layout {
  for (let r = 2; r <= Math.min(30, wb.lastRow); r++) {
    if (norm(wb.text(r, 1)) !== 'entreprise') continue;
    const cols = Array.from({ length: 40 }, (_, i) => i + 1);
    const find = (...names: string[]) => cols.find((c) => names.some((n) => norm(wb.text(r, c)).startsWith(n)));
    const lot = find('lot'); const zone = find('zone'); const task = find('tache'); const start = find('debut'); const end = find('fin'); const who = find('qui'); const what = find('quoi'); const when = find('quand');
    const status = cols.find((c) => norm(wb.text(r - 1, c)).startsWith('etat') || norm(wb.text(r, c)).startsWith('etat'));
    const weeks = cols.filter((c) => /^semaine \d+/.test(norm(wb.text(r - 1, c))));
    if (lot && zone && task && start && end && who && what && when && status && weeks.length)
      return { header: r, company: 1, lot, zone, task, start, end, status, who, what, when, weeks };
  }
  throw new Error("Ce fichier ne ressemble pas au tableau de visibilité : je cherche les colonnes Entreprise, Lot, Zone, Tâche, Début, Fin, Semaine…, ETAT, QUI, QUOI, QUAND.");
}

const dateCell = (wb: Workbook, r: number, c: number): DateCell => {
  const v = wb.value(r, c);
  if (typeof v === 'number') return v > 20000 && v < 80000 ? { date: serialToIso(v) } : { text: String(v) };
  return v?.trim() ? { text: v.trim() } : {};
};
/** Nom d'entreprise : porté par la première cellule du bloc fusionné, ou répété. */
function companyAt(wb: Workbook, row: number, col: number): string {
  const g = wb.merges.find((m) => m.c1 === col && m.r1 <= row && m.r2 >= row);
  return wb.text(g ? g.r1 : row, col).replace(/\s+/g, ' ');
}

export function readBoard(data: ArrayBuffer | Uint8Array | Workbook): Board {
  const wb = data instanceof Workbook ? data : new Workbook(data);
  const L = layout(wb); const tasks: BoardTask[] = []; const companies: string[] = [];
  let company = '';
  for (let r = L.header + 1; r <= wb.lastRow; r++) {
    const own = companyAt(wb, r, L.company);
    if (own) company = own;
    const t: BoardTask = {
      row: r, company, lot: wb.text(r, L.lot), zone: wb.text(r, L.zone), task: wb.text(r, L.task),
      start: dateCell(wb, r, L.start), end: dateCell(wb, r, L.end), weeks: L.weeks.map((c) => wb.text(r, c)),
      status: wb.text(r, L.status), who: wb.text(r, L.who), what: wb.text(r, L.what), when: dateCell(wb, r, L.when),
    };
    if (company && !companies.includes(company)) companies.push(company);
    if (!isBlank(t)) tasks.push(t);
  }
  const statuses = wb.listOptions(L.status);
  for (const t of tasks) if (t.status && !statuses.some((s) => norm(s) === norm(t.status))) statuses.push(t.status);
  const weeks = L.weeks.map((col) => { const label = wb.text(L.header - 1, col); return { col, label, range: wb.text(L.header, col), num: Number(/\d+/.exec(label)?.[0]) || undefined }; });
  // « Semaine actuelle : » suivi du numéro puis des dates.
  let currentWeek = ''; let currentRange = '';
  for (let r = 1; r < L.header; r++) if (norm(wb.text(r, 1)).startsWith('semaine actuelle')) { currentWeek = wb.text(r, 2); currentRange = wb.text(r, 3); }
  return { weeks, tasks, companies, statuses: statuses.length ? statuses : ['À faire', 'En cours', 'Bloqué', 'Terminé'], currentWeek, currentRange, statusTitle: wb.text(L.header - 1, L.status) };
}

export const isBlank = (t: BoardTask) => !t.lot && !t.zone && !t.task && !t.status && !t.who && !t.what && !t.when.date && !t.when.text
  && !t.start.date && !t.start.text && !t.end.date && !t.end.text && t.weeks.every((w) => !w);
export const sameStatus = (a: string, b: string) => norm(a) === norm(b);

export type TaskFields = Omit<BoardTask, 'row' | 'company'>;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** N'écrit que les cellules réellement changées. */
function writeFields(wb: Workbook, L: Layout, row: number, before: TaskFields | undefined, next: TaskFields) {
  const text = (col: number, key: 'lot' | 'zone' | 'task' | 'status' | 'who' | 'what') => { if (!before ? next[key] : before[key] !== next[key].trim()) wb.setText(row, col, next[key].trim()); };
  text(L.lot, 'lot'); text(L.zone, 'zone'); text(L.task, 'task'); text(L.status, 'status'); text(L.who, 'who'); text(L.what, 'what');
  for (const [col, key] of [[L.start, 'start'], [L.end, 'end'], [L.when, 'when']] as const) {
    const v = next[key];
    if (before ? same(before[key], v) : !v.date && !v.text) continue;
    if (v.date) wb.setDate(row, col, v.date); else wb.setText(row, col, v.text?.trim() ?? '');
  }
  L.weeks.forEach((col, i) => { if ((before?.weeks[i] ?? '') !== (next.weeks[i] ?? '')) setMark(wb, L, row, col, next.weeks[i] ?? ''); });
}
/** Un nouveau point reprend la police (bleue, grande) des points existants, sans changer le fond de la case. */
function setMark(wb: Workbook, L: Layout, row: number, col: number, mark: string) {
  if (mark === DOT) {
    const fonts = new Map<string, number>();
    for (let r = L.header + 1; r <= wb.lastRow; r++) for (const c of L.weeks) if (wb.text(r, c) === DOT) { const f = wb.fontOf(wb.style(r, c)); fonts.set(f, (fonts.get(f) ?? 0) + 1); }
    const font = [...fonts].sort((a, b) => b[1] - a[1])[0]?.[0];
    const style = wb.style(row, col);
    if (font && wb.fontOf(style) !== font) wb.setStyle(row, col, wb.derive(style, { fontId: font, applyFont: '1' }));
  }
  wb.setText(row, col, mark);
}

export function updateTask(data: ArrayBuffer | Uint8Array, row: number, next: TaskFields): Uint8Array {
  const wb = new Workbook(data); const L = layout(wb);
  const before = readBoard(wb).tasks.find((t) => t.row === row);
  if (!before) throw new Error("Cette ligne n'existe plus : rechargez le tableau.");
  writeFields(wb, L, row, before, next);
  return wb.toBytes();
}
/** La ligne est vidée mais conservée, comme dans Excel (« effacer le contenu »). */
export function clearTask(data: ArrayBuffer | Uint8Array, row: number) {
  return updateTask(data, row, { lot: '', zone: '', task: '', start: {}, end: {}, weeks: [], status: '', who: '', what: '', when: {} });
}

/** Ajoute une tâche dans le bloc de l'entreprise : ligne libre si possible, sinon nouvelle ligne. */
export function addTask(data: ArrayBuffer | Uint8Array, company: string, fields: TaskFields): { data: Uint8Array; row: number } {
  const wb = new Workbook(data); const L = layout(wb); const name = company.trim();
  if (!name) throw new Error("Choisissez l'entreprise.");
  const board = readBoard(wb); const used = new Set(board.tasks.map((t) => t.row));
  const rowsOf: number[] = []; let current = '';
  for (let r = L.header + 1; r <= wb.lastRow; r++) { current = companyAt(wb, r, L.company) || current; if (norm(current) === norm(name)) rowsOf.push(r); }
  let row = rowsOf.find((r) => !used.has(r));
  if (row === undefined && rowsOf.length) {
    const last = rowsOf[rowsOf.length - 1];
    const merge = wb.merges.find((m) => m.c1 === L.company && m.r1 <= last && m.r2 >= last);
    if (rowsOf.length >= 2) {
      // Juste avant la dernière ligne du bloc : la bordure de fin reste à sa place, la fusion s'agrandit seule.
      row = last;
      wb.insertRow(row, last - 1);
    } else {
      row = last + 1;
      wb.insertRow(row, last);
      if (merge) wb.merges = wb.merges.map((m) => (m.c1 === L.company && m.r1 === merge.r1 ? { ...m, r2: row! } : m));
      else wb.merges.push({ c1: L.company, c2: L.company, r1: last, r2: row });
    }
  } else if (row === undefined) {
    const last = Math.max(L.header, ...board.tasks.map((t) => t.row), ...wb.merges.filter((m) => m.c1 === L.company).map((m) => m.r2));
    row = last + 1;
    if (!wb.rows.has(row) || wb.text(row, L.company)) wb.insertRow(row, last);
    else for (const [col, c] of wb.rows.get(last)?.cells ?? []) wb.setStyle(row, col, c.style);
    const prev = wb.merges.find((m) => m.c1 === L.company && m.r2 === last);
    wb.setStyle(row, L.company, wb.style(prev ? prev.r1 : last, L.company));
    wb.setText(row, L.company, name);
  }
  writeFields(wb, L, row, undefined, fields);
  return { data: wb.toBytes(), row };
}

const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
export interface Rollover { weeks: { label: string; range: string }[]; currentWeek: number; currentRange: string; statusTitle: string; leaving: BoardTask[] }
/** Date du lundi correspondant à la première colonne (l'année est déduite de la date du jour). */
function firstMonday(board: Board, today: string): string {
  const first = board.weeks[0].num;
  if (!first) throw new Error('Numéro de semaine introuvable dans la première colonne.');
  const base = weekStart(today);
  for (let i = 0; i <= 53; i++) for (const d of [addDays(base, -7 * i), addDays(base, 7 * i)]) if (isoWeek(d) === first) return d;
  throw new Error('Numéro de semaine non reconnu.');
}
/** Ce que donnerait le passage à la semaine suivante (affiché avant de confirmer). */
export function planRollover(board: Board, today: string): Rollover {
  const monday = addDays(firstMonday(board, today), 7);
  const weeks = board.weeks.map((w, i) => {
    const from = addDays(monday, i * 7);
    // Une semaine déjà présente garde son intitulé (jours fériés saisis à la main).
    return board.weeks[i + 1] ? { label: board.weeks[i + 1].label, range: board.weeks[i + 1].range } : { label: `Semaine ${isoWeek(from)}`, range: `${dm(from)} - ${dm(addDays(from, 4))}` };
  });
  return {
    weeks, currentWeek: isoWeek(monday), currentRange: `${dm(monday)} au ${dm(addDays(monday, 4))}`,
    statusTitle: /\d{1,2}\/\d{1,2}/.test(board.statusTitle) ? board.statusTitle.replace(/\d{1,2}\/\d{1,2}(\/\d{2,4})?/, dm(today)) : board.statusTitle,
    leaving: board.tasks.filter((t) => t.weeks[0] && t.weeks.slice(1).every((w) => !w) && !sameStatus(t.status, 'Terminé')),
  };
}
export function rollover(data: ArrayBuffer | Uint8Array, today: string): Uint8Array {
  const wb = new Workbook(data); const L = layout(wb); const board = readBoard(wb); const plan = planRollover(board, today);
  for (let r = L.header + 1; r <= wb.lastRow; r++) {
    const marks = L.weeks.map((c) => wb.text(r, c));
    L.weeks.forEach((col, i) => { const next = marks[i + 1] ?? ''; if (next !== marks[i]) setMark(wb, L, r, col, next); });
  }
  L.weeks.forEach((col, i) => { wb.setText(L.header - 1, col, plan.weeks[i].label); wb.setText(L.header, col, plan.weeks[i].range); });
  for (let r = 1; r < L.header; r++) if (norm(wb.text(r, 1)).startsWith('semaine actuelle')) {
    if (typeof wb.value(r, 2) === 'number') wb.setNumber(r, 2, plan.currentWeek); else wb.setText(r, 2, String(plan.currentWeek));
    wb.setText(r, 3, plan.currentRange);
  }
  // L'en-tête « ETAT le … » peut être sur la ligne des semaines (cellule fusionnée).
  if (plan.statusTitle !== board.statusTitle) wb.setText(L.header - 1, L.status, plan.statusTitle);
  return wb.toBytes();
}

/** Différences entre deux versions du tableau, pour ne rien écraser sans le voir. */
export function diffBoards(from: Board, to: Board): string[] {
  const name = (t: BoardTask) => `${t.company} · ${t.task || t.lot || 'ligne ' + t.row}`;
  const key = (t: BoardTask) => [t.company, t.lot, t.zone, t.task].map(norm).join('|');
  const show = (d: DateCell) => (d.date ? `${dm(d.date)}/${d.date.slice(0, 4)}` : d.text || 'vide');
  const out: string[] = []; const left = [...from.tasks]; const unmatched: BoardTask[] = [];
  const marks = (b: Board, t: BoardTask) => b.weeks.map((w, i) => (t.weeks[i] ? `S${w.num ?? i + 1}` : '')).filter(Boolean).join(' ') || 'aucune';
  const compare = (a: BoardTask, b: BoardTask) => {
    const changes: string[] = [];
    if (key(a) !== key(b)) changes.push('intitulé, lot ou zone modifié');
    if (a.status !== b.status) changes.push(`état ${a.status || 'vide'} → ${b.status || 'vide'}`);
    if (!same(a.start, b.start)) changes.push(`début ${show(a.start)} → ${show(b.start)}`);
    if (!same(a.end, b.end)) changes.push(`fin ${show(a.end)} → ${show(b.end)}`);
    if (marks(from, a) !== marks(to, b)) changes.push(`semaines ${marks(from, a)} → ${marks(to, b)}`);
    if (a.who !== b.who || a.what !== b.what || !same(a.when, b.when)) changes.push('QUI / QUOI / QUAND modifié');
    if (changes.length) out.push(`${name(b)} : ${changes.join(', ')}`);
  };
  for (const b of to.tasks) {
    const same4 = left.filter((a) => key(a) === key(b));
    const a = same4.find((x) => x.row === b.row) ?? same4[0];
    if (a) { left.splice(left.indexOf(a), 1); compare(a, b); } else unmatched.push(b);
  }
  for (const b of unmatched) {
    const a = left.find((x) => x.row === b.row && norm(x.company) === norm(b.company));
    if (a) { left.splice(left.indexOf(a), 1); compare(a, b); } else out.push(`${name(b)} : ajoutée`);
  }
  for (const a of left) out.push(`${name(a)} : absente de la nouvelle version`);
  if (!same(from.weeks.map((w) => w.label), to.weeks.map((w) => w.label))) out.unshift(`Semaines affichées : ${from.weeks[0]?.label} → ${to.weeks[0]?.label}`);
  return out;
}
