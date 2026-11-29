/** Tests de bout en bout (les 12 critères) dans Chromium. Prérequis : npm run build && npm run preview. */
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync, crc32 } from 'node:zlib';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const URL_ = process.env.APP_URL ?? 'http://localhost:4173/';
const dir = mkdtempSync(join(tmpdir(), 'cos-'));

function png(w, h, [r, g, b]) {
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const body = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(body)); return Buffer.concat([l, body, c]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array(w).fill([r, g, b]).flat())]);
  const file = join(dir, `${r}-${g}.png`);
  writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(Buffer.concat(Array(h).fill(row)))), chunk('IEND', Buffer.alloc(0))]));
  return file;
}

const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
const profile = mkdtempSync(join(tmpdir(), 'cos-profil-'));
const opts = { ...devices['iPhone 13'], timezoneId: 'Indian/Reunion', locale: 'fr-FR', acceptDownloads: true, permissions: ['microphone'], args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] };
await browser.close();
let ctx, p; const errors = []; const external = [];
async function launch() {
  ctx = await chromium.launchPersistentContext(profile, opts);
  p = ctx.pages()[0] ?? (await ctx.newPage()); p.setDefaultTimeout(8000);
  p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  ctx.on('request', (r) => { const u = r.url(); if (!u.startsWith(new URL(URL_).origin) && !/^(blob|data):/.test(u)) external.push(u); });
  // Horloge fixe pour des dates reproductibles : vendredi 27/11/2026, heure de La Réunion.
  await p.clock.setSystemTime(new Date('2026-11-27T08:00:00+04:00'));
}
const nav = async (r) => { await p.goto(URL_ + '#/' + r); await p.waitForTimeout(150); await p.locator('main h1, main [data-testid^="stat-"]').first().waitFor(); };
const assert = (c, msg) => { if (!c) throw new Error(msg); };
const see = (text) => p.getByText(text).first().waitFor();
const btn = (name) => p.getByRole('button', { name, exact: true });
const field = (name) => p.getByRole('dialog').getByLabel(name, { exact: true });
const db = (table) => p.evaluate((t) => new Promise((ok, ko) => { const o = indexedDB.open('chantier-os'); o.onerror = () => ko(o.error); o.onsuccess = () => { const q = o.result.transaction(t).objectStore(t).getAll(); q.onsuccess = () => { ok(q.result.map((r) => (r.data ? { ...r, data: r.data.byteLength } : r))); o.result.close(); }; }; }), table);

async function capture(text, { photo, vocal } = {}) {
  await p.getByRole('button', { name: 'Ajouter', exact: true }).filter({ visible: true }).last().click();
  await btn(vocal ? 'Enregistrer un vocal' : 'Saisir du texte').click();
  if (vocal) {
    await see('enregistrement'); await p.waitForTimeout(900); await btn('Pause').click(); await see('en pause'); await btn('Reprendre').click(); await p.waitForTimeout(700);
    await btn('Arrêter').click(); await p.locator('audio').waitFor();
  }
  await p.getByLabel('Transcription / texte').fill(text);
  if (photo) { await p.getByTestId('file-Galerie').setInputFiles(photo); await p.locator('[role=dialog] img').waitFor(); }
  await p.getByRole('button', { name: 'Analyser et vérifier' }).click();
  await see('Synthèse');
}
async function confirmCapture() {
  for (const c of await p.getByLabel("J'ai vérifié ces points").all()) await c.check();
  await btn('Confirmer et enregistrer').click();
  await p.getByRole('dialog').waitFor({ state: 'detached' });
}

const results = [];
async function test(name, fn) {
  try { await fn(); results.push(['OK ', name]); console.log('OK    ', name); }
  catch (e) { results.push(['KO ', name]); console.log('ÉCHEC ', name, '\n       ', e.message.split('\n').slice(0, 6).join('\n        ')); await p.screenshot({ path: join(dir, `echec-${results.length}.png`) }); console.log('        capture :', join(dir, `echec-${results.length}.png`)); await p.goto(URL_ + '#/'); await p.reload(); }
}

await launch(); await p.goto(URL_); await see('Actions prioritaires');
await test('Installation neuve : aucune entreprise préchargée', async () => {
  await nav('entreprises'); await see(/Ajoutez vos entreprises/); assert((await db('companies')).length === 0, 'liste non vide');
});
const COMPANIES = [['co-alfa', 'ALFA', 'alfa'], ['co-bravo', 'BRAVO', 'bravo'], ['co-d4d', 'D4D', 'd 4 d'], ['co-echo', 'ECHO', 'echo, écho']]; // fictives
await p.evaluate((list) => new Promise((ok, ko) => { const o = indexedDB.open('chantier-os'); o.onsuccess = () => { const tx = o.result.transaction('companies', 'readwrite'); const d = new Date().toISOString(); for (const [id, name, aliases] of list) tx.objectStore('companies').add({ id, name, aliases, trade: '', contacts: '', notes: '', createdAt: d, updatedAt: d }); tx.oncomplete = () => { o.result.close(); ok(); }; tx.onerror = () => ko(tx.error); }; }), COMPANIES);
await p.reload(); await nav('');

await test('T1 observation conservée après fermeture complète du navigateur', async () => {
  await nav('qualite'); await btn('Ajouter').first().click();
  await field('Titre').fill('Fissure sur voile béton'); await btn('Enregistrer').click(); await see('Historique des modifications');
  await ctx.close(); await launch(); await nav('qualite'); await see('Fissure sur voile béton');
});

await test('T2 photo conservée, compressée, et comparaison avant/après', async () => {
  await nav('qualite'); await p.getByText('Fissure sur voile béton').click();
  await p.getByTestId('file-Photo avant').setInputFiles(png(3000, 2000, [200, 80, 20])); await p.locator('main img').first().waitFor();
  await p.getByTestId('file-Photo après').setInputFiles(png(800, 600, [20, 120, 60])); await p.getByTestId('comparaison').waitFor();
  await p.reload(); await p.getByTestId('comparaison').waitFor();
  const photos = await db('photos'); assert(photos.length === 2, 'deux photos attendues');
  const size = await p.locator('main img').first().evaluate(async (i) => { await i.decode(); return Math.max(i.naturalWidth, i.naturalHeight); });
  assert(size <= 1600, 'photo non compressée : ' + size);
});

const PHRASE = "Aujourd'hui j'ai constaté que la réservation de la porte de la chambre 204 au R+2 du bâtiment A1 fait 90 cm au lieu de 100 cm. D4D doit reprendre ça mercredi prochain.";
await test('T3 saisie : non-conformité + intervention séparées, validation obligatoire', async () => {
  await nav(''); await capture(PHRASE);
  assert((await p.getByTestId('brouillon').count()) === 2, '2 brouillons attendus');
  assert((await db('observations')).length === 1, 'rien ne doit être écrit avant validation');
  await confirmCapture();
  const obs = (await db('observations')).find((o) => o.room === 'Chambre 204');
  const nc = (await db('nonConformities')).find((n) => n.observationId === obs.id);
  const ev = (await db('events')).find((e) => e.observationId === obs.id);
  assert(obs.building === 'A1' && obs.level === 'R+2' && obs.companyId === 'co-d4d', 'extraction incorrecte');
  assert(nc.measured === '90 cm' && nc.expected === '100 cm', 'dimensions incorrectes');
  assert(ev.type === 'reprise' && ev.date === '2026-12-02', 'intervention incorrecte ' + ev?.date);
});

await test('Saisie à 3 éléments + photo + vocal (pause, écoute) conservés', async () => {
  await nav(''); await capture("J'ai vu trois personnes d'ALFA au R+1 et j'ai remarqué une fuite dans le local technique. ECHO doit intervenir demain.", { vocal: true, photo: png(900, 700, [30, 60, 200]) });
  assert((await p.getByTestId('brouillon').count()) === 3, '3 brouillons attendus');
  await confirmCapture();
  const a = await db('audios'); assert(a.length === 1 && a[0].data > 500, 'audio absent');
  assert((await db('photos')).length === 3, 'photo de saisie absente');
  await nav('qualite'); await p.getByText(/fuite dans le local technique/i).click(); await p.locator('main audio').waitFor(); await p.locator('main img').first().waitFor();
});

await test('Écran de validation : modification, reclassement et annulation', async () => {
  await nav(''); const before = (await db('tasks')).length;
  await capture('Le soleil tape fort');
  assert(await btn('Confirmer et enregistrer').isDisabled(), 'confirmation possible sans vérification');
  await btn('Annuler').click(); await btn('Abandonner').click();
  await capture('Il faut commander les cales');
  await btn('Modifier').first().click(); await field('Titre').fill('Commander les cales de réglage'); await confirmCapture();
  const t = await db('tasks'); assert(t.length === before + 1 && t.some((x) => x.title === 'Commander les cales de réglage'), 'modification perdue');
});

await test('T4 tâche D4D visible dans la fiche entreprise, avec effet « Terminé »', async () => {
  await nav(''); await p.getByRole('button', { name: 'Ajouter', exact: true }).filter({ visible: true }).last().click(); await btn('Ajouter une tâche manuellement').click();
  await field('Titre').fill('Valider les plans de cloisons'); await field('Entreprise').selectOption('co-d4d'); await btn('Enregistrer').click(); await p.getByRole('heading', { name: 'Tâches et pense-bête' }).waitFor(); await see('Valider les plans de cloisons');
  await nav('entreprises/co-d4d'); await p.getByRole('button', { name: /^Tâches/ }).click(); await see('Valider les plans de cloisons');
  await btn('Terminer : Valider les plans de cloisons').click(); await btn('Rouvrir : Valider les plans de cloisons').waitFor();
});

await test('T5 intervention de mercredi visible en vues jour, semaine, mois', async () => {
  await nav(''); await capture('ALFA intervient mercredi à 8h au R+1 du bâtiment A1'); await confirmCapture();
  await nav('calendrier/2026-12-02');
  for (const v of ['Jour', 'Semaine', 'Mois']) { await btn(v).click(); await see(/ALFA intervient mercredi/); }
  await p.getByText(/ALFA intervient mercredi/).first().click(); await field('Heure').fill('09:30'); await btn('Enregistrer').click(); await see('09:30');
});

await test('T6 effectifs de trois entreprises, relevés non additionnés, correction', async () => {
  await nav(''); await capture("J'ai vu 2 personnes d'BRAVO, 4 de D4D et cinq gars de ECHO."); await confirmCapture();
  await nav(''); await capture("J'ai vu 6 personnes de D4D au R+2"); await confirmCapture();
  await nav('effectifs'); // ALFA 3 + BRAVO 2 + D4D 6 (dernier) + ECHO 5
  const total = async () => (await p.getByTestId('total-jour').innerText()).match(/\d+/)[0];
  assert((await total()) === '16', 'total ' + (await total()));
  await p.getByText(/— 6 personnes/).click(); await field('Nombre de personnes').fill('7'); await btn('Enregistrer').click();
  await p.waitForFunction(() => document.querySelector('[data-testid=total-jour]').textContent.startsWith('17'));
  const [dl] = await Promise.all([p.waitForEvent('download'), btn('CSV').click()]).catch(async () => [null]);
  if (dl) { const csv = readFileSync(await dl.path(), 'utf8'); assert(csv.includes('Effectif observé') && csv.includes('D4D'), 'CSV incomplet'); } else throw new Error('CSV non téléchargé');
});

await test('T7 réserve : transformation, cycle de levée, historique', async () => {
  await nav('qualite'); await p.getByText('Fissure sur voile béton').click(); await btn('Transformer en réserve').click(); await see('Cycle de levée');
  await btn('6. Levée').click(); await see('La reprise doit être effectuée avant la levée.');
  await btn('2. Transmise').click();
  for (const s of ['3. Programmée', '4. Reprise effectuée']) { await btn(s).click(); await btn('Confirmer').click(); await p.getByRole('dialog').waitFor({ state: 'detached' }); }
  await btn('5. À vérifier').click(); await btn('6. Levée').click(); await btn('Confirmer').click(); await p.getByRole('dialog').waitFor({ state: 'detached' });
  const r = (await db('reservations'))[0]; assert(r.status === 'Levée' && r.liftedDate === '2026-11-27' && r.fixedDate, 'cycle incomplet');
  assert((await db('photos')).filter((x) => x.reservationId === r.id).length === 2, 'photos non reprises sur la réserve');
  await see('Historique des modifications'); await see(/À vérifier → Levée, date de levée/);
});

await test('Qualité : « Reprise effectuée » distincte de « conformité vérifiée »', async () => {
  await nav('qualite'); await p.getByText(/réservation de la porte/i).first().click();
  const verify = p.getByRole('button', { name: 'Vérifier la conformité et clôturer' });
  assert(await verify.isDisabled(), 'clôture possible avant reprise');
  await btn('Reprise effectuée').click(); await p.locator('main button:enabled', { hasText: 'Vérifier la conformité' }).waitFor();
  assert((await db('observations')).find((o) => o.room === 'Chambre 204').status === 'Reprise effectuée', 'statut');
  await verify.click(); await p.getByLabel("J'ai contrôlé la reprise et elle est conforme.").check(); await p.getByLabel('Vérifié par').fill('Testeur'); await btn('Valider et clôturer').click();
  await see(/Conformité vérifiée le .* par Testeur/);
  const [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Exporter la fiche en PDF' }).click()]);
  assert(readFileSync(await dl.path()).subarray(0, 4).toString() === '%PDF', 'PDF observation');
});

await test('Look ahead : avertissement de dépendance, levé quand la tâche est terminée', async () => {
  await nav('taches'); await btn('Ajouter').first().click(); await field('Titre').fill('Alimentation provisoire CTA'); await field('Entreprise').selectOption('co-bravo'); await btn('Enregistrer').click();
  await nav('lookahead'); await p.getByRole('tab', { name: 'Interventions' }).click(); await btn('Planifier').click(); await field('Intervention').fill('Pose CTA'); await field('Entreprise').selectOption('co-alfa');
  await field('Début').fill('2026-12-02'); await field('Fin').fill('2026-12-03');
  await field('Nouveau prérequis').fill('Alimentation provisoire par BRAVO'); await p.getByRole('dialog').getByRole('button', { name: 'Ajouter', exact: true }).click();
  await field('Tâche liée au prérequis').selectOption({ label: 'Alimentation provisoire CTA (À faire)' }); await btn('Enregistrer').click();
  await see('Non réalisable en l\'état'); await nav(''); await see(/Pose CTA/); await see(/Alimentation provisoire par BRAVO/);
  await nav('taches'); await btn('Terminer : Alimentation provisoire CTA').click(); await nav('lookahead'); await p.getByRole('tab', { name: 'Interventions' }).click(); await see('Prérequis déclarés validés');
});

let meetingText;
await test('T8 réunion : extraction, validation, tâches, PDF du compte rendu, import PDF', async () => {
  await nav('reunions'); await btn('Réunion').click(); await btn('Enregistrer').click(); await see('Extraire les points');
  meetingText = 'Planning des cloisons au R+1.\nDécision : teinte RAL 9010 validée\nD4D doit reprendre le plafond avant le 4 décembre\nEn attente de l\'alimentation provisoire\nPoint CTA à revoir';
  await p.getByLabel('Notes de réunion').fill(meetingText); await p.waitForTimeout(400);
  const before = (await db('tasks')).length;
  await p.getByRole('button', { name: 'Extraire les points' }).click();
  assert((await p.getByTestId('point').count()) === 5, 'points : ' + (await p.getByTestId('point').count()));
  assert((await db('meetingActions')).length === 0, 'écrit avant validation');
  await p.getByRole('button', { name: /^Confirmer \(5\)/ }).click(); await p.getByRole('dialog').waitFor({ state: 'detached' });
  const tasks = await db('tasks'); assert(tasks.length === before + 1, 'une seule action → une tâche');
  const t = tasks.find((x) => x.meetingId); assert(t.companyId === 'co-d4d' && t.dueDate === '2026-12-04', 'attribution');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Exporter en PDF' }).click()]);
  const pdf = join(dir, 'cr.pdf'); await dl.saveAs(pdf); assert(statSync(pdf).size > 1500, 'PDF vide');
  await p.getByLabel('Notes de réunion').fill(''); await p.getByTestId('file-Importer un PDF').setInputFiles(pdf);
  await p.waitForFunction(() => document.querySelector('[aria-label="Notes de réunion"]').value.includes('RAL 9010'), null, { timeout: 15000 });
});

await test('Assistant et recherche sur les données réelles', async () => {
  await nav('assistant'); const q = async (x) => { await p.getByLabel('Votre question').fill(x); await btn('Interroger').click(); return p.getByTestId('reponse').innerText(); };
  assert((await q('Fais-moi le bilan des effectifs de ce matin')).includes('17'), 'effectifs');
  const pa = await q('Prépare-moi les points à aborder avec ALFA demain'); assert(pa.includes('Pose CTA'.slice(0, 4)), 'points ALFA');
  assert((await q('Quel est le budget du chantier ?')).includes('ne peux pas'), 'doit refuser');
  await nav('recherche'); await p.getByLabel('Rechercher partout').fill('chambre 204'); await see('Observations (1)');
});

await test('T9 hors connexion : rechargement, saisie, écriture, PDF', async () => {
  await nav(''); await p.evaluate(() => navigator.serviceWorker.ready); await p.reload(); await p.waitForFunction(() => !!navigator.serviceWorker.controller);
  await ctx.setOffline(true); await p.reload(); await see('Actions prioritaires'); await see('Hors connexion');
  await capture('Infiltration en toiture du bâtiment A1'); await confirmCapture(); await p.reload(); await see(/Infiltration en toiture/);
  for (const r of ['qualite', 'reserves', 'calendrier', 'effectifs', 'materiel', 'lookahead', 'reunions', 'photos', 'assistant', 'reglages']) await nav(r);
  // Les modules chargés à la demande (PDF) doivent aussi être en cache.
  await nav('reunions'); await p.getByText('Réunion de chantier').first().click();
  const [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Exporter en PDF' }).click()]); assert(await dl.path(), 'PDF hors ligne');
  await p.getByTestId('file-Importer un PDF').setInputFiles(await dl.path().then((x) => ({ name: 'cr.pdf', mimeType: 'application/pdf', buffer: readFileSync(x) }))); await see('Texte du PDF ajouté aux notes');
  await ctx.setOffline(false);
});

await test('T10 sauvegarde complète → réinitialisation → restauration à l\'identique', async () => {
  const TABLES = ['projects', 'companies', 'observations', 'nonConformities', 'reservations', 'tasks', 'events', 'workforce', 'meetings', 'meetingActions', 'lookAhead', 'photos', 'audios', 'attachments'];
  const dump = async () => { const o = {}; for (const t of TABLES) o[t] = await db(t); return JSON.stringify(o); };
  const before = await dump();
  await nav('reglages'); await p.getByRole('button', { name: 'Préparer la sauvegarde JSON' }).click();
  const [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: /Enregistrer le fichier/ }).click()]);
  const file = join(dir, 'sauvegarde.json'); await dl.saveAs(file);
  await p.getByRole('button', { name: 'Réinitialiser toutes les données' }).click(); await btn('Continuer').click(); await btn('Tout effacer').click();
  await see('Actions prioritaires'); await p.waitForTimeout(500);
  assert((await db('observations')).length === 0 && (await db('photos')).length === 0, 'non réinitialisé');
  await nav('reglages'); await p.getByTestId('file-Restaurer une sauvegarde').setInputFiles(file); await see(/efface les données actuelles/);
  await p.getByRole('button', { name: 'Remplacer mes données actuelles' }).click(); await btn('Remplacer').click(); await see('Sauvegarde restaurée');
  assert((await dump()) === before, 'données différentes après restauration');
});

await test('Démonstration : chargement puis suppression sans toucher aux vraies données', async () => {
  const n = async () => (await Promise.all(['observations', 'tasks', 'events', 'workforce', 'lookAhead', 'reservations', 'nonConformities'].map(async (t) => (await db(t)).length))).join();
  const before = await n(); await nav('reglages');
  await btn('Charger un jeu de démonstration').click(); await see('Démonstration chargée');
  await btn('Supprimer les données de démonstration').click(); await see('Démonstration supprimée');
  assert((await n()) === before, `${before} ≠ ${await n()}`);
});

await test('Tableau de visibilité : import Excel, modification, ajout, export et réimport protégé (390 px)', async () => {
  const fixture = (await import('./boardFixture.ts')).fixtureWorkbook();
  await nav('lookahead'); await p.getByRole('tab', { name: 'Tableau Excel' }).click();
  await p.getByTestId('file-tableau').setInputFiles({ name: 'visibilite-demo.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from(fixture) });
  await see('Tableau importé'); await p.getByRole('button', { name: 'S48', exact: false }).first().click();
  assert((await p.getByTestId('tache-tableau').count()) === 2, 'semaine 48 : 2 tâches attendues');
  await see(/bloquée\(s\) sans point sur cette semaine/);
  await p.getByLabel('État : Pose réseaux').selectOption('Terminé'); await see('Modifications pas encore exportées');
  await btn('Tâche').click(); await p.getByRole('dialog').getByLabel('Entreprise', { exact: true }).selectOption('ALFA');
  await field('Tâche').fill('Contrôle ajouté au téléphone'); await btn('Enregistrer').click(); await see('Enregistré dans le tableau');
  await see('Contrôle ajouté au téléphone');
  await p.reload(); await see('Contrôle ajouté au téléphone');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Exporter Excel' }).click()]);
  assert(dl.suggestedFilename() === 'visibilite-demo.xlsx', dl.suggestedFilename());
  const out = join(dir, 'export.xlsx'); await dl.saveAs(out); await see('Dernières modifications exportées');
  await p.getByTestId('file-tableau').setInputFiles({ name: 'visibilite-demo.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from(fixture) });
  await see('Remplacer le tableau ?'); await see(/état Terminé → En cours/); await p.getByRole('dialog').getByRole('button', { name: 'Annuler' }).click(); await see('Contrôle ajouté au téléphone');
  await p.getByTestId('file-tableau').setInputFiles(out); await see('Aucune différence sur les tâches.'); await p.getByRole('dialog').getByRole('button', { name: 'Remplacer', exact: true }).click(); await see('Aucune modification depuis');
  await btn('Options du tableau').click(); await btn('Passer à la semaine suivante').click(); await p.getByRole('alertdialog').getByRole('button', { name: 'Passer', exact: true }).click(); await see('Semaine 49 · 30/11 - 04/12');
  for (const w of [320, 390, 1440]) { await p.setViewportSize({ width: w, height: 800 }); await p.waitForTimeout(150); const sw = await p.evaluate(() => document.documentElement.scrollWidth); assert(sw <= w + 1, `débordement ${sw}@${w}`); }
  await p.setViewportSize({ width: 390, height: 844 });
});

await test('T11 affichage iPhone (390 px et 320 px) et ordinateur : aucun débordement', async () => {
  const ids = { o: (await db('observations'))[0].id, r: (await db('reservations'))[0].id, m: (await db('meetings'))[0].id, e: (await db('events'))[0] };
  const routes = ['', 'qualite', `qualite/${ids.o}`, 'reserves', `reserves/${ids.r}`, 'taches', 'calendrier', 'effectifs', 'entreprises', 'entreprises/co-d4d', 'materiel', 'lookahead', 'reunions', `reunions/${ids.m}`, 'photos', 'assistant', 'recherche', 'reglages', 'plus'];
  const bad = [];
  for (const [w, h] of [[390, 844], [320, 568], [1440, 900]]) {
    await p.setViewportSize({ width: w, height: h });
    for (const r of routes) { await nav(r); await p.waitForTimeout(120); const sw = await p.evaluate(() => document.documentElement.scrollWidth); if (sw > w + 1) bad.push(`${r}@${w}: ${sw}`); if (r === '' && w !== 320 && process.env.SHOTS) await p.screenshot({ path: join(process.env.SHOTS, `accueil-${w}.png`) }); }
  }
  await p.setViewportSize({ width: 390, height: 844 });
  assert(!bad.length, bad.join(' ; '));
});

await test('Période sur plusieurs jours, effectifs en liste et constat négatif', async () => {
  await nav(''); await capture('BRAVO intervient du 2 au 4 décembre au sous-sol'); await see(/Jusqu'au/); await confirmCapture();
  const e = (await db('events')).find((x) => x.endDate === '2026-12-04'); assert(e && e.date === '2026-12-02', 'période non enregistrée');
  for (const d of ['2026-12-02', '2026-12-03', '2026-12-04']) { await nav('calendrier/' + d); await btn('Jour').click(); await see(/BRAVO intervient du 2 au 4/); }
  await nav('calendrier/2026-12-05'); await see('Aucun élément sur la période.');
  await nav('calendrier/2026-12-03'); await p.getByText(/BRAVO intervient du 2 au 4/).first().click();
  await field('Fin (si plusieurs jours)').fill('2026-12-01'); await btn('Enregistrer').click(); await see('La fin précède le début.'); await btn('Annuler').click();
  const before = (await db('nonConformities')).length;
  await nav(''); await capture("Je n'ai pas constaté de fissure"); await see(/Constat négatif/); await confirmCapture();
  assert((await db('nonConformities')).length === before, 'fausse non-conformité créée');
  await nav(''); await capture('ALFA 5 personnes, BRAVO 3, D4D 6');
  assert((await p.locator('[data-testid=brouillon][data-kind=effectif]').count()) === 3, 'liste d\'effectifs non reconnue'); await confirmCapture();
});

await test('Effectifs : boutons + et −', async () => {
  await nav('effectifs'); const row = p.getByTestId('comptage-ECHO'); const val = row.locator('output');
  await p.getByLabel('Jour affiché').fill('2026-12-10');
  const plus = p.getByRole('button', { name: 'Ajouter une personne : ECHO' }); const minus = p.getByRole('button', { name: 'Retirer une personne : ECHO' });
  assert(await minus.isDisabled(), '− actif à zéro');
  for (let i = 0; i < 3; i++) await plus.click(); await minus.click();
  await p.waitForFunction(() => document.querySelector('[data-testid="comptage-ECHO"] output').textContent === '2');
  await p.reload(); await p.getByLabel('Jour affiché').fill('2026-12-10'); assert((await val.innerText()) === '2', 'non conservé');
  assert((await db('workforce')).filter((w) => w.date === '2026-12-10').length === 1, 'un seul relevé attendu');
  for (const w of [320, 390]) { await p.setViewportSize({ width: w, height: 844 }); assert((await p.evaluate(() => document.documentElement.scrollWidth)) <= w + 1, 'débordement ' + w); }
});

await test('Réserves : sélection multiple et PDF groupé', async () => {
  await nav('reserves'); await p.getByRole('main').getByRole('button', { name: 'Ajouter', exact: true }).click(); await field('Intitulé').fill('Peinture à reprendre'); await field('Description').fill('Traces sur le mur nord'); await btn('Enregistrer').click(); await see('Cycle de levée');
  await nav('reserves'); await btn('Toutes').click(); await btn('Sélectionner').click(); await see('0 réserve sélectionnée');
  const make = p.getByRole('button', { name: 'Générer le PDF' }); assert(await make.isDisabled(), 'actif sans sélection');
  await p.getByRole('button', { name: /Cocher les réserves affichées/ }).click();
  const n = await p.getByRole('checkbox').count(); assert(n >= 2, 'au moins deux réserves attendues'); await see(`${n} réserves sélectionnées`);
  const [dl] = await Promise.all([p.waitForEvent('download'), make.click()]); await dl.saveAs(process.env.PDF_OUT || '/tmp/cos-reserves.pdf');
  assert(/^Reserves-.*\.pdf$/.test(dl.suggestedFilename()), dl.suggestedFilename());
  await p.getByRole('searchbox').fill('introuvable'); await see(new RegExp(`dont ${n} masquée`)); await p.getByRole('searchbox').fill('');
  for (const w of [320, 390]) { await p.setViewportSize({ width: w, height: 844 }); assert((await p.evaluate(() => document.documentElement.scrollWidth)) <= w + 1, 'débordement ' + w); }
  await p.getByRole('checkbox').first().click(); await see(new RegExp(`^${n - 1} réserve`)); await btn('Terminer').click(); assert((await p.getByRole('checkbox').count()) === 0, 'mode non fermé');
  await p.getByText(/Peinture à reprendre/).first().click();
  const [one] = await Promise.all([p.waitForEvent('download'), btn('Fiche PDF').click()]); assert(/^Reserve-RES-\d+\.pdf$/.test(one.suggestedFilename()), one.suggestedFilename());
});

await test('Matériel : scan préremplit, validation obligatoire, historique et stock (hors connexion)', async () => {
  const page = await ctx.newPage(); await page.setViewportSize({ width: 900, height: 600 });
  await page.setContent('<body style="margin:0;background:#fff;font-family:Arial"><div style="padding:30px;font-size:22px"><b>LOUEUR FICTIF</b><h2>BON DE LIVRAISON N° 45012</h2><p>Date : 12/11/2026</p><table style="width:100%;border-collapse:collapse">' + [['Désignation', 'Quantité'], ['Panier de rangement', 4], ['Garde-corps provisoire', 25]].map((r) => '<tr>' + r.map((c) => '<td style="border:1px solid #444;padding:10px">' + c + '</td>').join('') + '</tr>').join('') + '</table></div></body>');
  const scan = join(dir, 'bon.png'); await page.screenshot({ path: scan }); await page.close();
  await p.evaluate(() => navigator.serviceWorker.ready); await nav('materiel'); await p.reload(); await see('Scanner un bon');
  await ctx.setOffline(true);
  try {
    await p.getByTestId('file-Photo ou PDF').setInputFiles(scan);
    await p.getByRole('dialog', { name: 'Vérifier le bon lu' }).waitFor({ timeout: 60000 });
    assert((await field('Numéro du bon').inputValue()) === '45012', 'numéro'); assert((await field('Date du bon').inputValue()) === '2026-11-12', 'date');
    assert((await p.getByTestId('ligne-bon').count()) === 2, 'deux lignes attendues');
    assert((await field('Quantité ligne 1').inputValue()) === '4' && (await field('Quantité ligne 2').inputValue()) === '25', 'quantités');
    assert((await db('slips')).length === 0 && (await db('materials')).length === 0, 'écriture avant validation');
    await btn('Valider le bon').click(); await see('Indiquez le fournisseur ou le parc.');
    await field('Fournisseur ou parc').fill('Parc Démo');
    await btn('Valider le bon').click(); await see('Ligne 1 : choisissez le matériel.');
    for (const i of [1, 2]) await field(`Matériel ligne ${i}`).selectOption('+');
    await btn('Valider le bon').click(); await see(/J’ai comparé avec le bon » avant/);
    await p.getByRole('dialog').getByRole('checkbox', { name: /J’ai comparé/ }).check();
    if (process.env.SHOTS) await p.screenshot({ path: join(process.env.SHOTS, 'bon-scan.png') });
    for (const w of [320, 390]) { await p.setViewportSize({ width: w, height: 844 }); const o = await p.getByRole('dialog').evaluate((d) => [...d.querySelectorAll('*')].some((e) => !e.closest('pre') && e.getBoundingClientRect().right > innerWidth + 1)); assert(!o, 'formulaire déborde à ' + w); }
    await btn('Valider le bon').click(); await p.getByRole('alertdialog').getByRole('button', { name: 'Annuler' }).click();
    assert((await db('slips')).length === 0, 'enregistré malgré annulation');
    await btn('Valider le bon').click(); await p.getByRole('alertdialog').getByRole('button', { name: 'Enregistrer', exact: true }).click();
    await see('N° 45012 · Parc Démo');
    assert((await db('slips')).length === 1 && (await db('materials')).length === 2 && (await db('attachments')).some((a) => a.name === 'bon.jpg'), 'bon, articles ou scan manquant');
    // Retour saisi à la main, puis quantité de départ.
    await btn('Retour').click(); await field('Numéro du bon').fill('9001'); await field('Fournisseur ou parc').fill('Parc Démo');
    assert((await field('Date du bon').inputValue()) === '2026-11-27', 'date du jour');
    await field('Matériel ligne 1').selectOption({ label: 'Panier de rangement' }); await field('Quantité ligne 1').fill('3');
    await btn('Valider le bon').click(); await p.getByRole('alertdialog').getByRole('button', { name: 'Enregistrer', exact: true }).click(); await see('N° 9001 · Parc Démo');
    await p.getByRole('searchbox').fill('45012'); await p.getByText('N° 9001 · Parc Démo').waitFor({ state: 'detached' }); await p.getByRole('searchbox').fill('');
    await p.getByLabel('Filtrer par date').fill('2026-11-27'); await p.getByText('N° 45012 · Parc Démo').waitFor({ state: 'detached' });
    await btn('Articles (2)').click(); await see('Stock inconnu'); await p.getByText('Panier de rangement').first().click();
    await field('Quantité de départ').fill('10'); await field('Valable à la date du').fill('2026-11-01'); await btn('Enregistrer').click(); await see('Sur chantier : 11');
    await p.reload(); await see('Historique (2)');
    await p.getByText('N° 45012 · Parc Démo').click(); await see('bon.jpg');
    if (process.env.SHOTS) await p.screenshot({ path: join(process.env.SHOTS, 'bon-detail.png') });
  } finally { await ctx.setOffline(false); }
  await btn('Modifier').click(); await field('Numéro du bon').fill('45013'); await btn('Valider le bon').click(); await p.getByRole('alertdialog').getByRole('button', { name: /Enregistrer/ }).click(); await see('Bon n° 45013');
  assert((await db('slips')).length === 2, 'doublon à la modification');
  for (const w of [320, 390, 1440]) { await p.setViewportSize({ width: w, height: 844 }); for (const r of ['materiel', 'materiel/' + (await db('slips'))[0].id]) { await nav(r); assert((await p.evaluate(() => document.documentElement.scrollWidth)) <= w + 1, `débordement ${r} ${w}`); } }
  await p.setViewportSize({ width: 390, height: 844 });
});

await test('T12 aucune requête externe, aucune clé API dans le code', async () => {
  assert(!external.length, 'requêtes externes : ' + external.join(', '));
  const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
  const src = walk('src').map((f) => readFileSync(f, 'utf8')).join('\n');
  assert(!/api[_-]?key|sk-[a-z0-9]{20}|Authorization|fetch\(\s*['"]https?:/i.test(src), 'clé ou appel distant trouvé');
});

await test('Aucune erreur JavaScript pendant tout le parcours', async () => assert(!errors.length, [...new Set(errors)].join('\n')));
await ctx.close();
const ko = results.filter(([r]) => r === 'KO ').length;
console.log(`\n${results.length - ko}/${results.length} tests réussis`);
process.exit(ko ? 1 : 0);
