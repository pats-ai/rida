// ── Mtwara areas ───────────────────────────────────────────────
// One fixed list used everywhere (signup, shops, errands) so that
// "Chuno" and "chuno " are always the same place. This is what lets
// us match a rider to a shop by area, with no GPS needed.
//
// ✏️ This list is a first guess — edit it to match how people in
// Mtwara actually name their areas. Add or remove freely.
export const AREAS = [
  'Chikongola',
  'Bima',
  'Madukani',
  'Chuno',
  'Likombe',
  'Majengo',
  'Kambarage',
  'Kianga',
  'Mikindani',
  'Magomeni',
  'Naliendele',
  'Rahaleo',
  'Shangani',
  'Ufukoni',
  'Vigaeni',
  'Mjini (town centre)',
  'Mkanaledi Bus Stand',
  'Other',
] as const;

export type Area = typeof AREAS[number];
