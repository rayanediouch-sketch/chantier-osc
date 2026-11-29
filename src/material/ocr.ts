/** Lecture d'une photo ou d'un PDF, entièrement sur l'appareil (moteur Tesseract servi par l'application). */
import { cleanPixels } from './clean';

export interface Reading { text: string; confidence?: number }
type Progress = (label: string, ratio?: number) => void;

/** Image nettoyée, à une taille adaptée à la reconnaissance. */
function prepare(source: CanvasImageSource, w: number, h: number): HTMLCanvasElement {
  const long = Math.max(w, h); const k = long > 2400 ? 2400 / long : long < 1600 ? Math.min(2, 1600 / long) : 1;
  const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
  const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(source, 0, 0, c.width, c.height);
  const pixels = g.getImageData(0, 0, c.width, c.height); cleanPixels(pixels.data, c.width, c.height); g.putImageData(pixels, 0, 0);
  return c;
}
async function imageCanvas(file: Blob) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = url;
    await img.decode().catch(() => { throw new Error('Image illisible par ce navigateur (essayez un JPEG ou un PNG).'); });
    return prepare(img, img.naturalWidth, img.naturalHeight);
  } finally { URL.revokeObjectURL(url); }
}

async function recognize(pages: HTMLCanvasElement[], progress: Progress): Promise<Reading> {
  const { createWorker } = await import('tesseract.js');
  const base = new URL('ocr', document.baseURI).href;
  let page = 0; let fail: (e: Error) => void = () => {};
  const failed = new Promise<never>((_, ko) => { fail = ko; setTimeout(() => ko(new Error('La lecture prend trop de temps. Réessayez avec une photo plus nette, ou saisissez le bon.')), 120_000); });
  const starting = createWorker('fra', 1, {
    workerPath: `${base}/worker.min.js`, corePath: `${base}/tesseract-core-simd-lstm.wasm.js`, langPath: base, workerBlobURL: false, cacheMethod: 'none',
    logger: (m) => { if (m.status === 'recognizing text') progress(`Lecture de la page ${page + 1}/${pages.length}`, m.progress); },
    errorHandler: () => fail(new Error("La lecture automatique n'a pas pu démarrer sur cet appareil. La saisie manuelle et le texte collé restent possibles.")),
  });
  try {
    progress('Préparation du moteur de lecture');
    const worker = await Promise.race([starting, failed]);
    // Mode « bloc de texte » : les colonnes d'un tableau restent sur la même ligne.
    await worker.setParameters({ tessedit_pageseg_mode: '6' as never, preserve_interword_spaces: '1' });
    const texts: string[] = []; let confidence = 0;
    for (; page < pages.length; page++) {
      const { data } = await Promise.race([worker.recognize(pages[page]), failed]);
      texts.push(data.text); confidence += data.confidence;
    }
    return { text: texts.join('\n'), confidence: Math.round(confidence / pages.length) };
  } finally { starting.then((w) => w.terminate()).catch(() => {}); }
}

const MAX_PAGES = 4;
async function readPdf(data: ArrayBuffer, progress: Progress): Promise<Reading> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')).default;
  const task = pdfjs.getDocument({ data: new Uint8Array(data.slice(0)) });
  try {
    const doc = await task.promise;
    if (doc.numPages > MAX_PAGES) throw new Error(`Ce PDF a ${doc.numPages} pages : importez un seul bon (${MAX_PAGES} pages au maximum).`);
    const texts: string[] = []; const scanned: HTMLCanvasElement[] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const pg = await doc.getPage(i);
      // Texte réel du PDF : on regroupe les morceaux situés à la même hauteur.
      const rows: { y: number; parts: { x: number; s: string }[] }[] = [];
      for (const it of (await pg.getTextContent()).items as any[]) {
        if (!it.str?.trim()) continue;
        const y = it.transform[5]; let row = rows.find((r) => Math.abs(r.y - y) < 3);
        if (!row) rows.push((row = { y, parts: [] }));
        row.parts.push({ x: it.transform[4], s: it.str });
      }
      const text = rows.sort((a, b) => b.y - a.y).map((r) => r.parts.sort((a, b) => a.x - b.x).map((p) => p.s).join(' ')).join('\n');
      if (text.replace(/\s/g, '').length > 40) { texts.push(text); continue; }
      const view = pg.getViewport({ scale: 1 }); const vp = pg.getViewport({ scale: 2200 / Math.max(view.width, view.height) });
      const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
      await pg.render({ canvas: c, viewport: vp }).promise;
      scanned.push(prepare(c, c.width, c.height));
    }
    if (!scanned.length) return { text: texts.join('\n') };
    const read = await recognize(scanned, progress);
    return { text: [...texts, read.text].join('\n'), confidence: read.confidence };
  } finally { await task.destroy(); }
}

export async function readSlipFile(file: File, progress: Progress): Promise<Reading> {
  progress('Ouverture du fichier');
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) return readPdf(await file.arrayBuffer(), progress);
  return recognize([await imageCanvas(file)], progress);
}
