import { describe, expect, it } from 'vitest';
import { analyzeSync } from '../src/ai/engine';
import { findDates } from '../src/ai/entities';
import { TEST_COMPANIES } from './fixtures';

const ctx = { today: '2026-11-26', buildings: [], companies: TEST_COMPANIES.map(([id, name, , aliases]) => ({ id, name, aliases })) };
const run = (t: string) => analyzeSync(t, ctx).drafts;

describe('exemples du cahier des charges', () => {
  it('non-conformité avec reprise D4D (test 3)', () => {
    const d = run("Aujourd'hui j'ai constaté que la réservation de la porte de la chambre 204 au R+2 du bâtiment A1 fait 90 cm au lieu de 100 cm. D4D doit reprendre ça mercredi prochain.");
    expect(d.map((x) => x.kind)).toEqual(['nonconformite', 'evenement']);
    expect(d[0]).toMatchObject({ building: 'A1', level: 'R+2', room: 'Chambre 204', measured: '90 cm', expected: '100 cm', companyId: 'co-d4d', dueDate: '2026-12-02', date: '2026-11-26' });
    expect(d[1]).toMatchObject({ eventType: 'reprise', date: '2026-12-02', companyId: 'co-d4d', linkTo: d[0].key });
  });
  it('effectif + fuite + intervention, sans attribution inventée', () => {
    const d = run("J'ai vu trois personnes d'ALFA au R+1 et j'ai remarqué une fuite dans le local technique. ECHO doit intervenir demain.");
    expect(d.map((x) => x.kind)).toEqual(['effectif', 'observation', 'evenement']);
    expect(d[0]).toMatchObject({ headcount: 3, companyId: 'co-alfa', level: 'R+1' });
    expect(d[1]).toMatchObject({ obsKind: 'technique', room: 'Local technique' });
    expect(d[1].companyId).toBeUndefined();
    expect(d[2]).toMatchObject({ companyId: 'co-echo', date: '2026-11-27' });
    expect(d[2].linkTo).toBeUndefined();
  });
  it('tâche début décembre', () => {
    const [t] = run("Penser à relancer BRAVO pour l'alimentation provisoire d'ALFA début décembre.");
    expect(t).toMatchObject({ kind: 'tache', companyId: 'co-bravo', dueDate: '2026-12-01' });
    expect(t.warnings.join()).toMatch(/approximatif/);
  });
});
describe('cas variés', () => {
  it('trois effectifs dans une phrase', () => {
    const d = run("J'ai vu 2 personnes d'ALFA, 4 de D4D et cinq gars d'BRAVO.");
    expect(d.map((x) => [x.kind, x.companyId, x.headcount])).toEqual([['effectif', 'co-alfa', 2], ['effectif', 'co-d4d', 4], ['effectif', 'co-bravo', 5]]);
  });
  it('format liste', () => {
    expect(run('ALFA : 3 personnes, ECHO : 2 personnes').map((x) => x.headcount)).toEqual([3, 2]);
  });
  it('« réservation » n\'est pas une réserve', () => {
    expect(run('Réservation manquante au RDC')[0].kind).toBe('nonconformite');
    expect(run('Réserve sur la peinture du couloir pour D4D')[0].kind).toBe('reserve');
  });
  it('Zeta ambigu', () => {
    const [d] = run('Zeta doit intervenir lundi');
    expect(d.companyId).toBeUndefined();
    expect(d.warnings.join()).toMatch(/précisez/);
  });
  it('intervention mercredi (test 5)', () => {
    expect(run('ALFA intervient mercredi à 8h au R+1')[0]).toMatchObject({ kind: 'evenement', date: '2026-12-02', time: '08:00', level: 'R+1' });
  });
  it('tâche sans date', () => {
    const [d] = run('Il faut vérifier les garde-corps');
    expect(d.kind).toBe('tache'); expect(d.dueDate).toBeUndefined();
  });
  it('texte non reconnu = note signalée', () => {
    const [d] = run('Le soleil tape fort');
    expect(d).toMatchObject({ kind: 'observation', obsKind: 'note' });
    expect(d.warnings.length).toBeGreaterThan(0);
  });
});
describe('dates', () => {
  const one = (s: string, today = '2026-11-26') => findDates(s, today)[0];
  it('relatives et absolues', () => {
    expect(one('après-demain').date).toBe('2026-11-28');
    expect(one('le 3 janvier').date).toBe('2027-01-03');
    expect(one('le 3 janvier').warning).toMatch(/2027/);
    expect(one('15/12').date).toBe('2026-12-15');
    expect(one('dans deux semaines').date).toBe('2026-12-10');
    expect(one('fin février').date).toBe('2027-02-28');
    expect(one('jeudi').date).toBe('2026-12-03');
    expect(one('mercredi prochain', '2026-11-23').warning).toMatch(/ambigu/);
    expect(findDates('31/02', '2026-11-26')).toEqual([]);
  });
});
describe('dictée réaliste', () => {
  it('sans ponctuation : la fuite n\'est pas attribuée à ECHO', () => {
    const d = run("j'ai vu deux gars d'Alfa au R+1 et il y a une fuite dans le local technique Écho doit intervenir demain");
    expect(d.map((x) => x.kind)).toEqual(['effectif', 'observation', 'evenement']);
    expect(d[1].companyId).toBeUndefined(); expect(d[2]).toMatchObject({ companyId: 'co-echo', date: '2026-11-27' });
  });
  it('pas de coupure après un mot de liaison', () => {
    expect(run('Les plans de D4D doivent être validés')).toHaveLength(1);
    expect(run('ALFA et BRAVO doivent intervenir lundi')).toHaveLength(1);
  });
  it('local numéroté prioritaire', () => expect(run('Carrelage mal posé dans la salle de bain du logement 12')[0].room).toBe('Logement 12'));
  it('livraison datée = intervention', () => expect(run('Zeta métallerie livre les garde-corps le 8 décembre')[0]).toMatchObject({ kind: 'evenement', companyId: 'co-zeta-metallerie' }));
});
describe('négation', () => {
  it('« pas de fuite » ne crée pas de désordre', () => {
    expect(run("Il n'y a pas de fuite dans le local technique")[0]).toMatchObject({ kind: 'observation', obsKind: 'note' });
  });
});

describe('régressions : négation, effectifs en liste, périodes', () => {
  it.each(["je n'ai pas constaté de fissure", "J'ai pas vu de fuite au R+1", 'aucun défaut sur la chambre 210', "pas d'infiltration en toiture", 'Pas de réserve sur le couloir'])('constat négatif sans faux désordre : %s', (t) => {
    const [d] = run(t);
    expect(d).toMatchObject({ kind: 'observation', obsKind: 'note' });
    expect(d.warnings.join()).toMatch(/négatif/);
  });
  it('un vrai défaut reste détecté à côté d\'une négation', () => {
    const [d] = run('pas de fuite mais la peinture est rayée');
    expect(d.kind).toBe('nonconformite');
    expect(d.warnings.join()).toMatch(/négation/);
  });
  it('« pas d\'aplomb » reste un défaut', () => {
    expect(run("le doublage de la chambre 108 n'est pas d'aplomb")[0].kind).toBe('nonconformite');
  });
  it.each(['ALFA 5 personnes, BRAVO 3, D4D 6', 'effectifs du jour : ALFA 5, BRAVO 3 et D4D 6'])('effectifs en liste : %s', (t) => {
    expect(run(t).map((x) => [x.kind, x.companyId, x.headcount])).toEqual([['effectif', 'co-alfa', 5], ['effectif', 'co-bravo', 3], ['effectif', 'co-d4d', 6]]);
  });
  it('un nombre qui n\'est pas un effectif est ignoré', () => {
    for (const t of ['ALFA 2 semaines de retard', 'ALFA a une fuite à reprendre', 'BRAVO 3,5 ml de chemin de câbles']) expect(run(t).some((x) => x.kind === 'effectif')).toBe(false);
  });
  it('plusieurs réserves annoncées : signalé', () => {
    expect(run('ECHO a 2 réserves à lever')[0].warnings.join()).toMatch(/une seule fiche/);
  });
  it.each([
    ['BRAVO intervient du 2 au 4 décembre au sous-sol', '2026-12-02', '2026-12-04'],
    ['ALFA intervient du lundi 30 novembre au vendredi 4 décembre', '2026-11-30', '2026-12-04'],
    ['du 28 décembre au 5 janvier GOLF coule la dalle', '2026-12-28', '2027-01-05'],
    ['D4D intervient du lundi au mercredi', '2026-11-30', '2026-12-02'],
  ])('période : %s', (t, date, endDate) => {
    const d = run(t);
    expect(d).toHaveLength(1);
    expect(d[0]).toMatchObject({ kind: 'evenement', date, endDate });
  });
  it('période impossible ignorée', () => {
    expect(findDates('du 31 au 31 février', '2026-11-26').some((x) => x.endDate)).toBe(false);
  });
});
