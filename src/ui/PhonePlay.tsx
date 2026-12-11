import { useEffect } from 'react';
import ErrorTrack from './ErrorTrack';
import MineralChip from './MineralChip';
import SplitStrip from './SplitStrip';
import Stage from './Stage';
import { ArrowIcon, PhoneTop } from './Header';
import { challengeSentence, fmt, habitSentence, OutcomeCounts, Swatch } from './DesktopSheet';
import type { PlayProps } from './Game';
import { applyKey, splitLayout } from '../uiLogic';

const VERDICT_WORD = { good: 'Good', okay: 'Okay', trash: 'Trash' } as const;
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back'];

function BackspaceIcon() {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
      <path d="M8.5 5.5H20a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H8.5L3 12z" />
      <path d="m11.5 9.5 5 5m0-5-5 5" />
    </svg>
  );
}

function ChevronIcon({ dir }: { dir: 'left' | 'right' }) {
  return (
    <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={dir === 'left' ? 'M12.5 4.5 7 10l5.5 5.5' : 'M7.5 4.5 13 10l-5.5 5.5'} />
    </svg>
  );
}

export default function PhonePlay(props: PlayProps) {
  const { sample, progress, inputs, setInput, values, rows, results, outcome, clastIdx, clastRow, highlight, setHighlight } = props;
  const { active, setActive, located, setLocated, spots, error, check, next, nextBtn, toggleLogbook, applySetup } = props;
  const checked = results !== null && outcome !== null;
  const colors = sample?.minerals.map((m) => m.hex) ?? [];
  // The keypad steps through the rows on the sheet: a row that is switched off is skipped.
  const pos = rows.indexOf(active);
  const last = pos >= rows.length - 1;
  const prev = rows[pos - 1];
  const after = rows[pos + 1];

  const press = (key: string) => setInput(active, applyKey(inputs[active] ?? '', key));
  // Moving on by key hides the locator ring: it only shows for a mineral the player tapped.
  const go = (i: number) => {
    setActive(i);
    setLocated(null);
  };
  const advance = () => (last ? check() : go(after));

  // A hardware keyboard works on the keypad screen too.
  useEffect(() => {
    if (checked || !sample) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      const el = document.activeElement;
      const onOther = el && (el.tagName === 'A' || el.tagName === 'BUTTON') && !el.closest('.mt-keypad, .mt-rail');
      let key: string | null = null;
      if (/^[0-9]$/.test(e.key)) key = e.key;
      else if (e.key === '.' || e.key === ',') key = '.';
      else if (e.key === 'Backspace') key = 'back';
      if (key) {
        e.preventDefault();
        setInput(active, applyKey(inputs[active] ?? '', key));
      } else if (e.key === 'Tab' && e.shiftKey) {
        e.preventDefault();
        setActive(prev ?? active);
        setLocated(null);
      } else if (e.key === 'Tab' || (e.key === 'Enter' && !onOther)) {
        e.preventDefault();
        if (last) check();
        else {
          setActive(after);
          setLocated(null);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [checked, sample, active, inputs, last, prev, after, setInput, setActive, setLocated, check]);

  const top = (
    <PhoneTop setup={progress.setup} applySetup={applySetup} weakTrace={props.weakTrace} logbook={false} toggleLogbook={toggleLogbook} />
  );

  const stageProps = {
    sample,
    phone: true,
    highlight,
    shown: props.shown,
    spots,
    located,
    hasClasts: clastIdx.length > 0,
    setHighlight,
    readout: props.readout,
    flag: props.flag,
    toggleFlag: props.toggleFlag,
    setFlagNote: props.setFlagNote,
  };

  if (checked && sample) {
    const habit = habitSentence(progress);
    return (
      <div className="mt-phone is-review">
        {top}
        <div className="mt-pstage-pin">
          <Stage {...stageProps} checked className="mt-pstage" />
        </div>
        <div className="mt-pout" role="status">
          <div className="mt-pout-row">
            <p className="mt-pout-counts">
              <OutcomeCounts o={outcome} />
            </p>
            <span className="mt-pout-scale mt-mono" aria-hidden="true">
              ½× · actual · 2×
            </span>
          </div>
          <p className="mt-pout-level">{challengeSentence(sample)}</p>
        </div>
        <div className="mt-pres">
          {rows.map((i) => {
            const r = results[i];
            if (!r) return null;
            return (
              <button
                key={`${sample.id}-${i}`}
                type="button"
                className={`mt-row-id mt-pres-row ${highlight === i ? 'is-hi' : ''}`}
                aria-pressed={highlight === i}
                aria-label={`${sample.minerals[i].name}: you ${fmt(r.guess)}, actual ${fmt(r.actual)}, ${r.verdict}`}
                onClick={() => setHighlight(highlight === i ? null : i)}
              >
                <MineralChip pixels={sample.pixels} label={sample.label} size={sample.size} at={spots[i]} px={28} />
                <span className="mt-pres-letter">
                  <Swatch hex={colors[i]} />
                  {sample.minerals[i].letter}
                </span>
                <span className="mt-pres-nums mt-mono">
                  <span className="mt-muted">{fmt(r.guess)} → </span>
                  <b>{fmt(r.actual)}</b>
                </span>
                <ErrorTrack guess={r.guess} actual={r.actual} mode={progress.mode} verdict={r.verdict} />
                <span className={`mt-pres-verdict mt-c-${r.verdict}`}>{VERDICT_WORD[r.verdict]}</span>
              </button>
            );
          })}
          {clastRow && (
            <button
              type="button"
              className={`mt-row-id mt-pres-row is-clasts ${highlight === 'clasts' ? 'is-hi' : ''}`}
              aria-pressed={highlight === 'clasts'}
              aria-label={`All clasts: you ${fmt(clastRow.guess)}, actual ${fmt(clastRow.actual)}, unscored`}
              onClick={() => setHighlight(highlight === 'clasts' ? null : 'clasts')}
            >
              <span className="mt-pres-clasts">Clasts</span>
              <span className="mt-pres-nums mt-mono">
                <span className="mt-muted">{fmt(clastRow.guess)} → </span>
                <b>{fmt(clastRow.actual)}</b>
              </span>
              <ErrorTrack guess={clastRow.guess} actual={clastRow.actual} mode={progress.mode} verdict={clastRow.verdict} scored={false} />
              <span className="mt-pres-verdict mt-muted is-unscored">{clastIdx.map((i) => sample.minerals[i].letter).join(' + ')}</span>
            </button>
          )}
          {/* A hole whose row is switched off: its share of the whole rock, unscored. */}
          {sample.info.map((f) => (
            <button
              key={`${sample.id}-info-${f.index}`}
              type="button"
              className={`mt-row-id mt-pres-row is-clasts ${highlight === f.index ? 'is-hi' : ''}`}
              aria-pressed={highlight === f.index}
              aria-label={`${f.label}: ${fmt(f.value)} percent of the whole rock, left out of the 100, unscored`}
              onClick={() => setHighlight(highlight === f.index ? null : f.index)}
            >
              <span className="mt-pres-clasts">{f.label}</span>
              <span className="mt-pres-nums mt-mono">
                <b>{fmt(f.value)}</b>
              </span>
              <span className="mt-pres-info mt-muted">of the whole rock</span>
              <span className="mt-pres-verdict mt-muted is-unscored">Unscored</span>
            </button>
          ))}
        </div>
        {habit && (
          <p className="mt-phabit">
            <b>Habit: </b>
            {habit}
          </p>
        )}
        <div className="mt-pnext">
          <button ref={nextBtn} type="button" className="mt-btn mt-btn-primary" onClick={next}>
            Next sample <ArrowIcon />
          </button>
        </div>
      </div>
    );
  }

  const L = splitLayout(values);
  const typed = inputs[active] ?? '';
  const nextName = last ? null : (sample?.minerals[after]?.name ?? null);
  return (
    <div className="mt-phone is-estimate">
      {top}
      <Stage {...stageProps} checked={false} className="mt-pstage" />

      {sample && (
        <div className="mt-rail" role="group" aria-label="Minerals">
          {rows.map((i) => {
            const { name } = sample.minerals[i];
            const v = inputs[i] ?? '';
            return (
              <button
                key={`${sample.id}-${i}`}
                type="button"
                className={`mt-rail-item ${i === active ? 'is-active' : ''}`}
                aria-pressed={i === active}
                aria-label={`${name}, ${v === '' ? 'empty' : `${v} percent`}`}
                title="Find in the sample"
                onClick={() => {
                  // A tap selects the mineral and marks it on the sample; a second tap hides the mark.
                  setActive(i);
                  setLocated(located === i ? null : i);
                }}
              >
                <span className="mt-rail-box">
                  <MineralChip pixels={sample.pixels} label={sample.label} size={sample.size} at={spots[i]} px={40} />
                  <Swatch hex={colors[i]} />
                </span>
                <span className={`mt-rail-val mt-mono ${v === '' ? 'is-empty' : ''}`}>{v === '' ? '–' : v}</span>
              </button>
            );
          })}
        </div>
      )}

      <div className="mt-entry">
        <div className="mt-entry-id">
          <div className="mt-entry-head">
            <p className="mt-entry-name">
              <Swatch hex={colors[active]} />
              {sample?.minerals[active]?.name ?? ''}
            </p>
            {sample && (
              <div className="mt-entry-nav">
                <button type="button" aria-label="Previous mineral" title="Previous mineral" disabled={pos <= 0} onClick={() => go(prev)}>
                  <ChevronIcon dir="left" />
                </button>
                <button type="button" aria-label="Next mineral" title="Next mineral" disabled={last} onClick={() => go(after)}>
                  <ChevronIcon dir="right" />
                </button>
              </div>
            )}
          </div>
          <p className="mt-entry-status" aria-live="polite">
            {L.total < 100 - 1e-9 ? (
              <>
                <b className="mt-mono mt-c-okay">{fmt(L.remaining)}</b> left after this
              </>
            ) : L.over > 0 ? (
              <>
                <b className="mt-mono mt-c-trash">{fmt(L.over)}</b> over 100
              </>
            ) : (
              <span className="mt-c-good">adds up to 100</span>
            )}
          </p>
        </div>
        <div className="mt-entry-val" aria-label={`${sample?.minerals[active]?.name ?? 'Mineral'} estimate: ${typed || 'empty'} percent`}>
          <span className={`mt-mono ${typed === '' ? 'is-empty' : ''}`}>{typed === '' ? '0' : typed}</span>
          <span className="mt-caret" aria-hidden="true" />
          <span className="mt-entry-unit mt-mono">%</span>
        </div>
      </div>

      {sample && <SplitStrip values={values} colors={colors} minerals={sample.minerals} thin />}

      {error && (
        <p className="mt-error mt-perror" role="alert">
          {error}
        </p>
      )}

      <div className="mt-keypad">
        {KEYS.map((k) =>
          k === 'back' ? (
            <button key={k} type="button" className="mt-key is-back" aria-label="Delete" onClick={() => press(k)}>
              <BackspaceIcon />
            </button>
          ) : (
            <button key={k} type="button" className="mt-key mt-mono" onClick={() => press(k)}>
              {k}
            </button>
          ),
        )}
        <button type="button" className="mt-key is-next" onClick={advance} disabled={!sample}>
          <ArrowIcon size={22} />
          <span className="mt-key-next">{last ? 'Check' : 'Next'}</span>
          {nextName && <span className="mt-key-sub">{nextName}</span>}
        </button>
      </div>
    </div>
  );
}
