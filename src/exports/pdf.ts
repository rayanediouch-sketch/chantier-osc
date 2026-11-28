/** PDF générés localement (jsPDF, chargé à la demande). */
import type { Snapshot } from '../data/snapshot';
import { MEETING_ITEM_TYPES, type Meeting, type Observation, type Photo, type Reservation } from '../data/models';
import { fmt, fmtLong, todayISO } from '../logic/dates';
import { saveFile } from './download';

/** Les polices PDF standard ne couvrent que le jeu Latin-1 étendu. */
const clean = (s: string) => s.replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/…/g, '...').replace(/→/g, '->').replace(/œ/g, 'oe').replace(/Œ/g, 'OE').replace(/[  ]/g, ' ').replace(/[^\x09\x0a\x20-\xff]/g, '');

async function writer(title: string, sub: string) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  let y = 36;
  doc.setFillColor(15, 35, 66); doc.rect(0, 0, 210, 26, 'F'); doc.setTextColor(255); doc.setFont('helvetica', 'bold'); doc.setFontSize(15);
  doc.text(clean(title).slice(0, 70), 14, 12); doc.setFontSize(10); doc.setFont('helvetica', 'normal'); doc.text(clean(sub), 14, 20); doc.setTextColor(25);
  const room = (h: number) => { if (y + h > 282) { doc.addPage(); y = 18; } };
  const text = (s: string, o: { size?: number; bold?: boolean; indent?: number } = {}) => {
    const size = o.size ?? 10; doc.setFontSize(size); doc.setFont('helvetica', o.bold ? 'bold' : 'normal');
    for (const line of doc.splitTextToSize(clean(s), 182 - (o.indent ?? 0))) { room(size * 0.5); doc.text(line, 14 + (o.indent ?? 0), y); y += size * 0.47; }
    y += 1.2;
  };
  const heading = (s: string) => { room(16); y += 3; text(s, { size: 12, bold: true }); doc.setDrawColor(36, 99, 190); doc.line(14, y - 1.5, 196, y - 1.5); y += 3; };
  const image = (data: ArrayBuffer, mime: string, caption: string) => {
    if (!/jpe?g|png/.test(mime)) return;
    const u8 = new Uint8Array(data); const p = doc.getImageProperties(u8);
    const w = Math.min(85, (70 * p.width) / p.height), h = (w * p.height) / p.width;
    room(h + 8); doc.addImage(u8, /png/.test(mime) ? 'PNG' : 'JPEG', 14, y, w, h); y += h + 4; text(caption, { size: 8 });
  };
  const finish = async (name: string) => {
    const n = doc.getNumberOfPages();
    for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFontSize(8); doc.setTextColor(120); doc.text(`Édité le ${new Date().toLocaleDateString('fr-FR')} - page ${i}/${n}`, 196, 291, { align: 'right' }); }
    await saveFile(name, doc.output('arraybuffer'), 'application/pdf');
  };
  /** Photos par deux, côte à côte. */
  const gallery = (list: { data: ArrayBuffer; mime: string; caption: string }[]) => {
    const usable = list.filter((x) => /jpe?g|png/.test(x.mime));
    for (let i = 0; i < usable.length; i += 2) {
      const row = usable.slice(i, i + 2).map((x) => {
        const u8 = new Uint8Array(x.data), pr = doc.getImageProperties(u8), w = Math.min(88, (65 * pr.width) / pr.height);
        return { ...x, u8, w, h: (w * pr.height) / pr.width };
      });
      const h = Math.max(...row.map((x) => x.h));
      room(h + 9);
      doc.setFontSize(8); doc.setFont('helvetica', 'normal');
      row.forEach((x, j) => { const left = 14 + j * 94; doc.addImage(x.u8, /png/.test(x.mime) ? 'PNG' : 'JPEG', left, y, x.w, x.h); doc.text(doc.splitTextToSize(clean(x.caption), 88)[0] ?? '', left, y + h + 4); });
      y += h + 9;
    }
  };
  return { text, heading, image, gallery, room, finish };
}
const slug = (s: string) => s.normalize('NFD').replace(/[^\w]+/g, '-').replace(/-+/g, '-').slice(0, 40);

export async function meetingPDF(m: Meeting, s: Snapshot) {
  const w = await writer(`Compte rendu - ${m.title}`, `${s.project?.name ?? ''} - ${fmtLong(m.date)}${m.time ? ` à ${m.time}` : ''}`);
  if (m.participants) { w.heading('Participants'); w.text(m.participants); }
  if (m.report.trim()) { w.heading('Compte rendu'); w.text(m.report); }
  const items = s.meetingActions.filter((a) => a.meetingId === m.id);
  for (const [type, label] of Object.entries(MEETING_ITEM_TYPES)) {
    const list = items.filter((a) => a.type === type); if (!list.length) continue;
    w.heading(label);
    for (const a of list) {
      const t = s.tasks.find((x) => x.id === a.taskId);
      const info = [s.companies.find((c) => c.id === a.companyId)?.name, a.dueDate && `échéance ${fmt(a.dueDate)}`, t && `statut : ${t.status}`].filter(Boolean).join(' - ');
      w.text(`- ${a.text}${info ? ` (${info})` : ''}`, { indent: 2 });
    }
  }
  if (!m.report.trim() && !items.length) { w.heading('Notes'); w.text(m.notes || '(aucune note)'); }
  await w.finish(`CR-${m.date}-${slug(m.title)}.pdf`);
}

export async function observationsPDF(list: Observation[], s: Snapshot, photos: Photo[]) {
  const w = await writer('Observations qualité', `${s.project?.name ?? ''} - ${fmtLong(todayISO())} - ${list.length} élément(s)`);
  for (const o of list) {
    const nc = s.nonConformities.find((n) => n.observationId === o.id);
    w.heading(o.title);
    w.text([`Statut : ${o.status ?? '-'}`, `Priorité : ${o.priority}`, `Date : ${fmt(o.date)}`, o.dueDate && `Échéance : ${fmt(o.dueDate)}`].filter(Boolean).join('   '), { bold: true, size: 9 });
    w.text([s.companies.find((c) => c.id === o.companyId)?.name, o.building && `Bât. ${o.building}`, o.level, o.room, o.location].filter(Boolean).join(' - ') || 'Localisation non renseignée', { size: 9 });
    if (o.description) w.text(o.description);
    if (nc?.measured || nc?.expected) w.text(`Constaté : ${nc.measured ?? '-'}   Attendu : ${nc.expected ?? '-'}`);
    if (o.correctiveAction) w.text(`Action corrective : ${o.correctiveAction}`);
    if (nc?.verifiedAt) w.text(`Conformité vérifiée le ${fmt(nc.verifiedAt)} par ${nc.verifiedBy}`);
    for (const p of photos.filter((x) => x.observationId === o.id)) w.image(p.data, p.mime, `${p.phase === 'apres' ? 'Après' : p.phase === 'avant' ? 'Avant' : 'Photo'} - ${fmt(p.takenAt)} ${p.caption}`);
  }
  await w.finish(`Observations-${todayISO()}.pdf`);
}

/** Une ou plusieurs réserves, classées par entreprise puis par référence : document destiné à être transmis. */
export async function reservationsPDF(list: Reservation[], s: Snapshot, photos: Photo[]) {
  const rows = list.flatMap((r) => {
    const o = s.observations.find((x) => x.id === r.observationId);
    return o ? [{ r, o, company: s.companies.find((c) => c.id === o.companyId)?.name ?? 'Entreprise non renseignée' }] : [];
  }).sort((a, b) => a.company.localeCompare(b.company, 'fr') || a.r.ref.localeCompare(b.r.ref, 'fr', { numeric: true }));
  if (!rows.length) throw new Error('Aucune réserve à exporter.');
  const day = (d: string) => d.slice(0, 10).split('-').reverse().join('/'); // avec l'année : le document est archivé
  const companies = [...new Set(rows.map((x) => x.company))];
  const single = rows.length === 1;
  const w = await writer(single ? `Réserve ${rows[0].r.ref}` : companies.length === 1 && rows[0].o.companyId ? `Réserves - ${companies[0]}` : 'Relevé de réserves',
    `${s.project?.name ?? ''} - ${fmtLong(todayISO())} - ${rows.length} réserve${single ? '' : 's'}`);
  if (!single) {
    w.heading('Récapitulatif');
    for (const x of rows) w.text(`${x.r.ref}  |  ${x.r.status}  |  ${x.company}  |  ${x.o.title}`, { size: 9 });
  }
  for (const { r, o, company } of rows) {
    w.room(55); // évite un titre isolé en bas de page
    w.heading(`${r.ref} - ${o.title}`);
    w.text(`Statut : ${r.status}     Entreprise : ${company}`, { bold: true });
    w.text(`Localisation : ${[o.building && `Bât. ${o.building}`, o.level, o.room, o.location].filter(Boolean).join(' - ') || 'non renseignée'}`);
    const dates = [`Créée le ${day(r.createdAt)}`, r.dueDate && `Échéance : ${day(r.dueDate)}`, r.plannedDate && `Reprise programmée : ${day(r.plannedDate)}`,
      r.fixedDate && `Reprise effectuée : ${day(r.fixedDate)}`, r.liftedDate && `Levée le ${day(r.liftedDate)}`].filter(Boolean).join('     ');
    w.text(dates, { size: 9 });
    w.text(o.description.trim() ? `Description : ${o.description}` : 'Description : non renseignée');
    const own = photos.filter((p) => p.reservationId === r.id || p.observationId === o.id).sort((a, b) => ['avant', 'autre', 'apres'].indexOf(a.phase) - ['avant', 'autre', 'apres'].indexOf(b.phase) || a.takenAt.localeCompare(b.takenAt));
    w.gallery(own.map((p) => ({ data: p.data, mime: p.mime, caption: `${p.phase === 'apres' ? 'Après' : p.phase === 'avant' ? 'Avant' : 'Photo'} - ${day(p.takenAt)} ${p.caption}` })));
  }
  await w.finish(single ? `Reserve-${rows[0].r.ref}.pdf` : `Reserves-${companies.length === 1 ? slug(companies[0]) + '-' : ''}${todayISO()}.pdf`);
}
