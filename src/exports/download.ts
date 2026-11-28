/** Sur iPhone : feuille de partage (Fichiers, Mail…). Ailleurs : téléchargement. Renvoie false si l'utilisateur annule. */
export async function saveFile(name: string, data: BlobPart, mime: string): Promise<boolean> {
  const file = new File([data], name, { type: mime });
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (ios && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true; }
    catch (e) { if ((e as Error).name === 'AbortError') return false; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
  return true;
}
