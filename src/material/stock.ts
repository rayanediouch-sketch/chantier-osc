import type { Material, Slip } from '../data/models';

export interface Stock { entries: number; exits: number; current?: number; ignored: number }
/** La quantité de départ vaut à la fin de sa date : seuls les bons postérieurs sont comptés. */
export function stockOf(m: Material, slips: Slip[]): Stock {
  let entries = 0, exits = 0, ignored = 0;
  for (const s of slips) for (const l of s.lines) {
    if (l.materialId !== m.id) continue;
    if (m.initialQty !== undefined && m.initialDate && s.date <= m.initialDate) { ignored++; continue; }
    if (s.kind === 'entree') entries += l.qty; else exits += l.qty;
  }
  return { entries, exits, ignored, current: m.initialQty === undefined ? undefined : m.initialQty + entries - exits };
}
