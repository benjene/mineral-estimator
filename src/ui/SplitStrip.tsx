import { splitLayout } from '../uiLogic';

const fmt = (v: number) => v.toFixed(1);

export function isLight(hex: string): boolean {
  const n = parseInt(hex.slice(1), 16);
  return 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 150;
}

type Props = {
  /** Parsed estimates; empty and invalid count as 0. */
  values: number[];
  colors: string[];
  /** Row name and letter per mineral, from the sample. */
  minerals: { name: string; letter: string }[];
  /** Phone version: 8 px, no letters, header or scale. */
  thin?: boolean;
  /** Raw inputs, to spot the one mineral still empty (shown as "F ?"). */
  empty?: boolean[];
};

/** The estimates as one stacked bar, with what is left or how far over 100 they go. */
export default function SplitStrip({ values, colors, minerals, thin, empty }: Props) {
  const L = splitLayout(values);
  const under = L.total < 100 - 1e-9;
  const isOver = L.over > 0;
  const segs = values.map((v, i) => ({ v, i })).filter((s) => s.v > 0);
  const emptyIdx = empty ? empty.flatMap((e, i) => (e ? [i] : [])) : [];
  const status = L.total === 0 ? null : under ? (
    <b className="mt-c-okay">{fmt(L.remaining)} left</b>
  ) : isOver ? (
    <b className="mt-c-trash">{fmt(L.over)} over</b>
  ) : (
    <b className="mt-c-good">adds up</b>
  );

  const bar = (
    <div className="mt-split-bar" aria-hidden="true">
      {segs.map(({ v, i }, k) => {
        const w = L.widths[i];
        return (
          <span
            key={i}
            className={`mt-split-seg ${w < 8 ? 'is-narrow' : ''} ${k === segs.length - 1 && !under ? 'is-last' : ''}`}
            style={{ width: `${w}%`, background: colors[i], color: isLight(colors[i]) ? '#18211e' : '#ffffff' }}
            title={thin ? undefined : `${minerals[i]?.name}: ${fmt(v)}`}
          >
            {!thin && w >= 4 && minerals[i]?.letter}
          </span>
        );
      })}
      {under && (
        <span className="mt-split-slot">{!thin && emptyIdx.length === 1 && `${minerals[emptyIdx[0]]?.letter} ?`}</span>
      )}
      {isOver && (
        <>
          <span className="mt-split-hatch" style={{ left: `${L.marker}%` }} />
          <span className="mt-split-marker" style={{ left: `${L.marker}%` }} />
        </>
      )}
    </div>
  );

  if (thin) return <div className="mt-split is-thin">{bar}</div>;

  const ticks = [0, 25, 50, 75, 100];
  return (
    <div className="mt-split">
      <div className="mt-split-head">
        <h2 className="mt-label">Your split</h2>
        <span className="mt-mono mt-split-sum" aria-live="polite">
          <b>{fmt(L.total)}</b>
          <span className="mt-muted"> of 100{status && ' · '}</span>
          {status}
        </span>
      </div>
      {bar}
      <div className="mt-split-scale mt-mono" aria-hidden="true">
        {ticks.map((t) => (
          <span
            key={t}
            className={isOver && t === 100 ? 'is-marker' : ''}
            style={{ left: `${(t / L.domain) * 100}%`, transform: t === 0 ? 'none' : t === 100 && !isOver ? 'translateX(-100%)' : 'translateX(-50%)' }}
          >
            {t}
          </span>
        ))}
        {isOver && L.over >= 4 && (
          <span className="mt-c-trash is-end" style={{ left: '100%', transform: 'translateX(-100%)' }}>
            {Math.round(L.total * 10) / 10}
          </span>
        )}
      </div>
    </div>
  );
}
