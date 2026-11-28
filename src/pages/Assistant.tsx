import { useState } from 'react';
import { Send, Copy } from 'lucide-react';
import { ask, examples, type Answer } from '../ai/assistant';
import type { Snapshot } from '../data/snapshot';
import { todayISO } from '../logic/dates';
import { Btn, Card, Header, Section } from '../ui/kit';
import { act } from '../ui/feedback';

let memory: string | undefined; // la question est rejouée au retour d'une fiche
export function Assistant({ s }: { s: Snapshot }) {
  const [q, setQ] = useState(memory ?? ''); const [asked, setAsked] = useState(memory);
  const a: Answer | undefined = asked ? ask(asked, s, todayISO()) : undefined; // toujours recalculé sur les données actuelles
  const run = (x: string) => { if (!x.trim()) return; memory = x; setQ(x); setAsked(x); };
  const copy = () => act(() => navigator.clipboard.writeText([a!.understood, ...a!.sections.flatMap((sec) => ['', `${sec.title} :`, ...(sec.lines.length ? sec.lines.map((l) => `- ${l.text}`) : ['- rien d\'enregistré'])])].join('\n')), 'Réponse copiée');
  return (<>
    <Header title="Assistant" />
    <p className="text-sm text-slate-600">Interroge uniquement vos données enregistrées, hors connexion. Ce n'est pas une IA conversationnelle : il reconnaît des familles de questions et le dit quand il ne comprend pas.</p>
    <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); run(q); }}>
      <input className="champ" aria-label="Votre question" placeholder="Votre question…" value={q} onChange={(e) => setQ(e.target.value)} enterKeyHint="send" />
      <Btn variant="primary" type="submit" aria-label="Interroger"><Send size={19} /></Btn></form>
    {a && <div className="mt-4" data-testid="reponse">
      {a.refused ? <Card className="!border-orange-300 !bg-orange-50"><p className="font-semibold text-orange-950">{a.understood}</p></Card> : <>
        <div className="flex items-start gap-2"><p className="flex-1 font-bold text-nuit">{a.understood}</p><Btn onClick={copy}><Copy size={17} />Copier</Btn></div>
        {!a.sections.length && <Card className="mt-2">Aucune donnée enregistrée pour cette demande.</Card>}
        {a.sections.map((sec) => <Section key={sec.title} title={`${sec.title}`}><Card className="!p-0">{sec.lines.length ? <ul className="divide-y divide-trait">{sec.lines.map((l, i) => <li key={i}><a href={l.href} className="block min-h-12 px-4 py-3">{l.text}</a></li>)}</ul> : <p className="px-4 py-3 text-sm text-slate-500">Rien d'enregistré.</p>}</Card></Section>)}
      </>}
    </div>}
    <Section title="Exemples"><div className="flex flex-col gap-2">{examples(s.companies[0]?.name).map((x) => <Btn key={x} className="!justify-start text-left !font-medium" onClick={() => run(x)}>{x}</Btn>)}</div></Section>
  </>);
}
