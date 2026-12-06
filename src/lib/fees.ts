// ── Guide delivery fees ────────────────────────────────────────
// A GUIDE, not a rule: it shows customers and riders what is usual
// between two areas so nobody is surprised. The final fee is still
// settled in person at delivery, and the rider records what was paid.
//
// Fee = how far the SHOP is from where the customer is (delivery area).
//
// ✏️ HOW TO EDIT: add a line for each pair of areas.
//   '<area A>|<area B>': [lowest usual fee, highest usual fee],
// Write the two area names in ALPHABETICAL order (so 'Kianga|Shangani',
// not 'Shangani|Kianga'). Names must match src/lib/areas.ts exactly.
// A pair that isn't listed just shows "agree the fee with the rider".
const FEES: Record<string, [number, number]> = {
  'Kianga|Shangani':    [2000, 2000],   // from you: usually 2k
  'Kambarage|Shangani': [1000, 1500],   // from you: 1k–1.5k

  // 📝 To research with boda riders — same area, and the other pairs, e.g.:
  // 'Shangani|Shangani':  [1000, 1000],
  // 'Chuno|Shangani':     [ , ],
};

export interface FeeGuide { min: number; max: number }

// Returns the usual fee range between two areas, or null if we don't know yet.
export function feeGuide(areaA?: string | null, areaB?: string | null): FeeGuide | null {
  if (!areaA || !areaB) return null;
  const key = [areaA, areaB].sort().join('|');
  const f = FEES[key];
  return f ? { min: f[0], max: f[1] } : null;
}

const fmt = (n: number) => n.toLocaleString('en-US');

// "2,000 TSh" or "1,000–1,500 TSh"
export function feeText(min: number | null | undefined, max: number | null | undefined): string | null {
  if (min == null || max == null) return null;
  return min === max ? `${fmt(min)} TSh` : `${fmt(min)}–${fmt(max)} TSh`;
}

// "9,000–9,500 TSh" for items + fee range
export function totalText(items: number, min: number | null | undefined, max: number | null | undefined): string | null {
  if (min == null || max == null) return null;
  return min === max ? `${fmt(items + min)} TSh` : `${fmt(items + min)}–${fmt(items + max)} TSh`;
}
