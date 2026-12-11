import { useEffect, useState } from 'react';
import SampleCanvas from './SampleCanvas';
import type { SampleView } from '../sampler';
import { staleNotice } from '../uiLogic';

export type Highlight = number | 'clasts' | null;

type Props = {
  sample: SampleView | null;
  phone: boolean;
  highlight: Highlight;
  /** Mineral indices to paint for the highlight (clasts expand to several). */
  shown: number | number[] | null;
  spots: { x: number; y: number }[];
  /** Mineral to mark with the locator ring before a check, or null for no ring. */
  located: number | null;
  checked: boolean;
  hasClasts: boolean;
  setHighlight: (h: Highlight) => void;
  /** The highlighted mineral's numbers, after a check. */
  readout: { actual: number; guess: number } | null;
  /** This sample's flag: null when not flagged, otherwise its note ('' for none). */
  flag: string | null;
  toggleFlag: () => void;
  setFlagNote: (note: string) => void;
  className?: string;
};

export default function Stage(props: Props) {
  const { sample, phone, highlight, shown, spots, located, checked, hasClasts, setHighlight, readout, className = '' } = props;
  const spot = located !== null ? (spots[located] ?? null) : null;
  const letter = located !== null ? (sample?.minerals[located]?.letter ?? '') : '';
  const stale = sample ? staleNotice(sample.stale, sample.version) : null;
  const hiName = highlight === 'clasts' ? 'All clasts' : highlight !== null ? (sample?.minerals[highlight]?.name ?? '') : '';
  // "All clasts cover", "Pores cover", "Mineral C covers".
  const plural = highlight === 'clasts' || (highlight !== null && sample?.minerals[highlight]?.kind === 'void');
  return (
    <section className={`mt-stagebox ${className}`} aria-label="Rock sample">
      <div className="mt-stage-fit">
        {sample ? (
          <div className="mt-square">
            <SampleCanvas
              pixels={sample.pixels}
              label={sample.label}
              size={sample.size}
              highlight={shown}
              ariaLabel={
                highlight === null
                  ? 'Generated rock sample'
                  : highlight === 'clasts'
                    ? 'Rock sample with all clasts highlighted'
                    : `Rock sample with ${sample.minerals[highlight].name} highlighted`
              }
            />
            {!checked && spot && (
              <div className={`mt-locator ${spot.x > 0.78 ? 'is-flip' : ''}`} style={{ left: `${spot.x * 100}%`, top: `${spot.y * 100}%` }} aria-hidden="true">
                <span className="mt-locator-ring" />
                <span className="mt-locator-tag">{phone ? letter : `${letter} is here`}</span>
              </div>
            )}
          </div>
        ) : (
          <div className="mt-loading">Cutting a sample…</div>
        )}
      </div>

      {/* Before the check only: afterwards the readout takes this corner. */}
      {stale && !checked && (
        <p className="mt-stale" role="status">
          {stale}
        </p>
      )}

      {checked && readout && highlight !== null && (
        <div className="mt-readout">
          <p className="mt-readout-name">
            <span className="mt-readout-dot" aria-hidden="true" />
            {phone ? (highlight === 'clasts' ? 'Clasts' : hiName) : `${hiName} ${plural ? 'cover' : 'covers'}`}
          </p>
          <p className="mt-readout-value mt-mono">{readout.actual.toFixed(1)}%</p>
          <p className="mt-readout-said">
            {phone ? 'you said' : 'You said'} <b className="mt-mono">{readout.guess.toFixed(1)}</b>
          </p>
        </div>
      )}

      {checked && !phone && sample && (
        <div className="mt-switcher" role="group" aria-label="Highlight in the sample">
          <button type="button" aria-pressed={highlight === null} onClick={() => setHighlight(null)}>
            Full
          </button>
          {sample.minerals.map((m, i) =>
            // A row that is switched off has no button here: its unscored line on the sheet highlights it.
            m.scored ? (
              <button
                key={i}
                type="button"
                className="is-letter"
                aria-pressed={highlight === i}
                aria-label={m.name}
                onClick={() => setHighlight(highlight === i ? null : i)}
              >
                {m.letter}
              </button>
            ) : null,
          )}
          {hasClasts && (
            <button type="button" aria-pressed={highlight === 'clasts'} onClick={() => setHighlight(highlight === 'clasts' ? null : 'clasts')}>
              Clasts
            </button>
          )}
        </div>
      )}

      {sample && <SampleTools id={sample.id} phone={phone} flag={props.flag} toggleFlag={props.toggleFlag} setFlagNote={props.setFlagNote} />}
    </section>
  );
}

/** The sample ID (tap to copy) and the flag for samples that look wrong, with an optional note. */
function SampleTools({ id, phone, flag, toggleFlag, setFlagNote }: { id: string; phone: boolean } & Pick<Props, 'flag' | 'toggleFlag' | 'setFlagNote'>) {
  const [copied, setCopied] = useState(false);
  const [draft, setDraft] = useState(flag ?? '');
  useEffect(() => setDraft(flag ?? ''), [id, flag]);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(t);
  }, [copied]);
  const copy = () =>
    navigator.clipboard?.writeText(id).then(
      () => setCopied(true),
      () => {},
    );
  const flagged = flag !== null;
  return (
    <div className="mt-tools">
      {flagged && (
        <input
          className="mt-flag-note"
          value={draft}
          maxLength={120}
          placeholder="What looks wrong? (optional)"
          aria-label="Flag note"
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => setFlagNote(draft)}
          onKeyDown={(e) => {
            // Keys typed here are not answers: keep them from the game's shortcuts.
            e.stopPropagation();
            if (e.key === 'Enter') e.currentTarget.blur();
          }}
        />
      )}
      <div className="mt-tools-row">
        <button
          type="button"
          className={`mt-flag ${flagged ? 'is-on' : ''}`}
          aria-pressed={flagged}
          title="Flag this sample if it looks wrong. The Logbook lists your flags."
          onClick={toggleFlag}
        >
          <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
            <path
              d="M3.5 14.5V2.5M3.5 3h8.5l-2 3 2 3H3.5"
              fill={flagged ? 'currentColor' : 'none'}
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
          </svg>
          {flagged ? 'Flagged' : 'Flag'}
        </button>
        <button type="button" className="mt-sample-id mt-mono" title="Copy the sample ID. Replay it with ?sample=…" onClick={copy}>
          <span aria-live="polite">{copied ? 'Copied' : phone ? id : `Sample ${id}`}</span>
        </button>
      </div>
    </div>
  );
}
