/** Jeu de démonstration : chaque fiche porte demo=true et un titre « [DÉMO] », et se supprime en un geste. */
import { db } from './db';
import { createObservation, createReservation, create } from './repo';
import { addDays, todayISO, weekStart } from '../logic/dates';

export const hasDemo = async () => (await Promise.all(db.tables.map((t) => t.filter((r: any) => r.demo === true).count()))).some((n) => n > 0);

export async function loadDemo() {
  if (await hasDemo()) return;
  const t = todayISO(); const demo = true;
  await db.transaction('rw', db.tables, async () => {
    for (const [id, name, trade] of [['demo-plaquiste', '[DÉMO] Plaquiste', 'Plâtrerie'], ['demo-elec', '[DÉMO] Électricien', 'Électricité'], ['demo-plombier', '[DÉMO] Plombier', 'Plomberie'], ['demo-cvc', '[DÉMO] Climaticien', 'CVC']])
      await create('companies', { id, demo, name, trade, aliases: '', contacts: '', notes: '' } as any);
    const o = await createObservation({ demo, title: '[DÉMO] Réservation de porte trop étroite', building: 'DEMO', level: 'R+2', room: 'Chambre 204', companyId: 'demo-plaquiste', priority: 'haute', dueDate: addDays(t, 4) }, { measured: '90 cm', expected: '100 cm' });
    await db.nonConformities.where('observationId').equals(o.id).modify({ demo: true });
    const o2 = await createObservation({ demo, kind: 'reserve', title: '[DÉMO] Reprise peinture du couloir', building: 'DEMO', level: 'RDC', companyId: 'demo-plaquiste', dueDate: addDays(t, -1) });
    await createReservation(o2.id, { demo });
    const task = await create('tasks', { demo, title: "[DÉMO] Relancer l'électricien : alimentation provisoire", description: '', companyId: 'demo-elec', dueDate: addDays(t, -2), priority: 'haute', status: 'À faire' } as any);
    await create('events', { demo, title: '[DÉMO] Intervention plomberie', type: 'intervention', date: t, time: '08:00', companyId: 'demo-plombier', status: 'Prévu' } as any);
    for (const [companyId, count, time] of [['demo-cvc', 2, '08:15'], ['demo-cvc', 3, '14:00'], ['demo-plaquiste', 4, '08:20']] as const)
      await create('workforce', { demo, companyId, count, time, date: t } as any);
    const start = addDays(weekStart(t), 9);
    await create('lookAhead', { demo, title: '[DÉMO] Pose CTA', companyId: 'demo-cvc', startDate: start, endDate: addDays(start, 1), status: 'Prévu', dependsOn: [], prerequisites: [{ id: 'demo-p', label: "Alimentation provisoire par l'électricien", done: false, taskId: task.id }] } as any);
  });
}

export async function removeDemo() {
  await db.transaction('rw', db.tables, async () => {
    const gone: string[] = [];
    for (const tb of db.tables) { if (tb.name === 'meta' || tb.name === 'logs') continue; const keys = await tb.filter((r: any) => r.demo === true).primaryKeys(); gone.push(...(keys as string[])); await tb.bulkDelete(keys); }
    await db.logs.filter((l) => gone.includes(l.entityId)).delete();
  });
}
