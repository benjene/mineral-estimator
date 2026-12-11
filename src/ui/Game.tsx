import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import DesktopSheet from './DesktopSheet';
import Header, { PhoneTop } from './Header';
import Logbook from './Logbook';
import PhonePlay from './PhonePlay';
import type { Highlight } from './Stage';
import useMediaQuery from './useMediaQuery';
import { requestConfigSample, requestNext, requestSample, type SampleView } from '../sampler';
import { parseSampleId } from 'petrobiblos';
import { parseGameId, rowsOf, type Setup } from '../setup';
import { parseEstimate, round1, roundOutcome, scoreRow, type RoundOutcome, type RowResult, type ScoreMode } from '../scoring';
import { loadProgress, recordGuess, resetProgress, saveProgress, setFlagNote, toggleFlag, type Progress } from '../stats';
import { locateMinerals, worstHabit } from '../uiLogic';

type Prefetch = { key: string; promise: Promise<SampleView> } | null;

/** Prefetched samples only count while the setup they were drawn for still holds. */
const prefetchKey = (p: Progress) => JSON.stringify(p.setup);

/** Everything the desktop sheet and the phone screens need from the game. */
export type PlayProps = {
  sample: SampleView | null;
  progress: Progress;
  inputs: string[];
  setInput: (i: number, v: string) => void;
  parsed: (number | null)[];
  /** Parsed estimates, empty and invalid as 0. */
  values: number[];
  invalid: boolean;
  /** Minerals on the sheet, by index: all of them, less a hole whose row the player switched off. */
  rows: number[];
  /** One result per mineral after the check; null for a mineral that is not on the sheet. */
  results: (RowResult | null)[] | null;
  outcome: RoundOutcome | null;
  clastIdx: number[];
  clastRow: RowResult | null;
  highlight: Highlight;
  setHighlight: (h: Highlight) => void;
  shown: number | number[] | null;
  readout: { actual: number; guess: number } | null;
  /** Phone: the mineral the keypad edits. */
  active: number;
  setActive: (i: number) => void;
  /** Mineral marked on the sample by the locator ring; only set by clicking a mineral. */
  located: number | null;
  setLocated: (i: number | null) => void;
  spots: { x: number; y: number }[];
  error: string;
  check: () => void;
  next: () => void;
  firstInput: RefObject<HTMLInputElement>;
  nextBtn: RefObject<HTMLButtonElement>;
  toggleLogbook: () => void;
  applySetup: (setup: Setup) => void;
  /** The Logbook finds a habit of misjudging phases under 5%: the setup panel suggests trace-heavy practice. */
  weakTrace: boolean;
  /** This sample's flag: null when not flagged, otherwise its note ('' for none). */
  flag: string | null;
  toggleFlag: () => void;
  setFlagNote: (note: string) => void;
};

export default function Game() {
  const phone = useMediaQuery('(max-width: 760px)');
  const [progress, setProgress] = useState<Progress>(() => loadProgress());
  const [sample, setSample] = useState<SampleView | null>(null);
  const [inputs, setInputs] = useState<string[]>([]);
  const [results, setResults] = useState<(RowResult | null)[] | null>(null);
  const [outcome, setOutcome] = useState<RoundOutcome | null>(null);
  const [highlight, setHighlight] = useState<Highlight>(null);
  const [active, setActive] = useState(0);
  const [located, setLocated] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [resetArmed, setResetArmed] = useState(false);
  const [logbook, setLogbook] = useState(() => location.hash === '#logbook');
  const prefetch = useRef<Prefetch>(null);
  const firstInput = useRef<HTMLInputElement>(null);
  const nextBtn = useRef<HTMLButtonElement>(null);
  const openedHere = useRef(false);
  const checked = results !== null;

  const load = useCallback((p: Promise<SampleView>) => {
    p.then((s) => {
      setSample(s);
      setInputs(s.truth.map(() => ''));
      setResults(null);
      setOutcome(null);
      setHighlight(null);
      setActive(Math.max(0, s.minerals.findIndex((m) => m.scored)));
      setLocated(null);
      setError('');
      requestAnimationFrame(() => firstInput.current?.focus({ preventScroll: true }));
    });
  }, []);

  // First sample: a shared ID from ?sample=v9s-ABC1234-… or the older ?sample=v2.7-ABC1234
  // (whatever the setup), otherwise a fresh one. An ID from another generator version opens
  // the same seed here, with a notice.
  useEffect(() => {
    const q = new URLSearchParams(location.search).get('sample') || '';
    const made = parseGameId(q);
    const old = made ? null : parseSampleId(q);
    const p = loadProgress();
    const rows = rowsOf(p.setup);
    load(made ? requestConfigSample(made.seed, made.config, made.version, rows) : old ? requestSample(old.seed, old.level, old.version, rows) : requestNext(p.setup));
  }, [load]);

  useEffect(() => saveProgress(progress), [progress]);

  // The Logbook lives at #logbook so the browser Back button closes it.
  useEffect(() => {
    const onHash = () => {
      setLogbook(location.hash === '#logbook');
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const closeLogbook = useCallback(() => {
    // Step back over the entry we pushed; on a direct #logbook visit, push the game instead.
    if (openedHere.current && location.hash === '#logbook') history.back();
    else history.pushState(null, '', location.pathname + location.search);
    openedHere.current = false;
    setLogbook(false);
  }, []);
  const toggleLogbook = () => {
    if (logbook) closeLogbook();
    else {
      openedHere.current = true;
      location.hash = 'logbook';
      setLogbook(true);
      window.scrollTo(0, 0);
    }
  };
  useEffect(() => {
    if (!logbook) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeLogbook();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [logbook, closeLogbook]);

  const parsed = useMemo(() => inputs.map(parseEstimate), [inputs]);
  const values = useMemo(() => parsed.map((v) => (v !== null && !Number.isNaN(v) ? v : 0)), [parsed]);
  const invalid = parsed.some((v) => Number.isNaN(v));
  const spots = useMemo(() => (sample ? locateMinerals(sample.label, sample.size, sample.truth.length) : []), [sample]);
  const rows = useMemo(() => (sample ? sample.minerals.flatMap((m, i) => (m.scored ? [i] : [])) : []), [sample]);

  const check = () => {
    if (!sample || checked) return;
    if (invalid) {
      setError('Use numbers from 0 to 100 with at most one decimal, like 3.5 or 3,5.');
      return;
    }
    const mode = progress.mode;
    // A row that is switched off is not asked, scored or recorded.
    const scored = rows.map((i) => scoreRow(parsed[i] ?? 0, sample.truth[i], mode));
    // There are no levels to move between any more; the outcome's counts are what the sheet shows.
    const out = roundOutcome(
      scored.map((r) => r.verdict),
      progress.level,
    );
    const next: Progress = structuredClone(progress);
    next.samples++;
    for (const r of scored) {
      next.totals[r.verdict]++;
      recordGuess(next, r.guess, r.actual);
    }
    setProgress(next);
    setResults(sample.truth.map((_, i) => scored[rows.indexOf(i)] ?? null));
    setOutcome(out);
    setError('');
    // On the phone, open on the first miss so the readout shows straight away.
    if (phone) setHighlight(rows[Math.max(0, scored.findIndex((r) => r.verdict !== 'good'))]);
    // Generate the next sample while the player reviews this one.
    prefetch.current = { key: prefetchKey(progress), promise: requestNext(progress.setup) };
    requestAnimationFrame(() => nextBtn.current?.focus({ preventScroll: true }));
  };

  const next = () => {
    const pf = prefetch.current;
    prefetch.current = null;
    load(pf && pf.key === prefetchKey(progress) ? pf.promise : requestNext(progress.setup));
  };

  // Enter again goes to the next sample, wherever focus sits (except on another button).
  // The highlight toggles count as "wherever": after tapping one, Enter still moves on and
  // Space toggles.
  useEffect(() => {
    if (!checked || logbook) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || e.defaultPrevented) return;
      const el = document.activeElement;
      const toggle = el?.classList.contains('mt-row-id');
      if (el && !toggle && (el.tagName === 'BUTTON' || el.tagName === 'A')) return;
      e.preventDefault();
      next();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const setMode = (mode: ScoreMode) => setProgress((p) => ({ ...p, mode }));
  // The player picks the challenge and the rocks; applying always starts a fresh sample.
  const applySetup = (setup: Setup) => {
    setProgress((p) => ({ ...p, setup }));
    prefetch.current = null;
    load(requestNext(setup));
  };
  const weakTrace = worstHabit(progress.bias)?.key === 'trace';
  const reset = () => {
    if (!resetArmed) {
      setResetArmed(true);
      return;
    }
    setResetArmed(false);
    // Keeps the settings (scoring mode and setup) and the flags, erases the record.
    setProgress(resetProgress(progress));
    prefetch.current = null;
    load(requestNext(progress.setup));
    closeLogbook();
  };
  useEffect(() => {
    if (!resetArmed) return;
    const t = setTimeout(() => setResetArmed(false), 4000);
    return () => clearTimeout(t);
  }, [resetArmed]);

  // Conglomerate and breccia: clasts versus matrix, from the per-mineral rows (not scored).
  const clastIdx = sample?.groups.find((g) => g.key === 'clasts')?.members ?? [];
  const clastRow =
    results && clastIdx.length
      ? scoreRow(
          round1(clastIdx.reduce((a, i) => a + results[i]!.guess, 0)),
          clastIdx.reduce((a, i) => a + results[i]!.actual, 0),
          progress.mode,
        )
      : null;
  const shown = highlight === 'clasts' ? clastIdx : highlight;
  const flag = sample ? progress.flags.find((f) => f.id === sample.id) : undefined;
  const hiRow = highlight === 'clasts' ? clastRow : highlight !== null ? results?.[highlight] : null;

  const play: PlayProps = {
    sample,
    progress,
    inputs,
    setInput: (i, v) => setInputs((prev) => prev.map((p, k) => (k === i ? v : p))),
    parsed,
    values,
    invalid,
    rows,
    results,
    outcome,
    clastIdx,
    clastRow,
    highlight,
    setHighlight,
    shown,
    readout: hiRow ? { actual: hiRow.actual, guess: hiRow.guess } : null,
    active,
    setActive,
    located,
    setLocated,
    spots,
    error,
    check,
    next,
    firstInput,
    nextBtn,
    toggleLogbook,
    applySetup,
    weakTrace,
    flag: flag ? (flag.note ?? '') : null,
    toggleFlag: () => sample && setProgress((p) => ({ ...p, flags: toggleFlag(p.flags, sample.id) })),
    setFlagNote: (note) => sample && setProgress((p) => ({ ...p, flags: setFlagNote(p.flags, sample.id, note) })),
  };

  const removeFlag = (id: string) => setProgress((p) => ({ ...p, flags: p.flags.filter((f) => f.id !== id) }));
  const book = (
    <Logbook progress={progress} phone={phone} setMode={setMode} reset={reset} resetArmed={resetArmed} removeFlag={removeFlag} />
  );

  if (phone)
    return (
      <div className="mt-app mt-game is-phone">
        {logbook ? (
          <>
            <PhoneTop setup={progress.setup} applySetup={applySetup} weakTrace={weakTrace} logbook toggleLogbook={toggleLogbook} />
            {book}
          </>
        ) : (
          <PhonePlay {...play} />
        )}
      </div>
    );
  return (
    <div className="mt-app mt-game">
      <Header setup={progress.setup} applySetup={applySetup} weakTrace={weakTrace} logbook={logbook} toggleLogbook={toggleLogbook} />
      {logbook ? book : <DesktopSheet {...play} />}
    </div>
  );
}
