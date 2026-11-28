import { StrictMode, Component, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';

class Guard extends Component<{ children: ReactNode }, { error?: Error }> {
  state: { error?: Error } = {};
  static getDerivedStateFromError(error: Error) { return { error }; }
  render() {
    return this.state.error ? (<div style={{ padding: 24 }}><h1 style={{ fontWeight: 700 }}>Un problème est survenu</h1><p>{this.state.error.message}</p>
      <p>Vos données ne sont pas effacées.</p><button style={{ padding: 12, border: '1px solid #999', borderRadius: 8 }} onClick={() => { location.hash = '#/'; location.reload(); }}>Recharger</button></div>) : this.props.children;
  }
}
createRoot(document.getElementById('root')!).render(<StrictMode><Guard><App /></Guard></StrictMode>);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  addEventListener('load', async () => {
    const reg = await navigator.serviceWorker.register('./sw.js').catch(() => undefined);
    if (!reg) return;
    const announce = (w: ServiceWorker | null) => { if (w && navigator.serviceWorker.controller) dispatchEvent(new CustomEvent('sw-update', { detail: w })); };
    setTimeout(() => announce(reg.waiting), 500);
    reg.addEventListener('updatefound', () => { const w = reg.installing; w?.addEventListener('statechange', () => { if (w.state === 'installed') announce(w); }); });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  });
}
