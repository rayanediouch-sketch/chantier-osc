/** Extraction du texte d'un PDF, en local. Les PDF scannés (images) ne donnent aucun texte : pas d'OCR. */
export async function pdfText(data: ArrayBuffer): Promise<string> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const worker = (await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const task = pdfjs.getDocument({ data: new Uint8Array(data.slice(0)) });
  const doc = await task.promise; const pages: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const c = await (await doc.getPage(i)).getTextContent();
    pages.push(c.items.map((it: any) => it.str + (it.hasEOL ? '\n' : ' ')).join(''));
  }
  await task.destroy();
  return pages.join('\n').replace(/[ \t]+/g, ' ').trim();
}
