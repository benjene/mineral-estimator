import { useState } from 'react';
import ErrorTrack from './ErrorTrack';
import MineralChip from './MineralChip';
import SplitStrip from './SplitStrip';
import Stage from './Stage';
import type { PlayProps } from './Game';
import { SCORE_MODE_INFO, type RoundOutcome } from '../scoring';
import { splitLayout, worstHabit } from '../uiLogic';
import { challengeLine } from '../setup';
import type { Progress } from '../stats';
import type { SampleView } from '../sampler';

export const fmt = (v: number) => v.toFixed(1);
const VERDICT_WORD = { good: 'Good', okay: 'Okay', trash: 'Trash' } as const;

export function modeText(p: Progress) {
  return SCORE_MODE_INFO[p.mode].sheetText;
}

/**
 * One line under the sheet title on what makes this sample hard, without giving the rock type
 * away: "1 lookalike pair · Veins & glints · Realistic rocks". An older ID has no setup in it.
 */
export function challengeSentence(sample: SampleView | null): string {
  if (!sample) return '';
  return sample.config ? challengeLine(sample.config) : 'Shared sample (older ID)';
}

/** "Under 5%, you guess about 1.4× the real amount.", or null without a clear habit. */
export function habitSentence(p: Progress) {
  const w = worstHabit(p.bias);
  if (!w) return null;
  const f = w.summary.factor;
  return `${w.label}, you guess about ${f.toFixed(f < 1 ? 2 : 1)}× the real amount.`;
}

export function OutcomeCounts({ o }: { o: RoundOutcome }) {
  return (
    <>
      <span className="mt-c-good">{o.good} good</span>
      <span className="mt-dotsep"> · </span>
      <span className="mt-c-okay">{o.okay} okay</span>
      <span className="mt-dotsep"> · </span>
      <span className="mt-c-trash">{o.trash} trash</span>
    </>
  );
}

/** The mineral's own colour: the chip beside it can show its neighbours too. */
export function Swatch({ hex }: { hex: string | undefined }) {
  return hex ? <span className="mt-swatch is-sm" style={{ background: hex }} aria-hidden="true" /> : null;
}

function LocateIcon() {
  return (
    <svg viewBox="0 0 14 14" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" aria-hidden="true">
      <circle cx="7" cy="7" r="3.75" />
      <path d="M7 .75v2M7 11.25v2M.75 7h2M11.25 7h2" />
    </svg>
  );
}

function Bar({ values, colors, domain }: { values: number[]; colors: string[]; domain: number }) {
  return (
    <div className="mt-compare-bar">
      {values.map((v, i) => (v > 0 ? <span key={i} style={{ width: `${(v / domain) * 100}%`, background: colors[i] }} /> : null))}
    </div>
  );
}

export default function DesktopSheet(props: PlayProps) {
  const { sample, progress, inputs, setInput, parsed, values, invalid, rows, results, outcome, clastIdx, clastRow, highlight, setHighlight } = props;
  const { located, setLocated, spots, error, check, next, firstInput, nextBtn } = props;
  const [focused, setFocused] = useState<number | null>(null);
  const checked = results !== null;
  const colors = sample?.minerals.map((m) => m.hex) ?? [];
  const layout = splitLayout(values);
  const emptyRows = rows.filter((i) => (inputs[i] ?? '').trim() === '');
  // One row left empty: offer the remainder there.
  const fillRow = !checked && emptyRows.length === 1 && !invalid && layout.remaining > 0 ? emptyRows[0] : null;
  const habit = checked ? habitSentence(progress) : null;

  const stage = (
    <div className="mt-desk-left">
      <Stage
        sample={sample}
        phone={false}
        highlight={highlight}
        shown={props.shown}
        spots={spots}
        located={located}
        checked={checked}
        hasClasts={clastIdx.length > 0}
        setHighlight={setHighlight}
        readout={props.readout}
        flag={props.flag}
        toggleFlag={props.toggleFlag}
        setFlagNote={props.setFlagNote}
      />
    </div>
  );

  return (
    <main className="mt-desk">
      {stage}
      <section className="mt-sheetcard" aria-label="Estimate sheet">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (checked) next();
            else check();
          }}
          noValidate
        >
          {!checked || !outcome ? (
            <>
              <div className="mt-sheet-top">
                <div className="mt-sheet-kicker">
                  <h2 className="mt-label">Estimate sheet</h2>
                  <span>{modeText(progress)}</span>
                </div>
                <p className="mt-sheet-title">What share is each mineral?</p>
                <p className="mt-sheet-sub">{challengeSentence(sample)}</p>
              </div>

              <div className="mt-est-rows">
                {rows.map((i) => {
                  if (!sample) return null;
                  const { name } = sample.minerals[i];
                  const hint = fillRow === i && focused === i;
                  return (
                    <div key={`${sample.id}-${i}`} className={`mt-est-row ${focused === i ? 'is-focus' : ''} ${hint ? 'has-hint' : ''}`}>
                      {/* Clicking the mineral marks one of its grains on the sample; typing never does.
                          Out of the tab order so Tab still runs from input to input. */}
                      <button
                        type="button"
                        className="mt-est-find"
                        tabIndex={-1}
                        aria-pressed={located === i}
                        aria-label={`Find ${name} in the sample`}
                        title="Find in the sample"
                        onClick={(e) => {
                          setLocated(located === i ? null : i);
                          e.currentTarget.closest('.mt-est-row')?.querySelector('input')?.focus();
                        }}
                      >
                        <MineralChip pixels={sample.pixels} label={sample.label} size={sample.size} at={spots[i]} px={40} />
                        <span className="mt-est-name">
                          <span className="mt-est-label">
                            <Swatch hex={colors[i]} />
                            {name}
                            <LocateIcon />
                          </span>
                          {hint && (
                            <span className="mt-est-hint">
                              <kbd>Tab</kbd> fills the remaining {fmt(layout.remaining)}
                            </span>
                          )}
                        </span>
                      </button>
                      <div className="mt-input-wrap">
                        <input
                          id={`est-${i}`}
                          ref={i === rows[0] ? firstInput : undefined}
                          className={`mt-input ${Number.isNaN(parsed[i]) ? 'is-bad' : ''}`}
                          type="text"
                          inputMode="decimal"
                          autoComplete="off"
                          enterKeyHint={i === rows[rows.length - 1] ? 'done' : 'next'}
                          aria-label={`${name} estimate, percent`}
                          aria-invalid={Number.isNaN(parsed[i]) || undefined}
                          placeholder={fillRow === i ? fmt(layout.remaining) : '0.0'}
                          value={inputs[i] ?? ''}
                          onFocus={() => setFocused(i)}
                          onBlur={() => setFocused((f) => (f === i ? null : f))}
                          onKeyDown={(e) => {
                            // No preventDefault: focus still moves on.
                            if (e.key === 'Tab' && !e.shiftKey && fillRow === i) setInput(i, fmt(layout.remaining));
                          }}
                          onChange={(e) => setInput(i, e.target.value)}
                        />
                        <span className="mt-unit">%</span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {sample && <SplitStrip values={values} colors={colors} minerals={sample.minerals} empty={inputs.map((v, i) => v.trim() === '' && sample.minerals[i].scored)} />}

              {error && (
                <p className="mt-error" role="alert">
                  {error}
                </p>
              )}

              <div className="mt-sheet-foot">
                <button type="submit" className="mt-btn mt-btn-primary mt-btn-big" disabled={!sample}>
                  Check <kbd>Enter</kbd>
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="mt-sheet-top" role="status">
                <div className="mt-sheet-kicker">
                  <h2 className="mt-label">Result</h2>
                  <span>{modeText(progress)}</span>
                </div>
                <p className="mt-sheet-title">
                  <OutcomeCounts o={outcome} />
                </p>
                <p className="mt-sheet-sub">{challengeSentence(sample)}</p>
              </div>

              <div className="mt-res-grid mt-res-heads mt-mono" aria-hidden="true">
                <span />
                <span>you → actual</span>
                <span className="mt-res-scale">
                  <span>½× under</span>
                  <span>actual</span>
                  <span>over 2×</span>
                </span>
                <span />
              </div>

              {sample &&
                rows.map((i) => {
                  const r = results[i];
                  if (!r) return null;
                  return (
                    <button
                      key={`${sample.id}-${i}`}
                      type="button"
                      className={`mt-row-id mt-res-grid mt-res-row ${highlight === i ? 'is-hi' : ''}`}
                      aria-pressed={highlight === i}
                      onClick={() => setHighlight(highlight === i ? null : i)}
                      title="Highlight in the sample"
                    >
                      <MineralChip pixels={sample.pixels} label={sample.label} size={sample.size} at={spots[i]} px={36} />
                      <span className="mt-res-id">
                        <span className="mt-res-name">
                          <Swatch hex={colors[i]} />
                          {sample.minerals[i].name}
                        </span>
                        <span className="mt-res-nums mt-mono">
                          <span className="mt-muted">{fmt(r.guess)} → </span>
                          <b>{fmt(r.actual)}</b>
                        </span>
                      </span>
                      <ErrorTrack guess={r.guess} actual={r.actual} mode={progress.mode} verdict={r.verdict} />
                      <span className={`mt-res-verdict mt-c-${r.verdict}`}>{VERDICT_WORD[r.verdict]}</span>
                    </button>
                  );
                })}

              {clastRow && (
                <button
                  type="button"
                  className={`mt-row-id mt-res-grid mt-res-row is-clasts ${highlight === 'clasts' ? 'is-hi' : ''}`}
                  aria-pressed={highlight === 'clasts'}
                  onClick={() => setHighlight(highlight === 'clasts' ? null : 'clasts')}
                  title="Highlight all clasts in the sample"
                >
                  <span className="mt-clast-box mt-mono" aria-hidden="true">
                    {clastIdx.map((i) => sample?.minerals[i].letter).join('+')}
                  </span>
                  <span className="mt-res-id">
                    <span className="mt-res-name">All clasts</span>
                    <span className="mt-res-nums mt-mono">
                      <span className="mt-muted">{fmt(clastRow.guess)} → </span>
                      <b>{fmt(clastRow.actual)}</b>
                    </span>
                  </span>
                  <ErrorTrack guess={clastRow.guess} actual={clastRow.actual} mode={progress.mode} verdict={clastRow.verdict} scored={false} />
                  <span className="mt-res-verdict is-unscored">Unscored</span>
                </button>
              )}

              {/* A hole whose row is switched off: drawn, left out of the 100, its share shown unscored. */}
              {sample?.info.map((f) => (
                <button
                  key={`${sample.id}-info-${f.index}`}
                  type="button"
                  className={`mt-row-id mt-res-grid mt-res-row is-clasts ${highlight === f.index ? 'is-hi' : ''}`}
                  aria-pressed={highlight === f.index}
                  onClick={() => setHighlight(highlight === f.index ? null : f.index)}
                  title={`Highlight the ${f.label.toLowerCase()} in the sample`}
                >
                  <MineralChip pixels={sample.pixels} label={sample.label} size={sample.size} at={spots[f.index]} px={36} />
                  <span className="mt-res-id">
                    <span className="mt-res-name">
                      <Swatch hex={colors[f.index]} />
                      {f.label}
                    </span>
                    <span className="mt-res-nums mt-mono">
                      <b>{fmt(f.value)}</b>
                    </span>
                  </span>
                  <span className="mt-res-info mt-muted">of the whole rock, left out of the 100</span>
                  <span className="mt-res-verdict is-unscored">Unscored</span>
                </button>
              ))}

              <div className="mt-compare">
                {(() => {
                  const yours = results.map((r) => r?.guess ?? 0);
                  const domain = Math.max(100, splitLayout(yours).total);
                  return (
                    <>
                      <span className="mt-compare-label">You</span>
                      <Bar values={yours} colors={colors} domain={domain} />
                      <span className="mt-compare-label is-actual">Actual</span>
                      <Bar values={results.map((r) => r?.actual ?? 0)} colors={colors} domain={domain} />
                    </>
                  );
                })()}
              </div>

              <div className="mt-sheet-foot">
                <div className="mt-habit">
                  {habit && (
                    <>
                      <h2 className="mt-label mt-c-okay">Habit</h2>
                      <p>{habit}</p>
                    </>
                  )}
                </div>
                <button ref={nextBtn} type="submit" className="mt-btn mt-btn-primary mt-btn-big">
                  Next sample <kbd>Enter</kbd>
                </button>
              </div>
            </>
          )}
        </form>
      </section>
    </main>
  );
}
