/** Niveau 2 : découpage en propositions, classification par indices lexicaux pondérés, liaison des reprises.
 *  Ce n'est PAS une compréhension sémantique : tout passe par l'écran de validation. */
import * as E from './entities';
import type { Analysis, AnalysisContext, Draft, DraftKind, ExtractionEngine } from './types';

const STARTERS = "j'ai|je |il faut|il faudra|il y a|penser|pense a|ne pas oublier|n'oublie|prevoir|a faire|rappel|attention|reunion";
const VERBS = 'doit|doivent|devra|devront|va|vont|livre|livrent|livrera|intervient|interviennent|interviendra|viendra|vient|passe|passera|est prevu';

export function splitClauses(text: string, ctx: AnalysisContext): string[] {
  const sentences = text.replace(/\b(M|bât|Bât|bat|Bat|env|ex)\./g, '$1\u0001')
    .split(/(?<=[!?;])\s+|(?<=\.)\s+|\n+/).map((s) => s.replace(/\u0001/g, '.').trim()).filter((s) => /[\wÀ-ÿ]/.test(s));
  const names = ctx.companies.flatMap((c) => [c.name, ...c.aliases.split(',')]).map((s) => E.norm(s.trim())).filter(Boolean)
    .map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const re = new RegExp(`(?:,? +(?:et|mais|puis|ensuite|par contre|par ailleurs|sinon|aussi|donc) +|, +)(?=(?:${STARTERS})|(?:l'entreprise )?(?:${names || '(?!)'}) (?:${VERBS})\\b)`
    // Dictée sans ponctuation : « … local technique Plombier doit intervenir ». Pas de coupure après un mot de liaison (« les plans de l'entreprise doivent »).
    + `|(?<!(?<![a-z])(?:que|qu'|et|de|d'|par|pour|avec|chez|a|le|la|car|dont|l'entreprise|chez)) +(?=(?:l'entreprise )?(?:${names || '(?!)'}) (?:${VERBS})\\b)`, 'g');
  return sentences.flatMap((s) => {
    const n = E.norm(s); const parts: string[] = []; let from = 0;
    for (const m of n.matchAll(re)) {
      // « X et Y doivent » : un sujet à deux entreprises reste une seule proposition.
      if (/^,? +et +$/.test(m[0]) && new RegExp(`(?<![a-z0-9])(?:${names || '(?!)'})$`).test(n.slice(0, m.index))) continue;
      parts.push(s.slice(from, m.index)); from = m.index! + m[0].length;
    }
    parts.push(s.slice(from));
    return parts.map((p) => p.trim().replace(/[.;,]+$/, '')).filter(Boolean);
  });
}

const RE = {
  task: /\b(penser a|pense a|pensez a|ne pas oublier|n'oublie[rz]? pas|il faut|il faudra|je dois|je devrai|a faire|rappel(?:er|le-moi)?|relancer|me rappeler|prevoir de|a prevoir|demander a|envoyer|commander|contacter|appeler|verifier|transmettre)\b/,
  reserve: /(?<![a-z])reserves?(?![a-z])/,
  gap: /\b(au lieu d[e']|non[- ]conform\w*|pas conforme|n'est pas conforme|malfacon|non respect\w*|ne respecte pas|erreur|mal (?:pose|place|fixe|realise|implante)\w*|trop (?:court|long|haut|bas|petit|grand|large|etroit)\w*)\b/,
  defect: /\b(defaut|fissur\w*|casse\w*|abime\w*|degrade\w*|raye\w*|manqu\w*|decolle\w*|epaufrure|faux aplomb|pas d'aplomb|pas de niveau|eclat|trou non|non rebouche\w*|a reprendre|endommage\w*)\b/,
  technical: /\b(fuite|infiltration|inondation|degat des eaux|panne|court[- ]circuit|condensation|humidite|obstru\w*|bouche|coupure|ne fonctionne pas|hors service)\b/,
  meeting: /\breunion\b/,
  intervention: new RegExp(`\\b(interv(?:en|ien)\\w*|doit (?:venir|passer|poser|livrer|couler|reprendre|corriger|realiser|installer|terminer|finir|refaire|reparer)|devra \\w+|va (?:venir|intervenir|passer|poser|reprendre|livrer)|viendra|passera|livre|livrent|livrera|livraison|est prevu\\w*|sera la)\\b`),
  fix: /\b(reprendre|reprend\w*|reprise|corriger|corrigera|refaire|refera|reparer|reparera|remedier|lever|rectifier|traiter)\b/,
  anaphora: /\b(ca|cela|ceci|ce point|ce defaut|ce probleme|cette (?:reprise|reserve|non[- ]conformite|fuite)|le (?:reprendre|corriger|refaire|reparer|traiter)|la (?:reprendre|corriger|refaire|reparer|lever|traiter))\b|\b(?:doit|va|devra) (?:reprendre|corriger|refaire|reparer)$/,
  observed: /\b(j'ai (?:vu|constate|remarque|observe|releve|note)|constat\w*|observ\w*|il y a)\b/,
};
/** Désordres explicitement niés : seul le mot nié est neutralisé, le reste de la phrase reste analysé. */
const NEGATED = /(?<![a-z])(?:(?:pas|plus) (?:de |d')|aucune? (?:trace (?:de |d'))?|sans |pas (?:vu|constate|remarque|observe|releve|note|trouve) (?:de |d'|une? ))(?:fuites?|fissur\w*|infiltrations?|defauts?|problemes?|pannes?|reserves?|non[- ]conformites?|humidite|condensation|malfacons?)(?![a-z])/g;
const PEOPLE = '(?:personnes?|pers\\.?|ouvriers?|compagnons?|gars|techniciens?|electriciens?|plombiers?|platriers?|charpentiers?|soudeurs?|monteurs?|hommes?)';

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
function cleanTitle(s: string) {
  let t = s.replace(/^(aujourd[’']hui|ce matin|hier|cet après-midi)\s*,?\s*/i, '')
    .replace(/^(j[’']ai\s+(vu|constaté|remarqué|observé|relevé|noté)\s+(que\s+)?)/i, '')
    .replace(/^(il y a|penser à|pense à|ne pas oublier de|ne pas oublier d[’']|il faut que|il faut|il faudra que|il faudra|je dois)\s+/i, '').trim();
  t = cap(t || s.trim());
  return t.length > 90 ? `${t.slice(0, 87).replace(/\s+\S*$/, '')}…` : t;
}

export function analyzeSync(text: string, ctx: AnalysisContext): Analysis {
  const drafts: Draft[] = []; let k = 0;
  let lastQuality: Draft | undefined;

  for (const clause of splitClauses(text, ctx)) {
    const n = E.norm(clause);
    const rest = n.replace(NEGATED, ' ');
    const hasNegation = rest !== n;
    const dates = E.findDates(clause, ctx.today);
    const companies = E.findCompanies(clause, ctx.companies);
    const known = companies.filter((c) => c.id);
    const ambiguity = companies.filter((c) => c.ambiguous).map((c) => c.ambiguous!);
    const shared = {
      building: E.findBuilding(clause, ctx.buildings), level: E.findLevel(clause), room: E.findRoom(clause),
      time: E.findTime(clause), responsible: E.findResponsible(clause), priority: E.findPriority(clause),
    };
    const make = (kind: DraftKind, extra: Partial<Draft> = {}): Draft => ({
      key: `d${++k}`, kind, source: clause, title: cleanTitle(clause), description: cap(clause), obsKind: 'qualite', eventType: 'intervention',
      ...shared, companyId: known[0]?.id, warnings: [...ambiguity], ...extra,
    });
    const dateWarnings = dates.map((d) => d.warning).filter(Boolean) as string[];
    if (dates.length > 1) dateWarnings.push(`Plusieurs dates détectées (${dates.map((d) => d.text).join(', ')}) : vérifiez celle retenue.`);
    const several = (d: Draft) => {
      const ids = [...new Set(known.map((c) => c.id))];
      if (ids.length > 1) d.warnings.push(`Plusieurs entreprises citées (${ids.map((i) => ctx.companies.find((c) => c.id === i)?.name).join(', ')}) : vérifiez l'attribution.`);
    };

    // 1) Effectifs — une ligne par entreprise, jamais additionnées.
    const counts: { count: number; companyId?: string; warn?: string }[] = [];
    const used = new Set<number>();
    const pair = new RegExp(`(?<![a-z0-9+-])${E.NUM} +(${PEOPLE} +)?(?:de chez |chez |de l'entreprise |de |d'|pour )?(?=([a-z0-9]))`, 'g');
    for (const m of n.matchAll(pair)) {
      const after = m.index! + m[0].length;
      const c = companies.find((x) => x.index === after && !used.has(x.index));
      const linked = c && (m[2] || /(?:de |d'|chez |pour )$/.test(m[0]));
      if (linked) { used.add(c!.index); counts.push({ count: E.toNum(m[1]), companyId: c!.id || undefined, warn: c!.ambiguous }); }
      else if (m[2]) counts.push({ count: E.toNum(m[1]) });
    }
    for (const c of companies) { // « X : 3 personnes », « Y avait 4 ouvriers »
      if (used.has(c.index)) continue;
      const m = n.slice(c.end).match(new RegExp(`^ ?(?:(?::|=|avec|avait|a|etait a|sont) ?)?${E.NUM}(?![a-z0-9])(?: +${PEOPLE}|(?= *(?:,(?![0-9])|et |$)))`));
      if (m) {
        used.add(c.index);
        const dup = counts.find((x) => !x.companyId && x.count === E.toNum(m[1]));
        if (dup) dup.companyId = c.id || undefined; else counts.push({ count: E.toNum(m[1]), companyId: c.id || undefined, warn: c.ambiguous });
      }
    }
    const isWork = counts.length > 0 && !RE.intervention.test(n) && !RE.task.test(n) && !(dates[0] && dates[0].date > ctx.today);
    if (isWork) {
      if (counts.length === 1 && !counts[0].companyId && known.length === 1) counts[0].companyId = known[0].id;
      for (const c of counts) {
        const name = ctx.companies.find((x) => x.id === c.companyId)?.name;
        drafts.push(make('effectif', {
          companyId: c.companyId, headcount: c.count, date: dates[0]?.date ?? ctx.today, title: `${c.count} pers. ${name ?? '(entreprise à préciser)'}`,
          warnings: [...(c.warn ? [c.warn] : c.companyId ? [] : ['Entreprise non identifiée : à préciser.']), ...dateWarnings],
        }));
      }
      // La même proposition peut aussi signaler un désordre.
      if (!(RE.gap.test(rest) || RE.defect.test(rest) || RE.technical.test(rest))) continue;
    }

    // Négation (« pas de fuite ») : ne pas créer un désordre à partir d'un constat négatif.
    const isGap = RE.gap.test(rest), isDefect = RE.defect.test(rest), isTech = RE.technical.test(rest);
    const negated = hasNegation && !isGap && !isDefect && !isTech && !RE.reserve.test(rest);
    const isTaskPhrase = /^(?:et |aussi )?(?:il faut|il faudra|je dois|penser|pense|ne pas oublier|n'oublie|a faire|rappel|relancer|prevoir|demander|appeler|contacter|envoyer|commander|verifier|transmettre)/.test(n) || /\b(penser a|pense a|ne pas oublier|rappelle[- ]moi)\b/.test(n);

    // 2) Reprise d'un point précédent (« X doit reprendre ça mercredi ») : enrichit et relie.
    if (lastQuality && !isTaskPhrase && RE.fix.test(n) && (RE.anaphora.test(n) || (!isGap && !isDefect && !isTech && !shared.room && !shared.level))) {
      const target = lastQuality;
      const explicit = RE.anaphora.test(n);
      const warn = [...ambiguity, ...dateWarnings, explicit ? '' : 'Rattachement au point précédent déduit : à vérifier.'].filter(Boolean);
      if (!target.companyId && known[0]) target.companyId = known[0].id;
      else if (known[0] && target.companyId !== known[0].id) warn.push("L'entreprise de la reprise diffère de celle du constat.");
      target.action = cap(clause);
      if (dates[0]) target.dueDate = dates[0].date;
      target.warnings.push(...warn);
      if (dates[0]) drafts.push(make('evenement', {
        eventType: 'reprise', date: dates[0].date, linkTo: target.key, companyId: known[0]?.id ?? target.companyId,
        building: shared.building ?? target.building, level: shared.level ?? target.level, room: shared.room ?? target.room,
        title: `Reprise : ${target.title}`, warnings: warn,
      }));
      continue;
    }

    let d: Draft;
    if (isTaskPhrase) {
      d = make('tache', { dueDate: dates[0]?.date });
      const rel = n.match(/\b(?:relancer|appeler|contacter|demander a|envoyer a|voir avec)\b/);
      if (rel) { const t = known.find((c) => c.index > rel.index!); if (t) d.companyId = t.id; }
      several(d);
    } else if (negated) {
      d = make('observation', { obsKind: 'note', date: dates[0]?.date ?? ctx.today, warnings: [...ambiguity, 'Constat négatif détecté : classé en note.'] });
    } else if (RE.reserve.test(rest) && !/\b(sous reserve|reunion)\b/.test(n)) {
      d = make('reserve', { obsKind: 'reserve', dueDate: dates.find((x) => x.date > ctx.today)?.date, date: ctx.today, ...E.findMeasures(clause) });
      several(d); lastQuality = d;
      if (new RegExp(`(?<![a-z0-9+-])(?!(?:un|une|1) )${E.NUM} reserves(?![a-z])`).test(n)) d.warnings.push('Plusieurs réserves annoncées : une seule fiche est proposée. Dictez-les une par une pour les suivre séparément.');
    } else if (isGap || isDefect || (isTech && !(RE.intervention.test(n) && !RE.observed.test(n)))) {
      const past = dates.find((x) => x.date <= ctx.today), future = dates.find((x) => x.date > ctx.today);
      d = make(isGap || isDefect ? 'nonconformite' : 'observation', {
        obsKind: isGap || isDefect ? 'qualite' : 'technique', date: past?.date ?? ctx.today, dueDate: future?.date, ...E.findMeasures(clause),
      });
      if (!isGap && isDefect) d.warnings.push('Qualification « non-conformité » proposée à partir d\'un mot-clé : à confirmer.');
      several(d); lastQuality = d;
    } else if (RE.meeting.test(n) && (dates[0] || shared.time)) {
      d = make('evenement', { eventType: 'reunion', date: dates[0]?.date ?? ctx.today });
      if (!dates[0]) d.warnings.push("Date non précisée : aujourd'hui proposé.");
    } else if ((RE.intervention.test(n) && (companies.length || dates.length)) || (companies.length && dates.some((x) => x.endDate))) {
      d = make('evenement', { date: dates[0]?.date });
      if (!dates[0]) d.warnings.push('Aucune date détectée : à renseigner.');
      several(d);
    } else if (RE.task.test(n)) {
      d = make('tache', { dueDate: dates[0]?.date }); several(d);
    } else {
      d = make('observation', { obsKind: 'note', date: dates[0]?.date ?? ctx.today });
      if (!RE.observed.test(n)) d.warnings.push('Type non reconnu : classé en simple note, à reclasser si besoin.');
    }
    if (hasNegation && !negated) d.warnings.push('La phrase contient aussi une négation : vérifiez que le désordre retenu est le bon.');
    const period = dates.find((x) => x.endDate);
    if (period && d.kind === 'evenement') Object.assign(d, { date: period.date, endDate: period.endDate });
    if (period && d.kind === 'tache') d.dueDate = period.endDate;
    d.warnings.push(...dateWarnings);
    drafts.push(d);
  }
  return { drafts, engine: 'Règles locales (niveaux 1 et 2)' };
}

export const rulesEngine: ExtractionEngine = {
  id: 'rules', label: 'Règles locales', isAvailable: async () => true,
  analyze: async (t, c) => analyzeSync(t, c),
};
/** Point d'extension niveau 3 : ajouter ici un moteur à base de modèle local. */
export const engines: ExtractionEngine[] = [rulesEngine];
