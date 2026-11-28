/** Compression : côté long ≤ 1600 px, JPEG 0,75 (≈ 200 à 500 Ko). */
export async function compressImage(file: Blob, max = 1600, quality = 0.75): Promise<{ data: ArrayBuffer; mime: string }> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = url;
    await img.decode().catch(() => { throw new Error("Image illisible par ce navigateur (essayez un JPEG ou un PNG)."); });
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob>((ok, ko) => c.toBlob((b) => (b ? ok(b) : ko(new Error('Compression impossible.'))), 'image/jpeg', quality));
    return { data: await blob.arrayBuffer(), mime: 'image/jpeg' };
  } finally { URL.revokeObjectURL(url); }
}
