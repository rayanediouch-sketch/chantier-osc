/** Niveau 1 : extraction déterministe (dates, quantités, entreprises, lieux). */
import { addDays, fromISO, toISO } from '../logic/dates';
import type { CompanyRef } from './types';
import type { Priority } from '../data/models';

/** Minuscules sans accents, longueur conservée (les index restent valables sur le texte d'origine). */
export const norm = (s: string) => s.normalize('NFC').replace(/[’‘]/g, "'").split('').map((c) => c.normalize('NFD')[0].toLowerCase()[0] ?? c).join('');

const WORDS: Record<string, number> = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16, 'dix-sept': 17, 'dix-huit': 18, 'dix-neuf': 19, vingt: 20, trente: 30 };
export const NUM = `(\\d+|${Object.keys(WORDS).sort((a, b) => b.length - a.length).join('|')})`;
export const toNum = (s: string) => (/^\d+$/.test(s) ? Number(s) : WORDS[s]);

const DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const MONTHS = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre'];
export interface FoundDate { date: string; endDate?: string; index: number; text: string; warning?: string }

export function findDates(text: string, today: string): FoundDate[] {
  const n = norm(text); const out: FoundDate[] = []; const taken: [number, number][] = [];
  const base = fromISO(today);
  const scan = (re: RegExp, fn: (m: RegExpExecArray) => { date: string; endDate?: string; warning?: string } | null) => {
    for (const m of n.matchAll(re)) {
      const a = m.index!, b = a + m[0].length;
      if (taken.some(([x, y]) => a < y && b > x)) continue;
      const r = fn(m as RegExpExecArray);
      if (r) { taken.push([a, b]); out.push({ ...r, index: a, text: text.slice(a, b) }); }
    }
  };
  /** Sans année : prochaine occurrence, ou occurrence récente si elle date de moins de 60 jours (à confirmer). */
  const noYear = (month: number, day: number, label: string) => {
    let d = new Date(base.getFullYear(), month, day, 12);
    if (d.getMonth() !== month) return null;
    const age = (base.getTime() - d.getTime()) / 864e5;
    if (age > 60) d = new Date(base.getFullYear() + 1, month, day, 12);
    return { date: toISO(d), warning: `« ${label} » : année ${d.getFullYear()} déduite${age > 0 && age <= 60 ? ' (date déjà passée)' : ''}, à confirmer.` };
  };
  scan(/apres[- ]demain/g, () => ({ date: addDays(today, 2) }));
  scan(/\bdemain\b/g, () => ({ date: addDays(today, 1) }));
  scan(/\bavant[- ]hier\b/g, () => ({ date: addDays(today, -2) }));
  scan(/\bhier\b/g, () => ({ date: addDays(today, -1) }));
  scan(/\b(aujourd'hui|ce matin|cet apres[- ]midi|ce soir)\b/g, () => ({ date: today }));
  const MO = MONTHS.join('|');
  // Périodes « du [lundi] 28 [décembre] au 5 janvier [2027] » : une seule date, avec début et fin.
  const DW = `(?:(?:${DAYS.join('|')}) )?`;
  scan(new RegExp(`\\bdu ${DW}(1er|\\d{1,2})(?: (${MO}))?(?: (\\d{4}))? (?:au|jusqu'au) ${DW}(1er|\\d{1,2}) (${MO})(?: (\\d{4}))?\\b`, 'g'), (m) => {
    const d1 = m[1] === '1er' ? 1 : Number(m[1]), d2 = m[4] === '1er' ? 1 : Number(m[4]);
    const m2 = MONTHS.indexOf(m[5]), m1 = m[2] ? MONTHS.indexOf(m[2]) : m2;
    const end = m[6] ? { date: toISO(new Date(Number(m[6]), m2, d2, 12)), warning: undefined } : noYear(m2, d2, m[0]);
    if (!end || fromISO(end.date).getDate() !== d2) return null;
    const y1 = m[3] ? Number(m[3]) : fromISO(end.date).getFullYear() - (m1 > m2 ? 1 : 0);
    const start = new Date(y1, m1, d1, 12);
    if (start.getMonth() !== m1 || toISO(start) > end.date) return null;
    return { date: toISO(start), endDate: end.date, warning: end.warning };
  });
  scan(new RegExp(`\\bdu (${DAYS.join('|')}) (?:au|jusqu'au) (${DAYS.join('|')})(?! \\d)(?: prochain)?\\b`, 'g'), (m) => {
    const a = (DAYS.indexOf(m[1]) - base.getDay() + 7) % 7 || 7, len = (DAYS.indexOf(m[2]) - DAYS.indexOf(m[1]) + 7) % 7;
    return { date: addDays(today, a), endDate: addDays(today, a + len), warning: `« ${m[0]} » : semaine déduite, à confirmer.` };
  });
  scan(new RegExp(`\\b(1er|\\d{1,2}) (${MO})(?: (\\d{4}))?\\b`, 'g'), (m) => {
    const day = m[1] === '1er' ? 1 : Number(m[1]), mo = MONTHS.indexOf(m[2]);
    if (!m[3]) return noYear(mo, day, m[0]);
    const d = new Date(Number(m[3]), mo, day, 12); return d.getMonth() === mo ? { date: toISO(d) } : null;
  });
  scan(new RegExp(`\\b(debut|mi|fin)[- ](?:du mois de |de |d')?(${MO})\\b`, 'g'), (m) => {
    const mo = MONTHS.indexOf(m[2]);
    const y = base.getFullYear() + (mo < base.getMonth() ? 1 : 0);
    const d = m[1] === 'debut' ? new Date(y, mo, 1, 12) : m[1] === 'mi' ? new Date(y, mo, 15, 12) : new Date(y, mo + 1, 0, 12);
    return { date: toISO(d), warning: `« ${m[0]} » est approximatif : date proposée, à confirmer.` };
  });
  scan(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/g, (m) => {
    const day = Number(m[1]), mo = Number(m[2]) - 1;
    if (mo < 0 || mo > 11) return null;
    if (!m[3]) return noYear(mo, day, m[0]);
    const y = Number(m[3]) < 100 ? 2000 + Number(m[3]) : Number(m[3]);
    const d = new Date(y, mo, day, 12); return d.getMonth() === mo ? { date: toISO(d) } : null;
  });
  scan(new RegExp(`\\b(${DAYS.join('|')})( prochain| dernier| en huit)?\\b`, 'g'), (m) => {
    const target = DAYS.indexOf(m[1]), mod = (m[2] ?? '').trim(), cur = base.getDay();
    if (mod === 'dernier') { const back = (cur - target + 7) % 7 || 7; return { date: addDays(today, -back) }; }
    let diff = (target - cur + 7) % 7; let warning: string | undefined;
    if (diff === 0) { diff = 7; warning = `« ${m[0]} » dit un ${m[1]} : semaine suivante proposée, à confirmer.`; }
    if (mod === 'en huit') diff += 7;
    // « mercredi prochain » dit un lundi peut viser J+2 ou J+9.
    else if (mod === 'prochain' && target !== 0 && ((target + 6) % 7) > ((cur + 6) % 7)) warning = `« ${m[0]} » est ambigu (cette semaine ou la suivante) : à confirmer.`;
    return { date: addDays(today, diff), warning };
  });
  scan(new RegExp(`\\bdans ${NUM} (jours?|semaines?|mois)\\b`, 'g'), (m) => {
    const k = toNum(m[1]);
    if (m[2].startsWith('mois')) { const d = fromISO(today); d.setMonth(d.getMonth() + k); return { date: toISO(d), warning: `« ${m[0]} » : date à confirmer.` }; }
    return { date: addDays(today, k * (m[2].startsWith('semaine') ? 7 : 1)) };
  });
  const monday = addDays(today, -((base.getDay() + 6) % 7));
  scan(/\b(?:la )?semaine prochaine\b/g, (m) => ({ date: addDays(monday, 7), warning: `« ${m[0]} » : lundi proposé, jour à préciser.` }));
  scan(/\b(?:en )?fin de semaine\b/g, (m) => { const f = addDays(monday, 4); return { date: f < today ? addDays(f, 7) : f, warning: `« ${m[0]} » : vendredi proposé, à confirmer.` }; });
  return out.sort((a, b) => a.index - b.index);
}

export function findTime(text: string): string | undefined {
  const m = norm(text).match(/(?<![\w+])([01]?\d|2[0-3]) ?(?:h(?:eures?)?(?![a-z]) ?([0-5]\d)?|:([0-5]\d))/);
  return m ? `${m[1].padStart(2, '0')}:${m[2] ?? m[3] ?? '00'}` : undefined;
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export interface FoundCompany { id: string; index: number; end: number; ambiguous?: string }
export function findCompanies(text: string, companies: CompanyRef[]): FoundCompany[] {
  const n = norm(text); const hits: FoundCompany[] = [];
  const keys = companies.flatMap((c) => [c.name, ...c.aliases.split(',')].map((k) => ({ id: c.id, k: norm(k.trim()) })).filter((x) => x.k))
    .sort((a, b) => b.k.length - a.k.length);
  const free = (a: number, b: number) => !hits.some((h) => a < h.end && b > h.index);
  for (const { id, k } of keys)
    for (const m of n.matchAll(new RegExp(`(?<![a-z0-9])${esc(k)}(?![a-z0-9])`, 'g')))
      if (free(m.index!, m.index! + k.length)) hits.push({ id, index: m.index!, end: m.index! + k.length });
  // Premier mot partagé (deux noms commençant par le même mot) : on ne choisit pas à la place de l'utilisateur.
  const firsts = new Map<string, CompanyRef[]>();
  for (const c of companies) { const f = norm(c.name).split(' ')[0]; firsts.set(f, [...(firsts.get(f) ?? []), c]); }
  for (const [f, list] of firsts) {
    if (list.length < 2 || f.length < 3) continue;
    for (const m of n.matchAll(new RegExp(`(?<![a-z0-9])${esc(f)}(?![a-z0-9])`, 'g')))
      if (free(m.index!, m.index! + f.length))
        hits.push({ id: '', index: m.index!, end: m.index! + f.length, ambiguous: `« ${text.slice(m.index!, m.index! + f.length)} » : précisez ${list.map((c) => c.name).join(' ou ')}.` });
  }
  return hits.sort((a, b) => a.index - b.index);
}

export function findBuilding(text: string, known: string[]): string | undefined {
  const m = text.match(/\b[Bb](?:[âa]timent|[âa]t\.?)\s+([A-Za-z]\s?\d{0,2}|\d{1,2})(?![\wÀ-ÿ])/);
  if (m) return m[1].replace(/\s/g, '').toUpperCase();
  return known.find((b) => b.length > 1 && new RegExp(`(?<![\\w+])${esc(b)}(?!\\w)`, 'i').test(text));
}
export function findLevel(text: string): string | undefined {
  const n = norm(text);
  let m = n.match(/\br ?(\+|-|plus |moins ) ?(\d{1,2})\b/);
  if (m) return `R${m[1].trim() === '+' || m[1].startsWith('plus') ? '+' : '-'}${m[2]}`;
  if (/\b(rdc|rez[- ]de[- ]chaussee)\b/.test(n)) return 'RDC';
  m = n.match(/\bsous[- ]sol(?: (\d))?\b/); if (m) return m[1] ? `R-${m[1]}` : 'Sous-sol';
  m = n.match(/\b(\d{1,2})(?:er|e|eme) etage\b/); if (m) return `R+${m[1]}`;
  if (/\b(toiture|toit[- ]terrasse)\b/.test(n)) return 'Toiture';
  return undefined;
}
export function findRoom(text: string): string | undefined {
  const n = norm(text);
  // Un local numéroté (« logement 12 ») est plus précis qu'une pièce générique (« salle de bain »).
  const numbered = /\b(?:chambre|logement|appartement|bureau|salle|local|studio)(?: n[o°] ?)? ?\d{1,4}[a-z]?/;
  const generic = /\b(?:local (?:technique|velos|poubelles|menage|cta|tgbt|ssi|serveur)|salle de (?:bains?|reunion|pause)|salle d'eau|gaine (?:technique|paliere)|gaine|cage d'escalier(?: [a-z0-9]\b)?|couloir|circulation|hall(?: d'entree)?|sanitaires|chaufferie|parking|facade (?:nord|sud|est|ouest))/;
  const m = n.match(numbered) ?? n.match(generic);
  if (!m) return undefined;
  const s = text.slice(m.index!, m.index! + m[0].length).trim();
  return s[0].toUpperCase() + s.slice(1);
}

const UNIT = '(mm|cm|ml|m2|m²|m3|m³|metres? lineaires?|metres? carres?|metres? cubes?|centimetres?|millimetres?|metres?|m|kg|tonnes?|litres?|%|unites?)';
const VAL = '(\\d+(?:[.,]\\d+)?)';
const shortUnit = (u: string) => u.replace(/centimetres?/, 'cm').replace(/millimetres?/, 'mm').replace(/metres? lineaires?/, 'ml').replace(/metres? carres?|m2/, 'm²').replace(/metres? cubes?|m3/, 'm³').replace(/metres?/, 'm');
export function findMeasures(text: string): { measured?: string; expected?: string; quantity?: number; unit?: string } {
  const n = norm(text.replace(/²/g, '2').replace(/³/g, '3'));
  const all = [...n.matchAll(new RegExp(`${VAL} ?${UNIT}(?![a-z0-9])`, 'g'))].map((m) => ({ v: m[1], u: shortUnit(m[2]), i: m.index! }));
  const cmp = n.match(new RegExp(`${VAL} ?(?:${UNIT})? ?(?:au lieu (?:de |des |d')|contre |pour )${VAL} ?(?:${UNIT})?`));
  if (cmp) {
    const u = shortUnit(cmp[4] ?? cmp[2] ?? '');
    return { measured: `${cmp[1]} ${shortUnit(cmp[2] ?? u)}`.trim(), expected: `${cmp[3]} ${u}`.trim(), quantity: Number(cmp[1].replace(',', '.')), unit: u || undefined };
  }
  return all[0] ? { quantity: Number(all[0].v.replace(',', '.')), unit: all[0].u } : {};
}

export function findPriority(text: string): Priority {
  const n = norm(text);
  if (/\b(tres urgent|danger|dangereux|risque de chute|securite des personnes|immediatement|en urgence)\b/.test(n)) return 'urgente';
  if (/\b(urgent|urgente|prioritaire|bloquant|bloquante|bloque|des que possible|au plus vite|rapidement|important)\b/.test(n)) return 'haute';
  if (/\b(pas urgent|non urgent|quand possible|a l'occasion)\b/.test(n)) return 'basse';
  return 'normale';
}
export function findResponsible(text: string): string | undefined {
  const m = text.match(/(?:[Rr]esponsable\s*:?\s+|\b(?:M\.|Mme|Monsieur|Madame)\s+)([A-ZÉÈ][\wÀ-ÿ-]+(?:\s+[A-ZÉÈ][\wÀ-ÿ-]+)?)/);
  return m?.[1];
}
