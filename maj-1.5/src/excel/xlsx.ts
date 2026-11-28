/**
 * Lecture et retouche d'un classeur .xlsx sans le reconstruire : seules les cellules modifiées
 * sont réécrites, le reste (couleurs, images, listes, fusions, métadonnées) est recopié tel quel.
 */
import { strFromU8, strToU8, unzipSync, zipSync, type Unzipped } from 'fflate';

export interface Cell { ref: string; col: number; style: number; type?: string; inner: string }
export interface Row { n: number; attrs: string; cells: Map<number, Cell> }
export interface Merge { c1: number; r1: number; c2: number; r2: number }

export const colNum = (s: string) => [...s].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
export const colName = (n: number): string => (n > 26 ? colName(Math.floor((n - 1) / 26)) : '') + String.fromCharCode(65 + ((n - 1) % 26));
const splitRef = (ref: string) => { const m = /^([A-Z]+)(\d+)$/.exec(ref)!; return { col: colNum(m[1]), row: Number(m[2]) }; };

const unescapeXml = (s: string) => s.replace(/&(#x?[0-9a-fA-F]+|lt|gt|amp|quot|apos);/g, (_, e: string) =>
  e[0] === '#' ? String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1)))
    : ({ lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" } as Record<string, string>)[e]).replace(/_x000D_/g, '');
export const escapeXml = (s: string) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const attr = (tag: string, name: string) => new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(tag)?.[1];
const textRuns = (xml: string) => [...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?(?:\/>|>([\s\S]*?)<\/t>)/g)].map((m) => unescapeXml(m[1] ?? '')).join('');

/** Dates Excel : nombre de jours depuis le 30/12/1899. */
export const serialToIso = (n: number) => new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 86400000).toISOString().slice(0, 10);
export const isoToSerial = (iso: string) => Math.round((Date.parse(`${iso}T00:00:00Z`) - Date.UTC(1899, 11, 30)) / 86400000);

export class Workbook {
  private files: Unzipped;
  private sheetPath: string;
  private head: string; private tail: string;
  private strings: string[];
  private styles: string;
  private xfs: string[];
  rows = new Map<number, Row>();
  merges: Merge[] = [];

  constructor(data: ArrayBuffer | Uint8Array) {
    try { this.files = unzipSync(data instanceof Uint8Array ? data : new Uint8Array(data)); }
    catch { throw new Error("Ce fichier n'est pas un classeur Excel (.xlsx) lisible."); }
    const read = (p: string) => (this.files[p] ? strFromU8(this.files[p]) : '');
    const wb = read('xl/workbook.xml'); const rels = read('xl/_rels/workbook.xml.rels');
    const rid = /<sheet\b[^>]*\br:id="([^"]+)"/.exec(wb)?.[1];
    const rel = [...rels.matchAll(/<Relationship\b[^>]*>/g)].map((m) => m[0]).find((t) => attr(t, 'Id') === rid);
    const target = rel && attr(rel, 'Target');
    this.sheetPath = target ? (target.startsWith('/') ? target.slice(1) : `xl/${target}`) : '';
    const sheet = read(this.sheetPath);
    const data0 = /<sheetData\s*(?:\/>|>([\s\S]*?)<\/sheetData>)/.exec(sheet);
    if (!data0) throw new Error("Ce fichier n'est pas un classeur Excel (.xlsx) lisible.");
    this.head = sheet.slice(0, data0.index); this.tail = sheet.slice(data0.index + data0[0].length);
    this.strings = [...read('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>|<si\/>/g)].map((m) => textRuns(m[1] ?? ''));
    this.styles = read('xl/styles.xml');
    this.xfs = [...(/<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(this.styles)?.[1] ?? '').matchAll(/<xf\b[^>]*?(?:\/>|>[\s\S]*?<\/xf>)/g)].map((m) => m[0]);
    for (const m of (data0[1] ?? '').matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
      const n = Number(attr(m[1], 'r'));
      if (!n) throw new Error('Structure de feuille non prise en charge (lignes sans numéro).');
      const cells = new Map<number, Cell>();
      for (const c of (m[2] ?? '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const ref = attr(c[1], 'r')!; const col = splitRef(ref).col;
        cells.set(col, { ref, col, style: Number(attr(c[1], 's') ?? 0), type: attr(c[1], 't'), inner: c[2] ?? '' });
      }
      this.rows.set(n, { n, attrs: m[1].replace(/\s*\br="\d+"/, ''), cells });
    }
    this.merges = [...this.tail.matchAll(/<mergeCell ref="([A-Z]+\d+):([A-Z]+\d+)"\s*\/>/g)].map((m) => {
      const a = splitRef(m[1]); const b = splitRef(m[2]); return { c1: a.col, r1: a.row, c2: b.col, r2: b.row };
    });
  }

  get lastRow() { return Math.max(0, ...this.rows.keys()); }

  /** Valeur affichable : texte, nombre ou undefined. */
  value(row: number, col: number): string | number | undefined {
    const c = this.rows.get(row)?.cells.get(col);
    if (!c) return undefined;
    if (c.type === 'inlineStr') return textRuns(c.inner) || undefined;
    const v = /<v>([\s\S]*?)<\/v>/.exec(c.inner)?.[1];
    if (v === undefined) return undefined;
    if (c.type === 's') return this.strings[Number(v)] || undefined;
    if (c.type === 'str' || c.type === 'e' || c.type === 'd') return unescapeXml(v);
    return Number(v);
  }
  text(row: number, col: number) { const v = this.value(row, col); return v === undefined ? '' : String(v).trim(); }
  style(row: number, col: number) { return this.rows.get(row)?.cells.get(col)?.style ?? 0; }

  private cell(row: number, col: number): Cell {
    let r = this.rows.get(row);
    if (!r) { r = { n: row, attrs: '', cells: new Map() }; this.rows.set(row, r); }
    let c = r.cells.get(col);
    if (!c) { c = { ref: `${colName(col)}${row}`, col, style: 0, inner: '' }; r.cells.set(col, c); }
    return c;
  }
  setText(row: number, col: number, text: string) {
    const c = this.cell(row, col);
    if (!text) { c.type = undefined; c.inner = ''; return; }
    c.type = 'inlineStr'; c.inner = `<is><t xml:space="preserve">${escapeXml(text)}</t></is>`;
  }
  setNumber(row: number, col: number, n: number) { const c = this.cell(row, col); c.type = undefined; c.inner = `<v>${n}</v>`; }
  /** Écrit une vraie date Excel, en gardant l'apparence de la cellule. */
  setDate(row: number, col: number, iso: string) {
    this.setNumber(row, col, isoToSerial(iso));
    const c = this.cell(row, col);
    if (!this.isDateStyle(c.style)) c.style = this.derive(c.style, { numFmtId: '16', applyNumberFormat: '1' });
  }
  isDateStyle(style: number) {
    const id = Number(attr(this.xfs[style]?.match(/<xf\b[^>]*>/)?.[0] ?? '', 'numFmtId') ?? 0);
    if ((id >= 14 && id <= 22) || (id >= 45 && id <= 47)) return true;
    const code = [...this.styles.matchAll(/<numFmt\b[^>]*>/g)].map((m) => m[0]).find((t) => Number(attr(t, 'numFmtId')) === id);
    return !!code && /[dmy]/i.test(unescapeXml(attr(code, 'formatCode') ?? '').replace(/\[[^\]]*\]|"[^"]*"|\\./g, ''));
  }
  fontOf(style: number) { return attr(this.xfs[style]?.match(/<xf\b[^>]*>/)?.[0] ?? '', 'fontId') ?? '0'; }
  /** Variante d'un style (même fond et mêmes bordures) avec quelques attributs changés. */
  derive(style: number, changes: Record<string, string>): number {
    let xf = this.xfs[style] ?? '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>';
    for (const [k, v] of Object.entries(changes)) {
      const re = new RegExp(`(\\s${k}=")[^"]*(")`);
      xf = re.test(xf) ? xf.replace(re, `$1${v}$2`) : xf.replace(/^<xf\b/, `<xf ${k}="${v}"`);
    }
    const found = this.xfs.indexOf(xf);
    if (found >= 0) return found;
    this.xfs.push(xf);
    return this.xfs.length - 1;
  }
  setStyle(row: number, col: number, style: number) { this.cell(row, col).style = style; }

  /**
   * Insère une ligne vide à la position `at`, copiée (mise en forme seulement) de la ligne `like`.
   * Décale les lignes suivantes, les fusions, les listes déroulantes et les mises en forme conditionnelles.
   */
  insertRow(at: number, like: number) {
    if (/<f[\s>]/.test([...this.rows.values()].flatMap((r) => [...r.cells.values()].map((c) => c.inner)).join('')))
      throw new Error('Cette feuille contient des formules : ajoutez la ligne dans Excel, puis réimportez le fichier.');
    const model = this.rows.get(like);
    const shifted = new Map<number, Row>();
    for (const [n, r] of [...this.rows].sort((a, b) => a[0] - b[0])) {
      const m = n >= at ? n + 1 : n;
      if (m !== n) for (const c of r.cells.values()) c.ref = `${colName(c.col)}${m}`;
      r.n = m; shifted.set(m, r);
    }
    const cells = new Map<number, Cell>();
    for (const c of model?.cells.values() ?? []) cells.set(c.col, { ref: `${colName(c.col)}${at}`, col: c.col, style: c.style, inner: '' });
    shifted.set(at, { n: at, attrs: (model?.attrs ?? '').replace(/\s*\bthick(Top|Bot)="1"/g, ''), cells });
    this.rows = new Map([...shifted].sort((a, b) => a[0] - b[0]));
    this.merges = this.merges.map((g) => ({ ...g, r1: g.r1 >= at ? g.r1 + 1 : g.r1, r2: g.r2 >= at ? g.r2 + 1 : g.r2 }));
    // La nouvelle ligne hérite des listes et couleurs conditionnelles qui s'appliquent à la ligne modèle.
    const likeNow = like >= at ? like + 1 : like;
    const sqref = (list: string) => list.split(/\s+/).flatMap((part) => {
      const [a, b = a] = part.split(':'); const s = splitRef(a); const e = splitRef(b);
      const down = (n: number) => (n >= at ? Math.min(n + 1, 1048576) : n);
      const r1 = down(s.row); const r2 = down(e.row);
      const out = [r1 === r2 && s.col === e.col ? `${colName(s.col)}${r1}` : `${colName(s.col)}${r1}:${colName(e.col)}${r2}`];
      const covers = r1 <= at && r2 >= at;
      if (!covers && r1 <= likeNow && r2 >= likeNow) out.push(s.col === e.col ? `${colName(s.col)}${at}` : `${colName(s.col)}${at}:${colName(e.col)}${at}`);
      return out;
    }).join(' ');
    this.tail = this.tail.replace(/(<(?:conditionalFormatting|dataValidation)\b[^>]*?\ssqref=")([^"]+)(")/g, (_, a, list, b) => a + sqref(list) + b);
    this.head = this.head.replace(/(<dimension ref="[A-Z]+\d+:[A-Z]+)(\d+)(")/, (_, a, n, b) => a + Math.max(Number(n) + 1, at) + b);
  }

  /** Options de la liste déroulante qui couvre une colonne. */
  listOptions(col: number): string[] {
    const out: string[] = [];
    for (const m of this.tail.matchAll(/<dataValidation\b([^>]*)>([\s\S]*?)<\/dataValidation>/g)) {
      if (attr(m[1], 'type') !== 'list') continue;
      if (!(attr(m[1], 'sqref') ?? '').split(/\s+/).some((p) => splitRef(p.split(':')[0]).col === col)) continue;
      const f = unescapeXml(/<formula1>([\s\S]*?)<\/formula1>/.exec(m[2])?.[1] ?? '');
      if (f.startsWith('"')) for (const o of f.slice(1, -1).split(',')) if (!out.includes(o)) out.push(o);
    }
    return out;
  }

  toBytes(): Uint8Array {
    const rows = [...this.rows.values()].sort((a, b) => a.n - b.n).map((r) => {
      const cells = [...r.cells.values()].sort((a, b) => a.col - b.col).map((c) => {
        const t = c.type ? ` t="${c.type}"` : '';
        return c.inner ? `<c r="${c.ref}" s="${c.style}"${t}>${c.inner}</c>` : `<c r="${c.ref}" s="${c.style}"/>`;
      }).join('');
      return cells ? `<row r="${r.n}"${r.attrs}>${cells}</row>` : `<row r="${r.n}"${r.attrs}/>`;
    }).join('');
    const merges = this.merges.map((g) => `<mergeCell ref="${colName(g.c1)}${g.r1}:${colName(g.c2)}${g.r2}"/>`).join('');
    const tail = this.merges.length
      ? /<mergeCells\b/.test(this.tail) ? this.tail.replace(/<mergeCells\b[^>]*>[\s\S]*?<\/mergeCells>/, `<mergeCells count="${this.merges.length}">${merges}</mergeCells>`)
        : `<mergeCells count="${this.merges.length}">${merges}</mergeCells>${this.tail}`
      : this.tail;
    const files: Unzipped = { ...this.files, [this.sheetPath]: strToU8(`${this.head}<sheetData>${rows}</sheetData>${tail}`) };
    if (this.styles) files['xl/styles.xml'] = strToU8(this.styles.replace(/<cellXfs\b[^>]*>[\s\S]*?<\/cellXfs>/, () => `<cellXfs count="${this.xfs.length}">${this.xfs.join('')}</cellXfs>`));
    return zipSync(files, { level: 6 });
  }
}
