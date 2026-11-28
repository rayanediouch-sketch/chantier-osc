import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../src/data/db';
import * as repo from '../src/data/repo';
import { loadSnapshot } from '../src/data/snapshot';
import { buildBackup, parseBackup, restoreBackup, wipeAll } from '../src/exports/backup';
import { analyzeSync } from '../src/ai/engine';
import { commitDrafts } from '../src/ai/commit';
import { extractMeeting } from '../src/ai/meeting';
import { ask } from '../src/ai/assistant';
import { dailyTotal, dailyWorkforce, readiness } from '../src/logic/rules';
import { toCSV } from '../src/exports/csv';
import { TEST_COMPANIES } from './fixtures';
import { loadDemo, removeDemo } from '../src/data/demo';
import { adjustWorkforce } from '../src/data/repo';

const T = '2026-11-26';
const ctx = async () => ({ today: T, buildings: [], companies: (await loadSnapshot()).companies });
const noMedia = { photos: [], files: [] };
const seed = () => db.companies.bulkAdd(TEST_COMPANIES.map(([id, name, trade, aliases]) => ({ id, name, trade, aliases, contacts: '', notes: '', createdAt: T, updatedAt: T })));
beforeEach(async () => { await wipeAll(); await seed(); });

describe('persistance et relations', () => {
  it('test 1 et 2 : observation et photo conservées après fermeture/réouverture', async () => {
    const o = await repo.createObservation({ title: 'Fissure' });
    await repo.create('photos', { data: new Uint8Array([1, 2, 3]).buffer, mime: 'image/jpeg', caption: '', takenAt: T, phase: 'avant', observationId: o.id } as any);
    db.close(); await db.open();
    expect((await db.observations.get(o.id))?.title).toBe('Fissure');
    expect([...new Uint8Array((await db.photos.toArray())[0].data)]).toEqual([1, 2, 3]);
  });
  it('installation neuve : aucune entreprise préchargée', async () => { await wipeAll(); expect(await db.companies.count()).toBe(0); });
  it('démonstration : entreprises fictives, entièrement supprimables', async () => {
    await wipeAll(); await loadDemo();
    const names = (await db.companies.toArray()).map((c) => c.name);
    expect(names).toHaveLength(4); expect(names.every((x) => x.startsWith('[DÉMO]'))).toBe(true);
    await removeDemo(); expect(await db.companies.count()).toBe(0);
  });
  it('test 3 : saisie → NC + intervention reliée, sans doublon', async () => {
    const text = "Chambre 204 au R+2 du bâtiment A1 : porte 90 cm au lieu de 100 cm. D4D doit reprendre ça mercredi prochain.";
    const d = analyzeSync(text, await ctx()).drafts;
    await commitDrafts(d, text, noMedia);
    const s = await loadSnapshot();
    expect(s.observations).toHaveLength(1); expect(s.nonConformities[0]).toMatchObject({ measured: '90 cm', expected: '100 cm' });
    expect(s.events[0]).toMatchObject({ observationId: s.observations[0].id, date: '2026-12-02', type: 'reprise' });
  });
  it('commit atomique : un brouillon invalide n\'enregistre rien', async () => {
    const d = analyzeSync('Fuite au RDC. Zeta doit intervenir', await ctx()).drafts;
    await expect(commitDrafts(d, 'x', noMedia)).rejects.toThrow();
    expect(await db.observations.count()).toBe(0);
  });
  it('« Reprise effectuée » ≠ clôture : seule la vérification clôture', async () => {
    const o = await repo.createObservation({ title: 'x' });
    await repo.setQualityStatus(o.id, 'Reprise effectuée');
    await expect(repo.setQualityStatus(o.id, 'Clôturée')).rejects.toThrow();
    await repo.verifyConformity(o.id, 'Moi');
    expect((await db.observations.get(o.id))?.status).toBe('Clôturée');
    expect((await db.nonConformities.toArray())[0].verifiedBy).toBe('Moi');
    await repo.setQualityStatus(o.id, 'À traiter');
    expect((await db.nonConformities.toArray())[0].verifiedAt).toBeUndefined();
  });
  it('test 7 : cycle de réserve et historique', async () => {
    const o = await repo.createObservation({ title: 'Peinture', companyId: 'co-d4d' });
    const r = await repo.createReservation(o.id);
    expect((await repo.createReservation(o.id)).id).toBe(r.id);
    await expect(repo.setReserveStatus(r.id, 'Levée')).rejects.toThrow();
    for (const s of ['Transmise', 'Programmée', 'Reprise effectuée', 'À vérifier', 'Levée'] as const) await repo.setReserveStatus(r.id, s, T);
    expect(await db.reservations.get(r.id)).toMatchObject({ ref: 'RES-001', status: 'Levée', fixedDate: T, liftedDate: T });
    expect(await db.logs.where('entityId').equals(r.id).count()).toBe(6);
    expect(await db.observations.count()).toBe(1);
  });
  it('suppression cohérente', async () => {
    const o = await repo.createObservation({ title: 'x' }, { measured: '1' });
    const r = await repo.createReservation(o.id);
    await repo.create('tasks', { title: 't', description: '', priority: 'normale', status: 'À faire', observationId: o.id } as any);
    await repo.remove('observations', o.id);
    expect([await db.reservations.count(), await db.nonConformities.count()]).toEqual([0, 0]);
    expect((await db.tasks.toArray())[0].observationId).toBeUndefined();
    expect(r.ref).toBe('RES-001');
  });
  it('test 4 : tâche liée à D4D, et entreprise utilisée non supprimable', async () => {
    await commitDrafts(analyzeSync('Penser à relancer D4D pour les plans', await ctx()).drafts, 'x', noMedia);
    expect(await db.tasks.where('companyId').equals('co-d4d').count()).toBe(1);
    await expect(repo.remove('companies', 'co-d4d')).rejects.toThrow();
  });
  it('test 6 : effectifs de trois entreprises, relevés successifs non additionnés', async () => {
    for (const [companyId, count, time] of [['co-alfa', 2, '08:00'], ['co-alfa', 3, '14:00'], ['co-d4d', 4, '08:00'], ['co-bravo', 5, '09:00']] as const)
      await repo.create('workforce', { companyId, count, time, date: T } as any);
    const rows = dailyWorkforce(await db.workforce.toArray(), T);
    expect(rows).toHaveLength(3); expect(dailyTotal(rows)).toBe(12);
  });
});

describe('réunions, dépendances, assistant', () => {
  it('test 8 : extraction des actions sans invention', async () => {
    const d = extractMeeting("Planning des cloisons au R+1.\nDécision : teinte RAL 9010 validée\n- D4D doit reprendre le plafond avant le 4 décembre\n- En attente de l'alimentation provisoire\n- Point CTA à revoir\nALFA et BRAVO doivent se coordonner", T, (await ctx()).companies);
    expect(d.map((x) => x.type)).toEqual(['sujet', 'decision', 'action', 'blocage', 'revoir', 'action']);
    expect(d[2]).toMatchObject({ companyId: 'co-d4d', dueDate: '2026-12-04' });
    expect(d[3].companyId).toBeUndefined(); expect(d[5].companyId).toBeUndefined();
  });
  it('prérequis et dépendances', () => {
    const base = { prerequisites: [], dependsOn: [], status: 'Prévu', createdAt: '', updatedAt: '' } as any;
    const a = { ...base, id: 'a', title: 'Alim provisoire', startDate: T, endDate: T };
    const b = { ...base, id: 'b', title: 'CTA', startDate: '2026-12-02', endDate: '2026-12-02', dependsOn: ['a'], prerequisites: [{ id: 'p', label: 'Alim', done: false, taskId: 't' }] };
    expect(readiness(b, [a, b], [{ id: 't', status: 'À faire' } as any]).blockers).toHaveLength(2);
    expect(readiness(b, [{ ...a, status: 'Terminé' }, b], [{ id: 't', status: 'Terminé' } as any]).ready).toBe(true);
  });
  it('assistant : filtre sur les données réelles et refuse le hors-sujet', async () => {
    const o = await repo.createObservation({ title: 'Porte', kind: 'reserve', building: 'A1', companyId: 'co-d4d' });
    await repo.createReservation(o.id);
    const s = await loadSnapshot();
    expect(ask('Quelles sont les réserves ouvertes du bâtiment A1 ?', s, T).sections[0].lines).toHaveLength(1);
    expect(ask('Quelles sont les réserves ouvertes du bâtiment B2 ?', s, T).sections[0].lines).toHaveLength(0);
    expect(ask('Que doit reprendre D4D cette semaine ?', s, T).refused).toBeFalsy();
    expect(ask('Pourquoi le chantier est en retard ?', s, T).refused).toBe(true);
    expect(ask('Raconte une blague', s, T).refused).toBe(true);
    expect(ask('Prépare-moi les points à aborder avec ALFA demain', s, T).sections).toHaveLength(5);
  });
});

describe('sauvegarde', () => {
  it('test 10 : export, réinitialisation, restauration à l\'identique', async () => {
    const o = await repo.createObservation({ title: 'Accents éàç' });
    await repo.create('photos', { data: new Uint8Array(70000).fill(7).buffer, mime: 'image/jpeg', caption: '', takenAt: T, phase: 'avant', observationId: o.id } as any);
    const json = await buildBackup();
    await wipeAll();
    expect(await db.observations.count()).toBe(0);
    await restoreBackup(parseBackup(json), 'replace');
    expect((await db.observations.get(o.id))?.title).toBe('Accents éàç');
    const p = (await db.photos.toArray())[0];
    expect(p.data.byteLength).toBe(70000); expect(new Uint8Array(p.data)[69999]).toBe(7);
    expect(await db.companies.count()).toBe(7);
  });
  it('fusion : pas de doublon, la version récente gagne, références uniques', async () => {
    const o = await repo.createObservation({ title: 'PC', kind: 'reserve' }); await repo.createReservation(o.id);
    const pc = await buildBackup(); await wipeAll();
    const o2 = await repo.createObservation({ title: 'Tel', kind: 'reserve' }); await repo.createReservation(o2.id);
    await restoreBackup(parseBackup(pc), 'merge'); await restoreBackup(parseBackup(pc), 'merge');
    expect(await db.observations.count()).toBe(2); expect(await db.companies.count()).toBe(7);
    expect((await db.reservations.toArray()).map((r) => r.ref).sort()).toEqual(['RES-001', 'RES-002']);
  });
  it('fichier invalide rejeté sans toucher aux données', async () => {
    expect(() => parseBackup('{"a":1}')).toThrow(); expect(() => parseBackup('xx')).toThrow();
  });
  it('CSV : échappement et formules neutralisées', () => expect(toCSV([['=1+1', 'a;b']])).toBe("﻿'=1+1;\"a;b\""));
});

describe('comptage rapide des effectifs', () => {
  const day = '2026-11-28';
  const all = async () => (await db.workforce.toArray()).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  it('des appuis rapprochés, même simultanés, ne font qu\'un relevé', async () => {
    await Promise.all([1, 2, 3].map(() => adjustWorkforce('co-alfa', day, 1, '08:00')));
    await adjustWorkforce('co-alfa', day, -1, '08:01');
    expect((await all()).map((e) => e.count)).toEqual([2]);
  });
  it('jamais de nombre négatif ni de relevé vide', async () => {
    await adjustWorkforce('co-alfa', day, -1, '08:00');
    expect(await all()).toHaveLength(0);
  });
  it('un relevé saisi autrement est conservé : le + crée un nouveau relevé', async () => {
    await db.workforce.add({ id: 'w1', companyId: 'co-alfa', date: day, time: '14:00', count: 4, createdAt: '2026-11-28T10:00:00.000Z', updatedAt: '2026-11-28T10:00:00.000Z' });
    await adjustWorkforce('co-alfa', day, 1, '09:00');
    expect((await all()).map((e) => [e.count, e.time])).toEqual([[4, '14:00'], [5, '14:00']]);
  });
});
