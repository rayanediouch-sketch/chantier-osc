/** Règles de lecture d'un bon (texte reconnu ou collé). Ce sont des propositions : rien n'est enregistré ici. */
import type { Material, SlipKind } from '../data/models';

export const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[’']/g, ' ').replace(/(\d),(\d)/g, '$1.$2').replace(/[^a-z0-9.]+/g, ' ').replace(/(^|\s)\.+|\.+(?=\s|$)/g, '$1').trim();
const words = (s: string) => norm(s).split(' ').filter(Boolean).map((w) => (/^\d+\.\d+$/.test(w) ? String(Number(w)) : w.length > 3 && !/\d/.test(w) ? w.replace(/[sx]$/, '') : w));
/** « 4,50 » et « 4.5 » désignent la même dimension. */
const numbers = (s: string) => (norm(s).match(/\d+(\.\d+)?/g) ?? []).map(Number).sort((a, b) => a - b).join('|');
const grams = (s: string) => { const t = ` ${words(s).join(' ')} `; const out: string[] = []; for (let i = 0; i < t.length - 1; i++) out.push(t.slice(i, i + 2)); return out; };

/** Ressemblance entre 0 et 1. Des dimensions différentes ne peuvent jamais donner un rapprochement sûr. */
export function similarity(a: string, b: string): number {
  if (!norm(a) || !norm(b)) return 0;
  if (words(a).join(' ') === words(b).join(' ')) return 1;
  const x = grams(a); const rest = grams(b); const total = x.length + rest.length; let common = 0;
  for (const g of x) { const i = rest.indexOf(g); if (i >= 0) { common++; rest.splice(i, 1); } }
  const dice = (2 * common) / total;
  const na = numbers(a); const nb = numbers(b);
  return na === nb ? dice : na && nb ? dice * 0.5 : dice * 0.8;
}

export interface Match { sure?: string; suggestions: string[] }
export function matchMaterial(text: string, materials: Material[]): Match {
  const squash = (s: string) => norm(s).replace(/[ .]/g, '');
  const byCode = materials.filter((m) => m.code && squash(m.code).length >= 4 && squash(text).includes(squash(m.code)));
  if (byCode.length) { const best = byCode.sort((a, b) => b.code!.length - a.code!.length)[0]; return { sure: best.id, suggestions: [best.id] }; }
  const scored = materials.map((m) => ({ id: m.id, score: Math.max(...[m.name, ...m.aliases].map((n) => similarity(text, n))), num: [m.name, ...m.aliases].some((n) => numbers(n) === numbers(text)) }))
    .filter((x) => x.score >= 0.4).sort((a, b) => b.score - a.score);
  const [first, second] = scored;
  const sure = first && first.score >= 0.75 && first.num && (!second || first.score - second.score >= 0.08) ? first.id : undefined;
  return { sure, suggestions: scored.slice(0, 3).map((x) => x.id) };
}

export interface ReadLine { read: string; label: string; qty?: number; doubt?: string; materialId?: string; suggestions: string[] }
export interface ReadSlip { kind?: SlipKind; number?: string; date?: string; lines: ReadLine[] }

function readKind(text: string): SlipKind | undefined {
  const t = norm(text);
  const count = (re: RegExp) => (t.match(re) ?? []).length;
  const titleIn = count(/\b(bon|bordereau) de livraison\b/g); const titleOut = count(/\b(bon|bordereau) de (retour|restitution|reprise)\b/g);
  if (titleIn !== titleOut) return titleIn > titleOut ? 'entree' : 'sortie';
  if (titleIn) return undefined; // les deux titres : formulaire à cases, on ne devine pas
  const i = count(/\blivraison\b/g); const o = count(/\b(retour|restitution)\b/g);
  return i && !o ? 'entree' : o && !i ? 'sortie' : undefined;
}

const MONTHS = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre'];
function iso(y: number, m: number, d: number) {
  if (y < 100) y += 2000;
  const date = new Date(Date.UTC(y, m - 1, d));
  return y >= 2000 && y < 2100 && date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? date.toISOString().slice(0, 10) : undefined;
}
const DATE = /(?<![\d])(\d{1,2})\s?[/.\-]\s?(\d{1,2})\s?[/.\-]\s?(\d{4}|\d{2})(?![\d])/;
function dateIn(line: string): string | undefined {
  const m = DATE.exec(line); if (m) return iso(+m[3], +m[2], +m[1]);
  const w = /(\d{1,2})(?:er)? ([a-z]+) (\d{4})/.exec(norm(line));
  return w && MONTHS.includes(w[2]) ? iso(+w[3], MONTHS.indexOf(w[2]) + 1, +w[1]) : undefined;
}
/** On préfère la date écrite sur une ligne « date », puis la première date du document. */
const readDate = (lines: string[]) => [...lines.filter((l) => /\bdate\b|\ble\b/i.test(l) && !/facture|commande|naissance/i.test(l)), ...lines].map(dateIn).find(Boolean);

function readNumber(lines: string[]): string | undefined {
  const patterns = [
    /\b(?:bon|bordereau)(?: de [a-zà-ÿ]+)?\s*(?:n\s?[°ºo*]|num[ée]ro|#)?\s*[:.]?\s*([A-Z]{0,4}[-/]?\d{3,}[-/\d]*)/i,
    /\b(?:BL|BR)\s*(?:n\s?[°ºo*]?)?\s*[:.\-]?\s*(\d{3,}[-/\d]*)/i,
    /(?:^|\s)(?:n\s?[°º]|num[ée]ro)\s*(?:de bon|du bon)?\s*[:.]?\s*([A-Z]{0,4}[-/]?\d{3,}[-/\d]*)/i,
  ];
  for (const re of patterns) for (const line of lines) {
    if (/siret|t[ée]l|fax|tva|commande|client|facture|compte/i.test(line)) continue;
    const m = re.exec(line.replace(DATE, ' '));
    if (m) return m[1].replace(/[-/]+$/, '');
  }
}

const NOISE = /\b(date|siret|siren|tva|iban|t[ée]l[ée]?(phone)?|fax|e-?mail|adresse|signature|sign[ée]|visa|client|chantier|transporteur|chauffeur|immatriculation|page|total|bon de|bordereau|commande|facture|r[ée]f[ée]rence|d[ée]signation|quantit[ée]|qt[ée]|fournisseur|destinataire|exp[ée]diteur|observations?|conditions|rue|avenue|chemin|bp|cedex|heure)\b|@|www\./i;
const UNIT = '(?:u|un|unit[ée]s?|pce?s?|pi[èe]ces?|ex)';

/** Sépare la désignation et la quantité. En cas de doute, la quantité est signalée ou laissée vide. */
function splitLine(line: string, materials: Material[]): ReadLine | undefined {
  // Les grands blancs (et les restes de traits) séparent les colonnes d'un tableau.
  const cols = line.replace(/[|¦\t_\[\]{}]+/g, '   ').trim().split(/\s{3,}/).map((c) => c.replace(/\.{3,}/g, ' ').replace(/\s+/g, ' ').replace(/^[\s\-–•*:;‘’'.,]+|[\s\-–•*:;‘’'.,]+$/g, '')).filter(Boolean);
  const junk = (c: string) => c.length <= 2 && !/\d/.test(c);
  let cell = false; // une case existait après le nom, même illisible
  while (cols.length > 1 && junk(cols[cols.length - 1])) { cols.pop(); cell = true; }
  while (cols.length > 1 && junk(cols[0])) cols.shift();
  if (cols.length) cols[0] = cols[0].replace(/^[b-zB-Z] (?=\p{Lu})/u, '');
  const raw = cols.join(' ');
  if (raw.length < 3 || !/[a-zà-ÿ]{3}/i.test(raw) || dateIn(raw)) return;
  const numeric = (c: string) => new RegExp(`^\\d{1,5}(?: ?${UNIT}\\.?)?$`, 'i').test(c);
  let tail = 0; while (tail < cols.length - 1 && numeric(cols[cols.length - 1 - tail])) tail++;
  if (tail > 1) {
    const name = cols.slice(0, -tail).join(' '); const m = matchMaterial(name, materials);
    return { read: raw, label: name, qty: undefined, doubt: `Plusieurs nombres sur la ligne (${cols.slice(-tail).join(' et ')}) : saisissez la quantité`, materialId: m.sure, suggestions: m.suggestions };
  }
  let label = raw; let qty: number | undefined; let doubt: string | undefined;
  const lead = new RegExp(`^(\\d{1,4})\\s*(?:x\\s+|×\\s*|${UNIT}\\s+|\\s)(?=[a-zà-ÿ])`, 'i').exec(raw);
  const trail = new RegExp(`(?:\\s|:|=|x|×)\\s*(\\d{1,4})\\s*(?:${UNIT}\\.?)?$`, 'i').exec(raw);
  const fromTrail = trail && !/\d[.,]\d+\s*$/.test(raw.replace(new RegExp(`\\s*${UNIT}\\.?$`, 'i'), '')) ? { qty: +trail[1], label: raw.slice(0, trail.index) } : undefined;
  const fromLead = lead ? { qty: +lead[1], label: raw.slice(lead[0].length) } : undefined;
  if (fromTrail && fromLead) {
    // Nombre au début et à la fin : celui qui laisse un nom d'article connu désigne la quantité.
    const lead_ = !!matchMaterial(fromLead.label, materials).sure; const trail_ = !!matchMaterial(fromTrail.label, materials).sure;
    if (lead_ !== trail_) ({ qty, label } = lead_ ? fromLead : fromTrail);
    else label = fromLead.label;
    doubt = 'Un nombre au début et à la fin : vérifiez la quantité';
  } else if (fromTrail) {
    ({ qty, label } = fromTrail);
    if (/\d\s*$/.test(label)) doubt = 'Deux nombres à la suite : vérifiez la quantité';
    else if (qty >= 100) doubt = 'Grand nombre : quantité ou dimension ?';
  } else if (fromLead) ({ qty, label } = fromLead);
  label = label.replace(/[\s:=\-–;]+$/, '').trim();
  // Le dernier nombre fait peut-être partie du nom (« plateau 600 »).
  if (qty !== undefined && fromTrail && !fromLead) {
    const full = materials.find((m) => [m.name, ...m.aliases].some((n) => words(n).join(' ') === words(raw).join(' ')));
    if (full) { qty = undefined; label = raw; doubt = 'Quantité non lue'; }
  }
  const match = matchMaterial(label, materials);
  if (qty === undefined && !match.sure && !cell) return;
  if (qty === 0) qty = undefined;
  // Le code article sert au rapprochement mais n'a rien à faire dans le nom d'un nouvel article.
  return { read: raw, label, qty, doubt: doubt ?? (qty === undefined ? 'Quantité non lue' : undefined), materialId: match.sure, suggestions: match.suggestions };
}

export function parseSlip(text: string, materials: Material[]): ReadSlip {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const found: ReadLine[] = [];
  for (const line of lines) {
    const known = materials.some((m) => m.code && m.code.length >= 4 && line.toUpperCase().includes(m.code.toUpperCase()));
    if (!known && NOISE.test(line)) continue;
    const r = splitLine(line, materials); if (r) found.push(r);
  }
  return { kind: readKind(text), number: readNumber(lines), date: readDate(lines), lines: found };
}
