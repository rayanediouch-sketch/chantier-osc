/**
 * Nettoyage d'une image avant lecture : noir et blanc tenant compte des ombres, puis effacement
 * des traits de tableau, qui empêchent le moteur de lire le contenu des cases.
 */
export function cleanPixels(rgba: Uint8ClampedArray, w: number, h: number): void {
  const n = w * h; const gray = new Uint8Array(n);
  for (let i = 0; i < n; i++) gray[i] = (rgba[4 * i] * 299 + rgba[4 * i + 1] * 587 + rgba[4 * i + 2] * 114) / 1000;
  // Seuil local : un pixel est de l'encre s'il est nettement plus sombre que son voisinage.
  const W = w + 1; const sum = new Float64Array(W * (h + 1));
  for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += gray[y * w + x]; sum[(y + 1) * W + x + 1] = sum[y * W + x + 1] + row; } }
  const r = Math.max(12, Math.round(w / 80)); const ink = new Uint8Array(n);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1), y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    const mean = (sum[y1 * W + x1] - sum[y0 * W + x1] - sum[y1 * W + x0] + sum[y0 * W + x0]) / ((x1 - x0) * (y1 - y0));
    if (gray[y * w + x] < mean * 0.85) ink[y * w + x] = 1;
  }
  // Un trait est une suite droite d'encre beaucoup plus longue qu'une barre de lettre (même un peu penchée).
  const min = Math.max(40, Math.round(w / 28)); const line = new Uint8Array(n);
  const scan = (outer: number, inner: number, at: (o: number, i: number) => number) => {
    for (let o = 0; o < outer; o++) {
      let start = 0, gap = 0, last = -1;
      for (let i = 0; i <= inner; i++) {
        if (i < inner && ink[at(o, i)]) { if (last < 0) start = i; last = i; gap = 0; }
        else if (last >= 0 && (++gap > 1 || i === inner)) { if (last - start + 1 >= min) for (let k = start; k <= last; k++) line[at(o, k)] = 1; last = -1; gap = 0; }
      }
    }
  };
  scan(h, w, (y, x) => y * w + x);
  scan(w, h, (x, y) => y * w + x);
  // Efface aussi le bord flou des traits (un pixel autour).
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    const near = line[i] || (x > 0 && line[i - 1]) || (x < w - 1 && line[i + 1]) || (y > 0 && line[i - w]) || (y < h - 1 && line[i + w]);
    const v = ink[i] && !near ? 0 : 255;
    rgba[4 * i] = rgba[4 * i + 1] = rgba[4 * i + 2] = v; rgba[4 * i + 3] = 255;
  }
}
