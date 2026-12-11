export type ScoreMode = 'field' | 'share' | 'points';
export type Verdict = 'good' | 'okay' | 'trash';

export const SCORE_MODES: readonly ScoreMode[] = ['field', 'share', 'points'];

export const GOOD = 5;
export const OKAY = 15;

export type ScoreModeInfo = {
  label: string;
  sheetText: string;
  note: string;
  goodLegend: string;
  okayLegend: string;
};

export const SCORE_MODE_INFO: Record<ScoreMode, ScoreModeInfo> = {
  field: {
    label: 'Field',
    sheetText: 'Scored with field tolerance',
    note: '0.5% is good from 0.3 to 0.7; 3.5% from 2.7 to 4.3; 50% from 45 to 55 (symmetric for host minerals).',
    goodLegend: 'Good, ±0.1–0.2% (trace) to ±5 pts (50%)',
    okayLegend: 'Okay, ±0.2–0.4% (trace) to ±10 pts (50%)',
  },
  share: {
    label: 'Strict (5%/15%)',
    sheetText: 'Scored strictly (5% / 15% of actual)',
    note: 'A 3.5% mineral is good from 3.3 to 3.7 (5% / 15% of actual).',
    goodLegend: `Good, within ${GOOD}%`,
    okayLegend: `Okay, within ${OKAY}%`,
  },
  points: {
    label: 'Points',
    sheetText: 'Scored in points',
    note: 'A 3.5% mineral is good up to 8.5 (±5 / ±15 points).',
    goodLegend: `Good, within ${GOOD} points`,
    okayLegend: `Okay, within ${OKAY} points`,
  },
};

/** One-decimal rounding that is immune to float noise (0.15 → 0.2, not 0.1). */
export const round1 = (x: number) => Math.round(x * 10 + 1e-7 * Math.sign(x)) / 10;

/**
 * [GEOLOGIST-TUNED] Symmetric field-logging tolerance curve on m = min(actual, 100 - actual).
 *
 * Provenance & rationale:
 * - Dennison & Shea (1966), J. Sed. Petrol. 36(1):81–96, Table 6: visual-estimate spread peaks
 *   near 50% and drops symmetrically toward 0% and 100% (~16-point binomial count overall).
 *   Under strict 5%/15% relative bands, study-precision geologists score ~71% trash
 *   (see docs/minerals-generator/02-scoring-tolerance.md §2).
 * - Terry & Chilingar (1955), J. Sed. Petrol. 25(3):229–234: standard visual percentage chart
 *   increments (1, 2, 3, 5, 7, 10, 15, 20, 25, 30, 40, 50%) plus sub-1% trace resolution.
 * - Geologist feedback (2026-11): "you should be able to tell between .1, .5, .9, but 15% is
 *   too strict."
 *
 * Evaluated with Fritsch–Carlson (1980) monotone piecewise cubic Hermite interpolation (PCHIP)
 * with zero end-slope at m = 50% so reflection across 50% is C1-smooth and strictly
 * non-decreasing on [0, 50], then rounded to one decimal via round1().
 *
 * Verified benchmarks (good / okay in percentage points):
 *   0.1% → ±0.1 / ±0.2    (0.5% is trash)
 *   0.5% → ±0.2 / ±0.3    (0.1% and 0.9% are both trash)
 *   0.9% → ±0.2 / ±0.4    (0.5% is borderline okay; 0.1% is trash)
 *   1.0% → ±0.3 / ±0.5
 *   3.5% → ±0.8 / ±1.7
 *   10%  → ±2.0 / ±4.0    (mirrors 90%)
 *   25%  → ±4.5 / ±8.5    (mirrors 75%)
 *   50%  → ±5.0 / ±10.0
 */
const FIELD_X = [0, 0.1, 0.5, 1.0, 3.5, 10, 25, 50] as const;
const FIELD_GOOD_Y = [0, 0.08, 0.17, 0.26, 0.8, 2.0, 4.5, 5.0] as const;
const FIELD_OKAY_Y = [0, 0.17, 0.3, 0.48, 1.7, 4.0, 8.5, 10.0] as const;

/** Build a Fritsch–Carlson monotone cubic interpolator with zero slope at the right endpoint (m = 50%). */
function buildMonotoneSpline(xs: readonly number[], ys: readonly number[]): (x: number) => number {
  const n = xs.length;
  const h: number[] = [];
  const d: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    h.push(xs[i + 1] - xs[i]);
    d.push((ys[i + 1] - ys[i]) / h[i]);
  }
  const slope = new Array<number>(n).fill(0);
  slope[0] = d[0];
  slope[n - 1] = 0;
  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] * d[i] > 0) {
      const w1 = 2 * h[i] + h[i - 1];
      const w2 = h[i] + 2 * h[i - 1];
      slope[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]);
    }
  }
  return (x: number) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0;
    while (i < n - 2 && x > xs[i + 1]) i++;
    const t = (x - xs[i]) / h[i];
    const t2 = t * t;
    const t3 = t2 * t;
    return (
      (2 * t3 - 3 * t2 + 1) * ys[i] +
      (t3 - 2 * t2 + t) * h[i] * slope[i] +
      (-2 * t3 + 3 * t2) * ys[i + 1] +
      (t3 - t2) * h[i] * slope[i + 1]
    );
  };
}

const fieldGoodCurve = buildMonotoneSpline(FIELD_X, FIELD_GOOD_Y);
const fieldOkayCurve = buildMonotoneSpline(FIELD_X, FIELD_OKAY_Y);

/**
 * Parse a typed estimate: 0–100, at most one decimal, "." or "," as separator.
 * Empty → null (counts as 0). Returns NaN for anything invalid.
 */
export function parseEstimate(raw: string): number | null {
  const s = raw.trim().replace(',', '.');
  if (s === '') return null;
  if (!/^\d{0,3}(\.\d?)?$/.test(s) || s === '.') return NaN;
  const v = Number(s);
  return v >= 0 && v <= 100 ? round1(v) : NaN;
}

/**
 * Tolerance band in percentage points.
 * - `field` (default): smooth symmetric curve on m = min(actual, 100 - actual) that keeps
 *   0.1 / 0.5 / 0.9% traces distinct while giving realistic ±2–5 pt bands at 10–50%.
 * - `share` (Strict): GOOD/OKAY percent (5%/15%) of actual, rounded to one decimal.
 * - `points`: flat GOOD/OKAY (5/15) percentage points.
 */
export function tolerance(actual: number, mode: ScoreMode): { good: number; okay: number } {
  if (mode === 'points') return { good: GOOD, okay: OKAY };
  if (mode === 'share') return { good: round1((actual * GOOD) / 100), okay: round1((actual * OKAY) / 100) };
  const m = Math.max(0, Math.min(actual, 100 - actual));
  return { good: round1(fieldGoodCurve(m)), okay: round1(fieldOkayCurve(m)) };
}

export type RowResult = {
  guess: number;
  actual: number;
  /** |guess − actual| in percentage points. */
  errorPts: number;
  /** |guess − actual| ÷ actual × 100. */
  errorShare: number;
  /** Signed: positive means overestimate. */
  signed: number;
  verdict: Verdict;
};

export function scoreRow(guess: number, actualRaw: number, mode: ScoreMode): RowResult {
  const actual = round1(actualRaw);
  const signed = round1(guess - actual);
  const errorPts = Math.abs(signed);
  const errorShare = actual > 0 ? (errorPts / actual) * 100 : errorPts > 0 ? Infinity : 0;
  const tol = tolerance(actual, mode);
  const eps = 1e-9;
  let verdict: Verdict = errorPts <= tol.good + eps ? 'good' : errorPts <= tol.okay + eps ? 'okay' : 'trash';
  // Every listed mineral is present in the sample: in field mode, guessing 0 when actual > 0
  // is never 'good', and omitting any mineral >= 0.3% is always 'trash'
  // (see docs/minerals-generator/02-scoring-tolerance.md §3.1).
  if (mode === 'field' && guess <= eps && actual > eps) {
    verdict = actual >= 0.3 - eps ? 'trash' : 'okay';
  }
  return { guess, actual, errorPts, errorShare, signed, verdict };
}

/** Goods needed to level up: 75% of the minerals, rounded up. */
export const goodsNeeded = (n: number) => Math.ceil(n * 0.75 - 1e-9);

export type RoundOutcome = {
  good: number;
  okay: number;
  trash: number;
  /** Goods needed to level up (75% of minerals, rounded up). */
  needed: number;
  /** Rule result before clamping to the level range. */
  delta: -1 | 0 | 1;
  level: number;
  newLevel: number;
};

export function roundOutcome(verdicts: Verdict[], level: number, minLevel = 1, maxLevel = 12): RoundOutcome {
  const n = verdicts.length;
  const good = verdicts.filter((v) => v === 'good').length;
  const okay = verdicts.filter((v) => v === 'okay').length;
  const trash = n - good - okay;
  const needed = goodsNeeded(n);
  let delta: -1 | 0 | 1 = 0;
  if (good >= needed) delta = 1;
  else if (trash >= Math.ceil(n * 0.5 - 1e-9)) delta = -1;
  const newLevel = Math.min(maxLevel, Math.max(minLevel, level + delta));
  return { good, okay, trash, needed, delta, level, newLevel };
}
