export const canRecord = () => typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
export async function startRecorder() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const type = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find((t) => MediaRecorder.isTypeSupported(t));
  const rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
  const chunks: Blob[] = []; rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  rec.start(1000);
  const release = () => stream.getTracks().forEach((t) => t.stop());
  return {
    pause: () => rec.pause(), resume: () => rec.resume(), canPause: typeof rec.pause === 'function',
    cancel: () => { if (rec.state !== 'inactive') rec.stop(); release(); },
    stop: () => new Promise<{ data: Promise<ArrayBuffer>; mime: string; blob: Blob }>((ok) => {
      rec.onstop = () => { release(); const blob = new Blob(chunks, { type: rec.mimeType || type || 'audio/mp4' }); ok({ blob, mime: blob.type, data: blob.arrayBuffer() }); };
      rec.stop();
    }),
  };
}
const SR = () => (globalThis as any).SpeechRecognition || (globalThis as any).webkitSpeechRecognition;
export const canTranscribe = () => !!SR();
/** Dictée en direct (Web Speech API). Selon le navigateur, l'audio est traité par un serveur d'Apple ou de Google. */
export function startDictation(onText: (finalChunk: string, interim: string) => void, onEnd: (error?: string) => void) {
  const r = new (SR())(); r.lang = 'fr-FR'; r.continuous = true; r.interimResults = true;
  let error: string | undefined;
  r.onresult = (e: any) => { let f = '', i = ''; for (let k = e.resultIndex; k < e.results.length; k++) (e.results[k].isFinal ? (f += e.results[k][0].transcript) : (i += e.results[k][0].transcript)); onText(f, i); };
  r.onerror = (e: any) => { error = ({ network: 'Dictée indisponible sans connexion.', 'not-allowed': 'Micro ou dictée non autorisé.', 'service-not-allowed': 'Service de dictée non autorisé sur cet appareil.' } as Record<string, string>)[e.error] ?? `Dictée interrompue (${e.error}).`; };
  r.onend = () => onEnd(error);
  r.start();
  return () => r.stop();
}
