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

// ── Fees by DISTANCE ───────────────────────────────────────────
// For pairs NOT listed above, the fee is worked out from how far apart
// the two areas are, using one known price as the yardstick:
//
//     Shangani ↔ Mjini  =  3,000 TSh      (you vouch for this one)
//
// Twice that distance ≈ 6,000, half of it ≈ 1,500, and so on.
// Rounded to the nearest 500 and never below MIN_FEE.
//
// ✏️ HOW TO FILL IN: for each area, add its position below.
// Copy it straight from Google Maps, in either style, between backticks:
//     `10°15'50.2"S 40°10'29.1"E`     (degrees, minutes, seconds)
//     `-10.2639, 40.1748`             (plain decimal numbers)
// Names must match src/lib/areas.ts exactly. Areas with no position
// here simply don't get a distance-based fee.
const AREA_POSITIONS: Record<string, string> = {
  'Shangani':            `10°15'50.2"S 40°10'29.1"E`,
  'Mjini (town centre)': `10°16'24.3"S 40°11'11.9"E`,
  // 'Kianga':              ``,
  // 'Kambarage':           ``,
  // 'Magomeni':            ``,
  // 'Naliendele':          ``,
  // 'Chuno':               ``,
  // 'Likombe':             ``,
  // 'Majengo':             ``,
  // 'Mikindani':           ``,
  // 'Rahaleo':             ``,
  // 'Ufukoni':             ``,
  // 'Vigaeni':             ``,
  // 'Chikongola',           ``,
  // 'Bima',                 ``,
  // 'Madukani',             ``,
};

// Turns either style into [latitude, longitude], or null if it can't be read.
export function parsePosition(text: string): [number, number] | null {
  const t = text.trim();

  // Style 1: degrees ° minutes ' seconds " plus N/S/E/W
  const dms = [...t.matchAll(/(\d+(?:\.\d+)?)\s*°\s*(?:(\d+(?:\.\d+)?)\s*['′]\s*)?(?:(\d+(?:\.\d+)?)\s*["″]\s*)?([NSEW])/gi)];
  if (dms.length === 2) {
    let lat: number | null = null, lng: number | null = null;
    for (const m of dms) {
      const value = Number(m[1]) + Number(m[2] ?? 0) / 60 + Number(m[3] ?? 0) / 3600;
      const hemi = m[4].toUpperCase();
      if (hemi === 'N') lat = value;
      else if (hemi === 'S') lat = -value;
      else if (hemi === 'E') lng = value;
      else lng = -value;
    }
    return lat !== null && lng !== null ? [lat, lng] : null;
  }

  // Style 2: two plain numbers, latitude first
  const dec = t.match(/^(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)$/);
  return dec ? [Number(dec[1]), Number(dec[2])] : null;
}

export const AREA_POINTS: Record<string, [number, number]> = Object.fromEntries(
  Object.entries(AREA_POSITIONS).flatMap(([area, text]) => {
    const p = parsePosition(text);
    if (!p) console.warn(`fees.ts: could not read the position for "${area}": ${text}`);
    return p ? [[area, p]] : [];
  })
);

const YARDSTICK = { a: 'Shangani', b: 'Mjini (town centre)', fee: 3000 };
const MIN_FEE   = 1000;
const ROUND_TO  = 500;

// Straight-line distance in km between two [lat, lng] points.
function km(p: [number, number], q: [number, number]): number {
  const R = 6371, rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(q[0] - p[0]), dLng = rad(q[1] - p[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(p[0])) * Math.cos(rad(q[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// Returns the usual fee range between two areas, or null if we don't know yet.
export function feeGuide(areaA?: string | null, areaB?: string | null): FeeGuide | null {
  if (!areaA || !areaB) return null;

  // 1. A fee you set for this exact pair always wins.
  const f = FEES[[areaA, areaB].sort().join('|')];
  if (f) return { min: f[0], max: f[1] };

  // 2. Otherwise work it out from the distance, if all three positions are known.
  const pA = AREA_POINTS[areaA], pB = AREA_POINTS[areaB];
  const y1 = AREA_POINTS[YARDSTICK.a], y2 = AREA_POINTS[YARDSTICK.b];
  if (!pA || !pB || !y1 || !y2) return null;

  const yardstickKm = km(y1, y2);
  if (yardstickKm <= 0) return null;

  const raw = YARDSTICK.fee * (km(pA, pB) / yardstickKm);
  const fee = Math.max(MIN_FEE, Math.round(raw / ROUND_TO) * ROUND_TO);
  return { min: fee, max: fee };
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
