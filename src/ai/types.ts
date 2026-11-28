import type { EventType, ObsKind, Priority } from '../data/models';
export interface CompanyRef { id: string; name: string; aliases: string }
export interface AnalysisContext { today: string; companies: CompanyRef[]; buildings: string[] }
export type DraftKind = 'nonconformite' | 'observation' | 'reserve' | 'effectif' | 'tache' | 'evenement';
export interface Draft {
  key: string; kind: DraftKind; source: string; title: string; description: string;
  obsKind: ObsKind; eventType: EventType; date?: string; endDate?: string; time?: string; companyId?: string;
  building?: string; level?: string; room?: string; quantity?: number; unit?: string;
  measured?: string; expected?: string; responsible?: string; priority: Priority; dueDate?: string;
  action?: string; headcount?: number;
  /** clé d'un autre brouillon auquel celui-ci sera relié */
  linkTo?: string;
  /** points incertains à vérifier par l'utilisateur */
  warnings: string[];
}
export interface Analysis { drafts: Draft[]; engine: string }
/** Contrat commun : un futur modèle local (niveau 3) n'a qu'à implémenter cette interface. */
export interface ExtractionEngine {
  id: string; label: string;
  isAvailable(): Promise<boolean>;
  analyze(text: string, ctx: AnalysisContext): Promise<Analysis>;
}
