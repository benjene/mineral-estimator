import { tolerance, type ScoreMode, type Verdict } from '../scoring';
import { trackBand, trackPos } from '../uiLogic';

type Props = {
  guess: number;
  actual: number;
  mode: ScoreMode;
  verdict: Verdict;
  /** False for the clasts row: no bands, hollow dot. */
  scored?: boolean;
};

const band = ([l, r]: [number, number]) => ({ left: `${l}%`, width: `${r - l}%` });

/** One result on a shared scale: actual in the middle, half or less at the left, double or more at the right. */
export default function ErrorTrack({ guess, actual, mode, verdict, scored = true }: Props) {
  const tol = tolerance(actual, mode);
  return (
    <div className="mt-track" role="img" aria-label={`Guessed ${guess.toFixed(1)}, actual ${actual.toFixed(1)}${scored ? `, ${verdict}` : ''}`}>
      <span className="mt-track-base" />
      {scored && (
        <>
          <span className="mt-track-band is-okay" style={band(trackBand(actual, tol.okay))} />
          <span className="mt-track-band is-good" style={band(trackBand(actual, tol.good))} />
        </>
      )}
      <span className="mt-track-actual" />
      <span className={`mt-track-dot ${scored ? `v-${verdict}` : 'is-unscored'}`} style={{ left: `${trackPos(guess, actual)}%` }} />
    </div>
  );
}
