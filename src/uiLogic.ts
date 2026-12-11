import { parseEstimate, round1 } from './scoring';
import type { BiasSummary, Progress, SizeClass } from './stats';
import { biasSummary, SIZE_CLASSES } from './stats';

/** One line for a sample opened from an ID of another generator version: same seed, a different rock. */
export function staleNotice(stale: { made: number } | null, version: number): string | null {
  if (!stale) return null;
  if (stale.made > version) return 'This ID was made with a newer version. Reload to update.';
  return `This ID was made with generator v${stale.made}. You are seeing the same seed in v${version}, which is a different rock.`;
}

/** Position on an error track, 0..100. 50 is exact, 0 is half or less, 100 is double or more. */
export function trackPos(guess: number, actual: number): number {
  if (!(actual > 0) || !(guess > 0)) return 0;
  return 50 + 50 * Math.min(1, Math.max(-1, Math.log2(guess / actual)));
}

/** Left and right edge (0..100) of a tolerance band of ±tol points around actual. */
export function trackBand(actual: number, tol: number): [number, number] {
  return [trackPos(actual - tol, actual), trackPos(actual + tol, actual)];
}

/** Geometry of the split strip. Past 100 the strip rescales to the total. */
export function splitLayout(values: number[]) {
  const total = round1(values.reduce((a, v) => a + v, 0));
  const domain = Math.max(100, total);
  return {
    total,
    domain,
    remaining: round1(Math.max(0, 100 - total)),
    over: round1(Math.max(0, total - 100)),
    /** Segment widths in percent of the strip. */
    widths: values.map((v) => (v / domain) * 100),
    /** Where 100 falls, in percent of the strip. */
    marker: (100 / domain) * 100,
  };
}

/** Phone keypad: apply one key to the typed string. Keys: '0'..'9', '.', 'back'. Invalid results are ignored. */
export function applyKey(current: string, key: string): string {
  if (key === 'back') return current.slice(0, -1);
  let next: string;
  if (key === '.') next = current.includes('.') ? current : (current || '0') + '.';
  else next = current === '0' ? key : current + key;
  const v = parseEstimate(next);
  return v === null || Number.isNaN(v) ? current : next;
}

/** For each mineral, a point deep inside one of its grains, as fractions (0..1) of the sample square. */
export function locateMinerals(label: Uint8Array, size: number, count: number, radius = 5, margin = 8): { x: number; y: number }[] {
  const S = size + 1;
  // Row 0 and column 0 stay zero: the array starts zero-filled and they are never written.
  const integral = new Int32Array(S * S);
  const out: { x: number; y: number }[] = [];
  for (let m = 0; m < count; m++) {
    for (let y = 0; y < size; y++) {
      let row = 0;
      for (let x = 0; x < size; x++) {
        row += label[y * size + x] === m ? 1 : 0;
        integral[(y + 1) * S + x + 1] = integral[y * S + x + 1] + row;
      }
    }
    const scan = (mg: number) => {
      let best = -Infinity;
      let at: { x: number; y: number } | null = null;
      for (let y = mg; y < size - mg; y++) {
        for (let x = mg; x < size - mg; x++) {
          if (label[y * size + x] !== m) continue;
          const x0 = Math.max(0, x - radius);
          const x1 = Math.min(size, x + radius + 1);
          const y0 = Math.max(0, y - radius);
          const y1 = Math.min(size, y + radius + 1);
          const n = integral[y1 * S + x1] - integral[y0 * S + x1] - integral[y1 * S + x0] + integral[y0 * S + x0];
          // Densest neighbourhood wins; ties go to the middle of the rock.
          const score = n * 1000 - Math.hypot(x - size / 2, y - size / 2);
          if (score > best) {
            best = score;
            at = { x: (x + 0.5) / size, y: (y + 0.5) / size };
          }
        }
      }
      return at;
    };
    out.push(scan(margin) ?? scan(0) ?? { x: 0.5, y: 0.5 });
  }
  return out;
}

/** The size class with the strongest bias, or null when none has enough data or all are close. */
export function worstHabit(bias: Progress['bias']): { key: SizeClass; label: string; summary: Extract<BiasSummary, { enough: true }> } | null {
  let worst: ReturnType<typeof worstHabit> = null;
  for (const c of SIZE_CLASSES) {
    const s = biasSummary(bias[c.key]);
    if (!s.enough || s.direction === 'close') continue;
    if (!worst || Math.abs(Math.log(s.factor)) > Math.abs(Math.log(worst.summary.factor))) worst = { key: c.key, label: c.label, summary: s };
  }
  return worst;
}
