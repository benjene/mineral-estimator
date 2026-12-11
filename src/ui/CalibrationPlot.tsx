import { scoreRow, tolerance, type ScoreMode } from '../scoring';

type Props = {
  history: [number, number][];
  mode: ScoreMode;
  /** Spoken label: the headline. */
  label: string;
};

const LO = Math.log10(0.5);
const SPAN = 2 - LO;
const clamp = (v: number) => Math.min(100, Math.max(0.5, v));
const px = (v: number) => ((Math.log10(clamp(v)) - LO) / SPAN) * 520;
const py = (v: number) => 400 - ((Math.log10(clamp(v)) - LO) / SPAN) * 400;
const TICKS = [1, 5, 25, 100];

/** Polygon around the diagonal for the good or okay tolerance band from `tolerance(a, mode)`. */
function bandPoints(which: 'good' | 'okay', mode: ScoreMode) {
  const as = Array.from({ length: 80 }, (_, i) => 10 ** (LO + (SPAN * i) / 79));
  const upper = as.map((a) => `${px(a).toFixed(1)},${py(a + tolerance(a, mode)[which]).toFixed(1)}`);
  const lower = as.map((a) => `${px(a).toFixed(1)},${py(a - tolerance(a, mode)[which]).toFixed(1)}`).reverse();
  return [...upper, ...lower].join(' ');
}

/** Guess against actual on log axes; the diagonal is a perfect guess. */
export default function CalibrationPlot({ history, mode, label }: Props) {
  const enough = history.length >= 3;
  return (
    <svg className="mt-plot" viewBox="-44 -24 580 452" role="img" aria-label={label}>
      <rect x="0" y="0" width="520" height="400" className="mt-plot-frame" />
      <g className="mt-plot-light">
        <line x1={px(1)} x2={px(1)} y1="0" y2="400" />
        {[1, 5, 25].map((v) => (
          <line key={v} x1="0" x2="520" y1={py(v)} y2={py(v)} />
        ))}
      </g>
      <g className="mt-plot-zone">
        {[5, 25].map((v) => (
          <line key={v} x1={px(v)} x2={px(v)} y1="0" y2="400" />
        ))}
      </g>
      <g clipPath="url(#mt-plot-clip)">
        <polygon points={bandPoints('okay', mode)} className="mt-plot-okay" />
        <polygon points={bandPoints('good', mode)} className="mt-plot-good" />
        <line x1="0" y1="400" x2="520" y2="0" className="mt-plot-diag" />
        {enough &&
          history.map(([actual, guess], i) => (
            <circle key={i} cx={px(actual)} cy={py(guess)} r="4" className={`mt-plot-dot v-${scoreRow(guess, actual, mode).verdict}`} />
          ))}
      </g>
      <clipPath id="mt-plot-clip">
        <rect x="0" y="0" width="520" height="400" />
      </clipPath>
      <g className="mt-plot-text">
        {TICKS.map((v) => (
          <text key={`x${v}`} x={px(v)} y="418" textAnchor={v === 100 ? 'end' : 'middle'}>
            {v}
          </text>
        ))}
        {TICKS.map((v) => (
          <text key={`y${v}`} x="-10" y={py(v) + 4} textAnchor="end">
            {v}
          </text>
        ))}
        <text x="0" y="-10">
          your guess, %
        </text>
        <text x="490" y="418" textAnchor="end">
          actual, %
        </text>
        {!enough && (
          <text x="260" y="200" textAnchor="middle" className="mt-plot-empty">
            Play a few samples to see your calibration.
          </text>
        )}
      </g>
    </svg>
  );
}
