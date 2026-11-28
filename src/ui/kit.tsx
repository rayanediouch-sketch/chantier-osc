import { useEffect, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { ChevronRight, X, ArrowLeft } from 'lucide-react';

type Variant = 'primary' | 'accent' | 'ok' | 'ghost' | 'danger';
const V: Record<Variant, string> = {
  primary: 'bg-bleu text-white', accent: 'bg-alerte text-white', ok: 'bg-ok text-white',
  ghost: 'bg-white border border-trait text-nuit', danger: 'bg-white border border-red-300 text-red-700',
};
export function Btn({ variant = 'ghost', className = '', type = 'button', ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return <button type={type} className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 py-2 text-[15px] font-semibold disabled:opacity-45 ${V[variant]} ${className}`} {...p} />;
}
export const Card = ({ children, className = '' }: { children: ReactNode; className?: string }) =>
  <div className={`rounded-2xl border border-trait bg-white p-4 ${className}`}>{children}</div>;

export function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (<section className="mt-5">
    <div className="mb-2 flex items-center justify-between gap-2"><h2 className="text-[13px] font-bold uppercase tracking-wide text-slate-500">{title}</h2>{action}</div>
    {children}
  </section>);
}
export function Header({ title, back, actions }: { title: string; back?: string; actions?: ReactNode }) {
  return (<div className="mb-4 flex flex-wrap items-center gap-2">
    {back !== undefined && <a href={`#/${back}`} className="grid size-11 place-items-center rounded-xl border border-trait bg-white" aria-label="Retour"><ArrowLeft size={20} /></a>}
    <h1 className="min-w-0 flex-1 text-xl font-bold text-nuit">{title}</h1>{actions}
  </div>);
}
export const Empty = ({ children }: { children: ReactNode }) => <div className="rounded-2xl border border-dashed border-slate-300 p-5 text-center text-sm text-slate-500">{children}</div>;

const TONES = { gris: 'bg-slate-100 text-slate-700', bleu: 'bg-blue-100 text-blue-800', orange: 'bg-orange-100 text-orange-800', vert: 'bg-green-100 text-green-800', rouge: 'bg-red-100 text-red-800', violet: 'bg-violet-100 text-violet-800' };
export type Tone = keyof typeof TONES;
export const Badge = ({ children, tone = 'gris' }: { children: ReactNode; tone?: Tone }) =>
  <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONES[tone]}`}>{children}</span>;
const STATUS_TONE: Record<string, Tone> = {
  'Non conforme': 'rouge', 'À traiter': 'orange', 'En cours': 'bleu', 'Reprise effectuée': 'violet', 'À vérifier': 'orange', 'Clôturée': 'vert',
  Ouverte: 'rouge', Transmise: 'bleu', 'Programmée': 'bleu', 'Levée': 'vert', 'À faire': 'orange', 'Terminé': 'vert', 'Annulé': 'gris',
  'Prévu': 'bleu', 'Réalisé': 'vert', 'Bloqué': 'rouge',
};
export const Status = ({ value }: { value?: string }) => (value ? <Badge tone={STATUS_TONE[value] ?? 'gris'}>{value}</Badge> : null);
export const PrioBadge = ({ value }: { value: string }) => value === 'urgente' ? <Badge tone="rouge">Urgent</Badge> : value === 'haute' ? <Badge tone="orange">Priorité haute</Badge> : null;

export function Row({ href, onClick, title, meta, badges, left }: { href?: string; onClick?: () => void; title: ReactNode; meta?: ReactNode; badges?: ReactNode; left?: ReactNode }) {
  const inner = (<>
    {left}
    <span className="min-w-0 flex-1"><span className="block font-semibold leading-snug break-words">{title}</span>
      {meta && <span className="mt-0.5 block text-[13px] text-slate-500 break-words">{meta}</span>}
      {badges && <span className="mt-1.5 flex flex-wrap gap-1.5">{badges}</span>}</span>
    {(href || onClick) && <ChevronRight size={18} className="shrink-0 text-slate-400" />}
  </>);
  const cls = 'flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left';
  return href ? <a href={href} className={cls}>{inner}</a> : onClick ? <button type="button" onClick={onClick} className={cls}>{inner}</button> : <div className={cls}>{inner}</div>;
}
export const List = ({ children }: { children: ReactNode }) => <div className="divide-y divide-trait overflow-hidden rounded-2xl border border-trait bg-white">{children}</div>;

export function Chips<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: readonly (readonly [T, string])[] }) {
  return (<div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
    {options.map(([v, label]) => <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}
      className={`min-h-10 shrink-0 rounded-full border px-4 text-sm font-semibold ${v === value ? 'border-nuit bg-nuit text-white' : 'border-trait bg-white text-slate-700'}`}>{label}</button>)}
  </div>);
}

let openModals = 0;
export function Modal({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  useEffect(() => {
    openModals++; document.body.style.overflow = 'hidden';
    return () => { if (--openModals === 0) document.body.style.overflow = ''; };
  }, []);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 md:items-center md:p-6">
      <div className="flex max-h-[94dvh] w-full max-w-xl flex-col rounded-t-3xl bg-fond md:rounded-3xl" role="dialog" aria-label={title}>
        <div className="flex items-center gap-3 border-b border-trait px-4 py-3">
          <h2 className="flex-1 text-lg font-bold text-nuit">{title}</h2>
          <button type="button" className="grid size-11 place-items-center rounded-full bg-white" onClick={onClose} aria-label="Fermer"><X size={20} /></button>
        </div>
        <div className="flex-1 overflow-y-auto overscroll-contain p-4">{children}</div>
        {footer && <div className="border-t border-trait bg-white px-4 pt-3 md:rounded-b-3xl" style={{ paddingBottom: 'calc(env(safe-area-inset-bottom) + 12px)' }}>{footer}</div>}
      </div>
    </div>
  );
}
export const Label = ({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) =>
  <label className={`block min-w-0 ${wide ? 'col-span-2' : 'col-span-2 sm:col-span-1'}`}><span className="mb-1 block text-[13px] font-semibold text-slate-600">{label}</span>{children}</label>;
