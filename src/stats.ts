import { scoreRow, type ScoreMode, type Verdict } from './scoring';
import { cleanSetup, DEFAULT_SETUP, type Setup } from './setup';

export type SizeClass = 'trace' | 'minor' | 'major';
export const SIZE_CLASSES: { key: SizeClass; label: string }[] = [
  { key: 'trace', label: 'Under 5%' },
  { key: 'minor', label: '5 to 25%' },
  { key: 'major', label: 'Over 25%' },
];
export const BIAS_HISTORY = 150;
export const BIAS_MIN_ENTRIES = 3;
export const HISTORY_MAX = 300;
export const FLAGS_MAX = 200;

/** A sample the player marked as looking wrong, for the developers. `at` is an ISO time. */
export type Flag = { id: string; at: string; note?: string };

export type Progress = {
  version: 1;
  level: number;
  samples: number;
  totals: Record<Verdict, number>;
  mode: ScoreMode;
  /** log(guess ÷ actual) per size class, newest last. */
  bias: Record<SizeClass, number[]>;
  /** [actual, guess] per estimate, newest last. */
  history: [number, number][];
  /** Which rocks fresh samples may be. Added later; missing means the default. */
  setup: Setup;
  /** Flagged samples, newest last. Added later; missing means none. Not progress: a reset keeps them. */
  flags: Flag[];
};

export function cleanMode(raw: unknown): ScoreMode {
  return raw === 'field' || raw === 'share' || raw === 'points' ? raw : 'field';
}

export function freshProgress(mode: ScoreMode = 'field'): Progress {
  return { version: 1, level: 1, samples: 0, totals: { good: 0, okay: 0, poor: 0 }, mode, bias: { trace: [], minor: [], major: [] }, history: [], setup: DEFAULT_SETUP, flags: [] };
}

/** A fresh record that keeps the settings (scoring mode, level, setup) and the flags. */
export function resetProgress(p: Progress): Progress {
  return { ...freshProgress(p.mode), level: p.level, setup: p.setup, flags: p.flags };
}

export function sizeClass(actual: number): SizeClass {
  return actual < 5 ? 'trace' : actual <= 25 ? 'minor' : 'major';
}

export function biasEntry(guess: number, actual: number): number {
  return Math.log(Math.max(guess, 0.05) / actual);
}

export function recordGuess(p: Progress, guess: number, actual: number): void {
  const list = p.bias[sizeClass(actual)];
  list.push(biasEntry(guess, actual));
  if (list.length > BIAS_HISTORY) list.splice(0, list.length - BIAS_HISTORY);
  p.history.push([actual, guess]);
  if (p.history.length > HISTORY_MAX) p.history.splice(0, p.history.length - HISTORY_MAX);
}

export type BiasSummary =
  | { enough: false; n: number }
  | { enough: true; n: number; factor: number; direction: 'over' | 'under' | 'close' };

/** Geometric mean of guess ÷ actual. */
export function biasSummary(entries: number[]): BiasSummary {
  if (entries.length < BIAS_MIN_ENTRIES) return { enough: false, n: entries.length };
  const factor = Math.exp(entries.reduce((a, b) => a + b, 0) / entries.length);
  const direction = factor > 1.05 ? 'over' : factor < 0.95 ? 'under' : 'close';
  return { enough: true, n: entries.length, factor, direction };
}

export function biasMessage(b: BiasSummary): string {
  if (!b.enough) return 'Not enough guesses yet';
  if (b.direction === 'close') return 'Your guesses land close on average.';
  const f = b.factor >= 10 ? b.factor.toFixed(0) : b.factor.toFixed(b.factor < 1 ? 2 : 1);
  return `You guess about ${f}× the real amount. You tend to ${b.direction === 'over' ? 'overestimate' : 'underestimate'}.`;
}

/** Size bins for the spread readout (note 02, section 3.4), by actual value in percent. */
export const SPREAD_BINS: [number, number][] = [
  [0, 1],
  [1, 5],
  [5, 25],
  [25, 60],
  [60, 100],
];

export type Spread = {
  lo: number;
  hi: number;
  n: number;
  /** Root-mean-square error, points. NaN when the bin is empty. */
  rms: number;
  /**
   * "As precise as a count of N points": mean a(100 − a) ÷ mean squared error, the size of
   * point count with the same binomial error. Infinity when every guess was exact.
   */
  eqCount: number;
  /** Share scored good under `mode`, 0 to 1. */
  goodShare: number;
};

/** Spread of a set of [actual, guess] pairs. Errors are against the actual rounded to one decimal, as scored. */
export function spreadOf(entries: [number, number][], mode: ScoreMode, lo = 0, hi = 100): Spread {
  let sq = 0;
  let binom = 0;
  let good = 0;
  for (const [actual, guess] of entries) {
    const r = scoreRow(guess, actual, mode);
    sq += r.errorPts * r.errorPts;
    binom += r.actual * (100 - r.actual);
    if (r.verdict === 'good') good++;
  }
  const n = entries.length;
  if (!n) return { lo, hi, n, rms: NaN, eqCount: NaN, goodShare: NaN };
  return { lo, hi, n, rms: Math.sqrt(sq / n), eqCount: sq > 0 ? binom / sq : Infinity, goodShare: good / n };
}

/**
 * Spread of real guesses by size of the actual value, from `history` (note 02, section 3.4).
 * A bin holds lo ≤ actual < hi, except that 5–25 includes 25 to match `sizeClass`.
 */
export function spreadByBin(history: [number, number][], mode: ScoreMode): Spread[] {
  const binOf = (a: number) => (a < 1 ? 0 : a < 5 ? 1 : a <= 25 ? 2 : a < 60 ? 3 : 4);
  const parts: [number, number][][] = SPREAD_BINS.map(() => []);
  for (const e of history) parts[binOf(e[0])].push(e);
  return SPREAD_BINS.map(([lo, hi], k) => spreadOf(parts[k], mode, lo, hi));
}

/** Plain text for "Copy my estimates": a header, then `actual<TAB>guess` per estimate, oldest first. */
export function historyText(history: [number, number][]): string {
  return ['actual\tguess', ...history.map(([a, g]) => `${a}\t${g}`)].join('\n');
}

export function cleanFlags(raw: unknown): Flag[] {
  if (!Array.isArray(raw)) return [];
  const out: Flag[] = [];
  for (const f of raw) {
    if (!f || typeof f.id !== 'string' || typeof f.at !== 'string') continue;
    out.push(typeof f.note === 'string' && f.note ? { id: f.id, at: f.at, note: f.note } : { id: f.id, at: f.at });
  }
  return out.slice(-FLAGS_MAX);
}

/** Flags with this sample's flag added (newest last) or, if it is there, removed. */
export function toggleFlag(flags: Flag[], id: string, at = new Date()): Flag[] {
  if (flags.some((f) => f.id === id)) return flags.filter((f) => f.id !== id);
  return [...flags, { id, at: at.toISOString() }].slice(-FLAGS_MAX);
}

export function setFlagNote(flags: Flag[], id: string, note: string): Flag[] {
  const text = note.replace(/\s+/g, ' ').trim();
  return flags.map((f) => (f.id !== id ? f : text ? { ...f, note: text } : { id: f.id, at: f.at }));
}

/** The day a flag was made, in the player's time zone: 2026-11-24. */
export function flagDate(f: Flag): string {
  const d = new Date(f.at);
  if (Number.isNaN(d.getTime())) return f.at.slice(0, 10);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Plain text for "Copy all", one flag per line: `v2.7-3KF9QZ0  2026-11-24  veins look like a net`. */
export function flagsText(flags: Flag[]): string {
  return flags.map((f) => [f.id, flagDate(f), f.note].filter(Boolean).join('  ')).join('\n');
}

const KEY = 'mineral-trainer:v1';

export function loadProgress(): Progress {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return freshProgress();
    const p = JSON.parse(raw) as Progress;
    if (p.version !== 1) return freshProgress();
    const mode = cleanMode(p.mode);
    const base = freshProgress(mode);
    const rawTotals = p.totals as Partial<Record<Verdict | 'trash', number>> | undefined;
    return {
      ...base,
      ...p,
      mode,
      totals: {
        good: rawTotals?.good ?? 0,
        okay: rawTotals?.okay ?? 0,
        poor: rawTotals?.poor ?? rawTotals?.trash ?? 0,
      },
      bias: { ...base.bias, ...p.bias },
      history: Array.isArray(p.history) ? p.history : [],
      setup: cleanSetup(p.setup),
      flags: cleanFlags(p.flags),
    };
  } catch {
    return freshProgress();
  }
}

export function saveProgress(p: Progress): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    // Storage unavailable (private mode, quota): the game still works for this session.
  }
}
