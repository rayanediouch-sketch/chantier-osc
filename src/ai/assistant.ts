/** Assistant : requêtes sur la base locale. Reconnaît des familles de questions ; sinon, il le dit. */
import { findBuilding, findCompanies, findDates, findLevel, norm } from './entities';
import type { Snapshot } from '../data/snapshot';
import { dailyTotal, dailyWorkforce, isQualityOpen, isReserveOpen, isTaskLate, isTaskOpen, lookAheadAlerts, readiness } from '../logic/rules';
import { addDays, fmt, fromISO, toISO, weekStart } from '../logic/dates';

export interface Line { text: string; href?: string }
export interface Answer { understood: string; sections: { title: string; lines: Line[] }[]; refused?: boolean }
/** Les exemples ne citent que des entreprises enregistrées sur l'appareil. */
export const examples = (company?: string) => [
  'Quelles sont les réserves ouvertes du bâtiment A1 ?', 'Fais-moi le bilan des effectifs de lundi',
  'Quelles actions sont en retard ?', 'Fais-moi un bilan qualité hebdomadaire',
  ...(company ? [`Que doit reprendre ${company} cette semaine ?`, `Prépare-moi les points à aborder avec ${company} demain`] : []),
];
const refuse = (why: string): Answer => ({ understood: why, sections: [], refused: true });

export function ask(question: string, s: Snapshot, today: string): Answer {
  const n = norm(question);
  if (/\b(pourquoi|comment|combien coute|cout|prix|budget|meteo|norme|dtu|conseil|penses[- ]tu|que faire)\b/.test(n))
    return refuse("Je ne peux pas répondre à ce type de question : je ne fais que rechercher dans vos données enregistrées (pas d'analyse, de conseil ni de connaissances générales).");
  const found = findCompanies(question, s.companies);
  if (found.some((f) => f.ambiguous)) return refuse(found.find((f) => f.ambiguous)!.ambiguous!);
  const cid = found.find((f) => f.id)?.id;
  const building = findBuilding(question, s.buildings); const level = findLevel(question);
  const cname = (id?: string) => s.companies.find((c) => c.id === id)?.name;
  const obsOf = (id?: string) => s.observations.find((o) => o.id === id);
  const match = (x: { companyId?: string; building?: string; level?: string }) =>
    (!cid || x.companyId === cid) && (!building || x.building?.toUpperCase() === building.toUpperCase()) && (!level || x.level === level);

  // Période
  let from: string | undefined, to: string | undefined, periodLabel = '';
  const week = (start: string, label: string) => { from = start; to = addDays(start, 6); periodLabel = label; };
  if (/semaine prochaine/.test(n)) week(addDays(weekStart(today), 7), 'semaine prochaine');
  else if (/semaine derniere/.test(n)) week(addDays(weekStart(today), -7), 'semaine dernière');
  else if (/cette semaine|hebdo\w*|de la semaine/.test(n)) week(weekStart(today), 'cette semaine');
  else {
    const d = findDates(question, today)[0];
    if (d) { from = to = d.date; periodLabel = fmt(d.date); }
    if (/\bce mois\b/.test(n)) { const t = fromISO(today); from = toISO(new Date(t.getFullYear(), t.getMonth(), 1, 12)); to = toISO(new Date(t.getFullYear(), t.getMonth() + 1, 0, 12)); periodLabel = 'ce mois'; }
  }
  const inP = (d?: string) => !from || (!!d && d >= from && d <= to!);

  const where = (x: { building?: string; level?: string; room?: string }) => [x.building && `Bât. ${x.building}`, x.level, x.room].filter(Boolean).join(' · ');
  const join = (...p: (string | undefined | false)[]) => p.filter(Boolean).join(' — ');
  const reserveLines = (filter: (r: Snapshot['reservations'][number]) => boolean): Line[] => s.reservations.filter(filter).flatMap((r) => {
    const o = obsOf(r.observationId); if (!o || !match(o)) return [];
    return [{ href: `#/reserves/${r.id}`, text: join(`${r.ref} ${o.title}`, cname(o.companyId), where(o), r.status, r.dueDate && `échéance ${fmt(r.dueDate)}`) }];
  });
  const qualityLines = (filter: (o: Snapshot['observations'][number]) => boolean): Line[] => s.observations.filter((o) => (o.kind === 'qualite' || o.kind === 'technique') && match(o) && filter(o))
    .map((o) => ({ href: `#/qualite/${o.id}`, text: join(o.title, cname(o.companyId), where(o), o.status, o.dueDate && `échéance ${fmt(o.dueDate)}`) }));
  const taskLines = (filter: (t: Snapshot['tasks'][number]) => boolean): Line[] => s.tasks.filter((t) => (!cid || t.companyId === cid) && filter(t))
    .map((t) => ({ href: `#/taches/${t.id}`, text: join(t.title, cname(t.companyId), t.status, t.dueDate ? `échéance ${fmt(t.dueDate)}` : 'sans date') }));
  const eventLines = (filter: (e: Snapshot['events'][number]) => boolean): Line[] => s.events.filter((e) => e.status === 'Prévu' && match(e) && filter(e))
    .sort((a, b) => a.date.localeCompare(b.date)).map((e) => ({ href: `#/calendrier/${e.date}`, text: join(`${fmt(e.date)}${e.endDate && e.endDate > e.date ? ` → ${fmt(e.endDate)}` : ''}${e.time ? ` ${e.time}` : ''}`, e.title, cname(e.companyId)) }));
  /** Travaux du look ahead qui chevauchent la période, avec leur état de faisabilité. */
  const planLines = (a: string, b: string): Line[] => s.lookAhead.filter((l) => l.status !== 'Terminé' && match(l) && l.startDate <= b && l.endDate >= a)
    .sort((x, y) => x.startDate.localeCompare(y.startDate)).map((l) => { const r = readiness(l, s.lookAhead, s.tasks); return { href: `#/lookahead/${l.id}`, text: join(`${fmt(l.startDate)} → ${fmt(l.endDate)}`, l.title, cname(l.companyId), l.status, !r.ready && `NON RÉALISABLE : ${r.blockers.join(' ; ')}`) }; });
  const scope = [cid && cname(cid), building && `bât. ${building}`, level, periodLabel].filter(Boolean).join(', ') || 'tout le chantier';
  const out = (label: string, sections: Answer['sections']): Answer => ({ understood: `${label} (${scope})`, sections });

  if (/points? a (aborder|voir|evoquer)|ordre du jour|prepare.*(reunion|points)/.test(n)) {
    if (!cid) return refuse("Précisez l'entreprise concernée (ex. « points à aborder avec » suivi de son nom).");
    const d = from ?? addDays(today, 1);
    return { understood: `Points à aborder avec ${cname(cid)} — tous les éléments ouverts, interventions jusqu'au ${fmt(addDays(d, 7))}`, sections: [
      { title: 'Qualité non clôturée', lines: qualityLines(isQualityOpen) }, { title: 'Réserves non levées', lines: reserveLines(isReserveOpen) },
      { title: 'Tâches ouvertes', lines: taskLines(isTaskOpen) }, { title: 'Interventions à venir', lines: [...eventLines((e) => (e.endDate ?? e.date) >= today && e.date <= addDays(d, 7)), ...planLines(today, addDays(d, 7))] },
      { title: 'Prérequis bloquants', lines: lookAheadAlerts(s.lookAhead, s.tasks, today, addDays(today, 21)).filter((a) => a.item.companyId === cid).map((a) => ({ href: '#/lookahead', text: `${a.item.title} : ${a.blockers.join(' ; ')}` })) },
    ] };
  }
  if (/effectif|combien de (personnes|monde)|presence|qui etait/.test(n)) {
    const start = from ?? today, end = to ?? today; const sections: Answer['sections'] = [];
    for (let d = start; d <= end; d = addDays(d, 1)) {
      const rows = dailyWorkforce(s.workforce.filter((w) => !cid || w.companyId === cid), d);
      if (rows.length) sections.push({ title: `${fmt(d)} — total des derniers effectifs déclarés : ${dailyTotal(rows)}`, lines: rows.map((r) => ({ href: '#/effectifs', text: `${cname(r.companyId)} : ${r.last.count} (dernier relevé ${r.last.time}${r.entries.length > 1 ? ` ; ${r.entries.length} relevés non additionnés, max ${r.max}` : ''})` })) });
    }
    return { understood: `Bilan des effectifs (${[cid && cname(cid), periodLabel || "aujourd'hui"].filter(Boolean).join(', ')})`, sections };
  }
  if (/bilan.*qualite|qualite.*bilan|point qualite/.test(n)) {
    if (!from) week(weekStart(today), 'cette semaine');
    return { understood: `Bilan qualité du ${fmt(from)} au ${fmt(to)}`, sections: [
      { title: 'Constats créés sur la période', lines: qualityLines((o) => inP(o.date)) },
      { title: 'Clôturés sur la période (conformité vérifiée)', lines: qualityLines((o) => o.status === 'Clôturée' && s.nonConformities.some((x) => x.observationId === o.id && inP(x.verifiedAt))) },
      { title: "Tous les points encore ouverts aujourd'hui", lines: qualityLines(isQualityOpen) },
      { title: "Réserves non levées aujourd'hui", lines: reserveLines(isReserveOpen) },
    ] };
  }
  if (/retard|depasse/.test(n)) return out('Éléments en retard', [
    { title: 'Tâches', lines: taskLines((t) => isTaskLate(t, today)) },
    { title: 'Qualité', lines: qualityLines((o) => isQualityOpen(o) && !!o.dueDate && o.dueDate < today) },
    { title: 'Réserves', lines: reserveLines((r) => isReserveOpen(r) && !!r.dueDate && r.dueDate < today) },
  ]);
  const duePeriod = (d?: string) => !from || (!!d && (d <= to!));
  if (/doit.*(reprendre|faire|lever|corriger)|doivent.*(reprendre|faire)|a reprendre|reprises?/.test(n)) return out('Reprises et actions à réaliser (échéance dans la période ou dépassée)', [
    { title: 'Qualité', lines: qualityLines((o) => isQualityOpen(o) && !['Reprise effectuée', 'À vérifier'].includes(o.status ?? '') && duePeriod(o.dueDate)) },
    { title: 'Réserves', lines: reserveLines((r) => ['Ouverte', 'Transmise', 'Programmée'].includes(r.status) && duePeriod(r.plannedDate ?? r.dueDate)) },
    { title: 'Tâches', lines: taskLines((t) => isTaskOpen(t) && duePeriod(t.dueDate)) },
    ...(from ? [{ title: 'Sans échéance (à planifier)', lines: [...qualityLines((o) => isQualityOpen(o) && !o.dueDate), ...taskLines((t) => isTaskOpen(t) && !t.dueDate)] }] : []),
  ]);
  const levees = /\blevees?\b/.test(n);
  if (/(?<![a-z])reserves?(?![a-z])/.test(n)) return out(levees ? 'Réserves levées' : /toutes/.test(n) ? 'Toutes les réserves' : 'Réserves non levées', [
    { title: 'Réserves', lines: reserveLines((r) => levees ? r.status === 'Levée' && inP(r.liftedDate) : /toutes/.test(n) ? true : isReserveOpen(r) && inP(r.dueDate)) }]);
  if (/non[- ]conformite|qualite|defauts?|observations?/.test(n)) return out('Points qualité ouverts', [{ title: 'Qualité', lines: qualityLines((o) => isQualityOpen(o) && inP(o.date)) }]);
  if (/taches?|actions?|pense[- ]bete|a faire/.test(n)) return out('Tâches ouvertes', [{ title: 'Tâches', lines: taskLines((t) => isTaskOpen(t) && inP(t.dueDate)) }]);
  if (/interventions?|prevu|planning|calendrier|qui (vient|intervient)/.test(n)) {
    if (!from) { from = today; to = addDays(today, 7); periodLabel = '7 prochains jours'; }
    return { understood: `Interventions prévues (${[cid && cname(cid), building, periodLabel].filter(Boolean).join(', ')})`, sections: [{ title: 'Calendrier', lines: eventLines((e) => e.date <= to! && (e.endDate ?? e.date) >= from!) }, { title: 'Planning (look ahead)', lines: planLines(from!, to!) }] };
  }
  return refuse("Je n'ai pas compris cette question. Je sais interroger : réserves, qualité, reprises, tâches, retards, effectifs, interventions, bilan qualité et points à aborder avec une entreprise.");
}
