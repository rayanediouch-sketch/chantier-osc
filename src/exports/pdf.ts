/** PDF générés localement (jsPDF, chargé à la demande). */
import type { Snapshot } from '../data/snapshot';
import { MEETING_ITEM_TYPES, type Meeting, type Observation, type Photo } from '../data/models';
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
  return { text, heading, image, finish };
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
