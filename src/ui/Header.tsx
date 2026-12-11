import { useState } from 'react';
import SetupPanel, { RockThumb } from './SetupPanel';
import SourcesButton from './Sources';
import { ALL_TYPES, poolOf, presetByKey, setupSummary, type Setup } from '../setup';

/** Rocky, waving: five limbs and three-fingered hands behind a faceted rock carapace. */
export function Logo({ size }: { size: number }) {
  return (
    <a className="mt-logo" href="./" title="Mineral Estimator" aria-label="Mineral Estimator home">
      <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden="true">
        <g fill="none" stroke="var(--logo-a)" strokeLinecap="round" strokeLinejoin="round">
          <path d="M11 15 5.4 14.4 4.6 8.2M21 13.5l5.6-1.9.8-6M11.5 18l-5 4-.5 6M20.5 18l5 4 .5 6M16.4 20v8" strokeWidth="3.6" />
          <path d="M4.6 8.2 2.5 5.3M4.6 8.2 4.3 4.6M4.6 8.2 6.5 5M27.4 5.6 25.7 2.5M27.4 5.6l.5-3.6M27.4 5.6l2.4-2.7" strokeWidth="1.8" />
        </g>
        <g strokeWidth="1.2" strokeLinejoin="round">
          <path d="M9.5 10.5 21.5 9.5 25 16.2 16.7 23.5 7.1 17.8z" fill="var(--logo-b)" stroke="var(--logo-b)" />
          <path d="M21.5 9.5 25 16.2 16.7 23.5 18.1 14.8z" fill="var(--logo-d)" stroke="var(--logo-d)" />
          <path d="M9.5 10.5 21.5 9.5 18.1 14.8 7.1 17.8z" fill="var(--logo-c)" stroke="var(--logo-c)" />
        </g>
      </svg>
    </a>
  );
}

export function BarsIcon() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
      <path d="M2.75 13.25v-3M6.25 13.25v-6M9.75 13.25v-4M13.25 13.25v-9.5" />
    </svg>
  );
}

export function ArrowIcon({ size = 20 }: { size?: number }) {
  return (
    <svg viewBox="0 0 20 20" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3.5 10h13M11.5 5l5 5-5 5" />
    </svg>
  );
}

function ChevronDown() {
  return (
    <svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m3 4.5 3 3 3-3" />
    </svg>
  );
}

/** Opens the sample setup: the challenge dials and the geology. */
function SetupTrigger({ setup, applySetup, weakTrace, phone }: Omit<Props, 'logbook' | 'toggleLogbook'> & { phone: boolean }) {
  const [open, setOpen] = useState(false);
  const [btn, setBtn] = useState<HTMLButtonElement | null>(null);
  const preset = presetByKey(setup.preset);
  // The picture: the first rock the setup can serve.
  const rock = poolOf(setup)[0] ?? ALL_TYPES[0];
  const summary = setupSummary(setup);
  return (
    <>
      <button
        ref={setBtn}
        type="button"
        className="mt-setup-btn"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`Sample setup: ${summary}`}
        title={summary}
        onClick={() => setOpen(!open)}
      >
        <RockThumb rock={rock} w={600} h={200} className="mt-setup-btn-img" />
        <b>{preset ? preset.short : 'Custom'}</b>
        {!phone && <span className="mt-setup-btn-sub">· {summary.slice(summary.indexOf('·') + 2)}</span>}
        <ChevronDown />
      </button>
      {open && (
        <SetupPanel
          phone={phone}
          setup={setup}
          weakTrace={weakTrace}
          anchor={btn}
          close={() => setOpen(false)}
          apply={(s) => {
            setOpen(false);
            applySetup(s);
          }}
        />
      )}
    </>
  );
}

type Props = {
  setup: Setup;
  /** Starts a fresh sample with the new setup. */
  applySetup: (setup: Setup) => void;
  /** The Logbook flags phases under 5% as a weak spot. */
  weakTrace: boolean;
  logbook: boolean;
  toggleLogbook: () => void;
};

/** Desktop header: brand, sample setup, Sources, Logbook. */
export default function Header({ setup, applySetup, weakTrace, logbook, toggleLogbook }: Props) {
  return (
    <header className="mt-head">
      <div className="mt-head-left">
        <Logo size={28} />
        <span className="mt-wordmark">Mineral Estimator</span>
        <span className="mt-head-level">
          <SetupTrigger setup={setup} applySetup={applySetup} weakTrace={weakTrace} phone={false} />
        </span>
      </div>
      <div className="mt-head-right">
        <SourcesButton phone={false} />
        <button type="button" className="mt-logbook-btn" aria-pressed={logbook} onClick={toggleLogbook}>
          <BarsIcon />
          Logbook
        </button>
      </div>
    </header>
  );
}

/** Phone top bar: brand on the left, sample setup, Sources and the Logbook icon on the right. */
export function PhoneTop({ setup, applySetup, weakTrace, logbook, toggleLogbook }: Props) {
  return (
    <header className="mt-ptop">
      <div className="mt-ptop-brand">
        <Logo size={24} />
        <span className="mt-wordmark">Mineral Estimator</span>
      </div>
      <div className="mt-ptop-right">
        <SetupTrigger setup={setup} applySetup={applySetup} weakTrace={weakTrace} phone />
        <SourcesButton phone />
        <button type="button" className="mt-icon-btn" aria-label="Logbook" aria-pressed={logbook} onClick={toggleLogbook}>
          <BarsIcon />
        </button>
      </div>
    </header>
  );
}
