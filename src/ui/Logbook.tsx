import { useEffect, useState } from 'react';
import CalibrationPlot from './CalibrationPlot';
import { SCORE_MODES, SCORE_MODE_INFO, type ScoreMode } from '../scoring';
import { biasMessage, biasSummary, flagDate, flagsText, SIZE_CLASSES, type Flag, type Progress, type SizeClass } from '../stats';
import { worstHabit } from '../uiLogic';

const SIZE_WORD: Record<SizeClass, string> = { trace: 'small', minor: 'mid-sized', major: 'big' };
const VERDICTS = [
  { key: 'good', word: 'Good' },
  { key: 'okay', word: 'Okay' },
  { key: 'trash', word: 'Trash' },
] as const;

type Props = {
  progress: Progress;
  phone: boolean;
  setMode: (m: ScoreMode) => void;
  reset: () => void;
  resetArmed: boolean;
  removeFlag: (id: string) => void;
};

export function headline(p: Progress) {
  const w = worstHabit(p.bias);
  if (w) return `You ${w.summary.direction === 'over' ? 'overshoot' : 'undershoot'} the ${SIZE_WORD[w.key]} ones`;
  return SIZE_CLASSES.some((c) => biasSummary(p.bias[c.key]).enough) ? 'Your eye is well calibrated' : 'Not enough estimates yet';
}

export default function Logbook({ progress, phone, setMode, reset, resetArmed, removeFlag }: Props) {
  const { totals, mode } = progress;
  const estimates = totals.good + totals.okay + totals.trash;
  const pct = (v: number) => (estimates ? Math.round((v / estimates) * 100) : 0);
  const head = headline(progress);

  const title = (
    <div className="mt-lb-title">
      <h1>Logbook</h1>
      <p>{progress.samples ? `${progress.samples} samples and ${estimates} estimates so far.` : 'No samples yet.'}</p>
    </div>
  );


  const all = (
    <section className="mt-lb-all" aria-label="All estimates">
      <h2 className="mt-label">All estimates</h2>
      {estimates > 0 && (
        <div className="mt-lb-stack" aria-hidden="true">
          {VERDICTS.map((v) => (totals[v.key] > 0 ? <span key={v.key} className={`v-${v.key}`} style={{ flexGrow: totals[v.key] }} /> : null))}
        </div>
      )}
      <div className="mt-lb-legend">
        {VERDICTS.map((v) => (
          <span key={v.key}>
            <b className={`mt-c-${v.key}`}>{v.word}</b> <b className="mt-mono">{totals[v.key]}</b> <span className="mt-mono mt-muted">{pct(totals[v.key])}%</span>
          </span>
        ))}
      </div>
    </section>
  );

  const flags = <Flags flags={progress.flags} remove={removeFlag} />;

  const modeInfo = SCORE_MODE_INFO[mode];

  const settings = (
    <section className="mt-lb-settings" aria-label="Settings">
      <div className="mt-lb-mode">
        <div className="mt-lb-mode-row">
          <span className="mt-muted" id="mt-mode-label">
            Scoring tolerance
          </span>
          <span className="mt-segctl" role="radiogroup" aria-labelledby="mt-mode-label">
            {SCORE_MODES.map((m) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={mode === m}
                tabIndex={mode === m ? 0 : -1}
                onClick={() => setMode(m)}
                onKeyDown={(e) => {
                  const idx = SCORE_MODES.indexOf(m);
                  const next =
                    e.key === 'ArrowRight' || e.key === 'ArrowDown'
                      ? SCORE_MODES[(idx + 1) % SCORE_MODES.length]
                      : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
                        ? SCORE_MODES[(idx + SCORE_MODES.length - 1) % SCORE_MODES.length]
                        : e.key === 'Home'
                          ? SCORE_MODES[0]
                          : e.key === 'End'
                            ? SCORE_MODES[SCORE_MODES.length - 1]
                            : null;
                  if (!next) return;
                  e.preventDefault();
                  setMode(next);
                  (e.currentTarget.parentElement?.querySelector(`[data-mode="${next}"]`) as HTMLElement | null)?.focus();
                }}
                data-mode={m}
              >
                {SCORE_MODE_INFO[m].label}
              </button>
            ))}
          </span>
        </div>
        <p className="mt-lb-mode-note">{modeInfo.note} Applies from the next check.</p>
      </div>
      <button type="button" className={`mt-reset ${resetArmed ? 'is-armed' : ''}`} onClick={reset}>
        {resetArmed ? 'Click again to erase all progress' : 'Reset progress'}
      </button>
    </section>
  );

  const calibration = (
    <section className="mt-calib" aria-label="Calibration">
      <h2 className="mt-label">Calibration</h2>
      <p className="mt-calib-head">{head}</p>
      <p className="mt-calib-sub">Each dot is one estimate, placed by the real amount and your guess. A dot on the line was exact.</p>
      <div className="mt-calib-body">
        <div className="mt-calib-plot">
          <CalibrationPlot history={progress.history} mode={mode} label={head} />
          <div className="mt-calib-figs">
            {SIZE_CLASSES.map((c) => {
              const s = biasSummary(progress.bias[c.key]);
              const tone = !s.enough ? 'mt-muted' : s.direction === 'close' ? 'mt-c-good' : s.factor >= 1.25 || s.factor <= 0.8 ? 'mt-c-trash' : 'mt-c-okay';
              return (
                <div key={c.key} className="mt-calib-fig">
                  <h3 className="mt-label mt-muted">{c.label}</h3>
                  <p className={`mt-calib-factor mt-mono ${tone}`}>{s.enough ? `${s.factor.toFixed(2)}×` : '—'}</p>
                  <p className="mt-calib-msg">{biasMessage(s)}</p>
                </div>
              );
            })}
          </div>
        </div>
        <ul className="mt-calib-key">
          <li>
            <b>Above the line</b>
            <span className="mt-muted">you guessed too much.</span>
          </li>
          <li>
            <b>Below the line</b>
            <span className="mt-muted">you guessed too little.</span>
          </li>
          <li className="mt-calib-swatches">
            <span>
              <i className="is-good" aria-hidden="true" />
              {modeInfo.goodLegend}
            </span>
            <span>
              <i className="is-okay" aria-hidden="true" />
              {modeInfo.okayLegend}
            </span>
          </li>
        </ul>
      </div>
    </section>
  );

  if (phone)
    return (
      <main className="mt-logbook is-phone">
        {title}
        {all}
        {calibration}
        {flags}
        {settings}
      </main>
    );
  return (
    <main className="mt-logbook">
      <div className="mt-lb-left">
        {title}
        {all}
        {flags}
        {settings}
      </div>
      {calibration}
    </main>
  );
}

/** Samples the player flagged as looking wrong: each reopens the sample; "Copy all" gives a list to send. */
function Flags({ flags, remove }: { flags: Flag[]; remove: (id: string) => void }) {
  const [said, setSaid] = useState<string | null>(null);
  useEffect(() => {
    if (!said) return;
    const t = setTimeout(() => setSaid(null), 2000);
    return () => clearTimeout(t);
  }, [said]);
  const text = flagsText(flags);
  const copy = () =>
    navigator.clipboard?.writeText(text).then(
      () => setSaid('Copied'),
      () => setSaid('Could not copy'),
    );
  const share = typeof navigator.share === 'function' ? () => navigator.share({ title: 'Flagged samples', text }).catch(() => {}) : null;
  return (
    <section className="mt-lb-flags" aria-label="Flagged samples">
      <div className="mt-lb-rule">
        <h2 className="mt-label">Flagged samples</h2>
        {flags.length > 0 && (
          <span className="mt-lb-flag-actions">
            <span aria-live="polite">{said}</span>
            <button type="button" className="mt-reset" onClick={copy}>
              Copy all
            </button>
            {share && (
              <button type="button" className="mt-reset" onClick={share}>
                Share
              </button>
            )}
          </span>
        )}
      </div>
      {flags.length === 0 ? (
        <p className="mt-lb-flags-empty mt-muted">None yet. Tap Flag on a sample that looks wrong; the list to send is kept here.</p>
      ) : (
        <ul className="mt-lb-flaglist">
          {flags
            .slice()
            .reverse()
            .map((f) => (
              <li key={f.id}>
                <a className="mt-mono" href={`${location.pathname}?sample=${encodeURIComponent(f.id)}`}>
                  {f.id}
                </a>
                <span className="mt-mono mt-muted">{flagDate(f)}</span>
                <span className="mt-lb-flag-note">{f.note}</span>
                <button type="button" className="mt-reset" aria-label={`Remove flag ${f.id}`} onClick={() => remove(f.id)}>
                  Remove
                </button>
              </li>
            ))}
        </ul>
      )}
    </section>
  );
}
