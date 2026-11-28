/** Extraction d'un compte rendu : classement par marqueurs. Le texte conservé est toujours l'original. */
import { findCompanies, findDates, norm } from './entities';
import type { CompanyRef } from './types';
import type { MeetingAction } from '../data/models';

export interface MeetingDraft { key: string; type: MeetingAction['type']; text: string; companyId?: string; dueDate?: string; warnings: string[]; include: boolean }

const LABEL = /^(sujets?|points? abordes?|decisions?|actions?|blocages?|a revoir|points? a revoir)\s*:\s*/;
export function extractMeeting(text: string, meetingDate: string, companies: CompanyRef[]): MeetingDraft[] {
  const lines = text.replace(/\b(M|bât|Bât)\./g, '$1\u0001').split(/\n+|(?<=[.!?;])\s+(?=[A-ZÀ-Ý0-9])/)
    .map((l) => l.replace(/\u0001/g, '.').replace(/^\s*(?:[-•*–]|\d+[.)])\s*/, '').trim()).filter((l) => l.length > 2);
  let section: MeetingAction['type'] | undefined;
  const out: MeetingDraft[] = [];
  const typeOf = (label: string): MeetingAction['type'] => label.includes('revoir') ? 'revoir' : label.startsWith('decision') ? 'decision' : label.startsWith('action') ? 'action' : label.startsWith('blocage') ? 'blocage' : 'sujet';
  lines.forEach((line, i) => {
    const label = norm(line).match(LABEL);
    let body = line; let forced: MeetingAction['type'] | undefined;
    if (label) {
      body = line.slice(label[0].length).trim();
      if (!body) { section = typeOf(label[1]); return; }
      forced = typeOf(label[1]);
    }
    const n = norm(body);
    const type: MeetingAction['type'] = forced ?? section ?? (
      /\b(a revoir|prochaine reunion|a rediscuter|en suspens|a confirmer)\b/.test(n) ? 'revoir'
      : /\b(bloque\w*|blocage|en attente d\w*|impossible|empeche\w*|retard)\b/.test(n) ? 'blocage'
      : /\b(decide\w*|decision|valide\w*|acte|actee|convenu|retenu\w*|approuve\w*|accord pour)\b/.test(n) ? 'decision'
      : /\b(doit|doivent|devra|devront|a faire|il faut|s'engage|se charge|transmettra|enverra|fournira|fera|reprendra|interviendra|relancera)\b/.test(n) || /^(relancer|envoyer|transmettre|prevoir|verifier|commander|fournir|planifier|contacter|reprendre|diffuser)\b/.test(n) ? 'action'
      : 'sujet');
    const cos = findCompanies(body, companies); const known = [...new Set(cos.filter((c) => c.id).map((c) => c.id))];
    const date = findDates(body, meetingDate);
    const warnings = [...date.map((d) => d.warning).filter(Boolean) as string[], ...cos.filter((c) => c.ambiguous).map((c) => c.ambiguous!)];
    if (known.length > 1) warnings.push('Plusieurs entreprises citées : attribution à choisir.');
    // Plusieurs entreprises : aucune attribution automatique.
    out.push({ key: `m${i}`, type, text: body, companyId: known.length === 1 ? known[0] : undefined, dueDate: date[0]?.date, warnings, include: true });
  });
  return out;
}
