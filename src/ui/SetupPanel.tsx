import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ArrowIcon } from './Header';
import { requestThumb, type Thumb } from '../sampler';
import {
  ALL_TYPES,
  challengeLine,
  CLASSES,
  cleanSetup,
  excludedBecause,
  fromPreset,
  LITHOLOGIES,
  LITHOLOGY_IDS,
  LOOKALIKE_SETS,
  MAX_PHASES,
  MIN_PHASES,
  mineralInfo,
  MINERAL_CLASSES,
  MINERALS,
  OVERPRINTS,
  phasesText,
  poolOf,
  PRESETS,
  ROCK_TYPES,
  ROW_SWITCHES,
  rowsOf,
  type AbundanceMode,
  type ColorMode,
  type Features,
  type LookalikeMode,
  type PinMode,
  type RockType,
  type RowOptions,
  type Setup,
} from '../setup';

// ---- Thumbnails -----------------------------------------------------------------------------

// Thumbnails are fixed example rocks, so each is generated once per page load.
const thumbs = new Map<string, Promise<Thumb>>();
function thumb(rock: RockType, w: number, h: number) {
  const key = `${rock}:${w}x${h}`;
  if (!thumbs.has(key)) thumbs.set(key, requestThumb(rock, w, h));
  return thumbs.get(key)!;
}

/** The middle of an example rock of one texture. `lazy`: drawn only once it scrolls into view. */
export function RockThumb({ rock, w, h, className = '', lazy = false }: { rock: RockType; w: number; h: number; className?: string; lazy?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [seen, setSeen] = useState(!lazy || typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    if (seen || !ref.current) return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        setSeen(true);
        io.disconnect();
      }
    });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [seen]);
  useEffect(() => {
    if (!seen) return;
    let live = true;
    thumb(rock, w, h).then((t) => {
      const ctx = ref.current?.getContext('2d');
      if (!live || !ctx) return;
      ctx.putImageData(new ImageData(new Uint8ClampedArray(t.pixels), t.w, t.h), 0, 0);
      ref.current?.classList.add('is-ready');
    });
    return () => {
      live = false;
    };
  }, [seen, rock, w, h]);
  return <canvas ref={ref} width={w} height={h} className={`mt-thumb ${className}`} aria-hidden="true" />;
}

// ---- Small parts ----------------------------------------------------------------------------

function Tick({ state }: { state: boolean | 'mixed' }) {
  return (
    <span className={`mt-tick ${state ? 'is-on' : ''}`} aria-hidden="true">
      {state === 'mixed' ? (
        <svg viewBox="0 0 12 12" width="12" height="12">
          <path d="M3 6h6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      ) : state ? (
        <svg viewBox="0 0 12 12" width="12" height="12" fill="none">
          <path d="m2.75 6.25 2.25 2.25 4.25-4.75" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ) : null}
    </span>
  );
}

export function CloseIcon() {
  return (
    <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true">
      <path d="m5 5 10 10M15 5 5 15" />
    </svg>
  );
}

function SearchIcon() {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
      <circle cx="7" cy="7" r="4.5" />
      <path d="m10.5 10.5 3 3" />
    </svg>
  );
}

/** A segmented radio group. */
function Seg<T extends string>({ label, value, options, onChange, className = '' }: { label: string; value: T; options: { key: T; label: string }[]; onChange: (v: T) => void; className?: string }) {
  return (
    <span className={`mt-segctl mt-sb-seg ${className}`} role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.key} type="button" role="radio" aria-checked={value === o.key} onClick={() => onChange(o.key)}>
          {o.label}
        </button>
      ))}
    </span>
  );
}

/** A labelled section of the challenge pane, with an optional readout or tag on the right. */
function Dial({ id, title, aside, children }: { id: string; title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-sb-dial" aria-labelledby={id}>
      <div className="mt-sb-dial-head">
        <h3 className="mt-label" id={id}>
          {title}
        </h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

/**
 * Phases per sample: a range slider with two thumbs over the stops 2..8. The thumbs may meet
 * for an exact count. Drag either thumb, click a stop to move the nearer thumb there, or use
 * the arrow keys on a focused thumb.
 */
export function PhaseSlider({ value, onChange }: { value: [number, number]; onChange: (v: [number, number]) => void }) {
  const track = useRef<HTMLDivElement>(null);
  const drag = useRef<0 | 1 | 'either' | null>(null);
  const [lo, hi] = value;
  const stops = Array.from({ length: MAX_PHASES - MIN_PHASES + 1 }, (_, i) => MIN_PHASES + i);
  const pos = (v: number) => ((v - MIN_PHASES) / (MAX_PHASES - MIN_PHASES)) * 100;
  const valueAt = (x: number) => {
    const r = track.current!.getBoundingClientRect();
    const f = Math.min(1, Math.max(0, (x - r.left) / r.width));
    return Math.round(MIN_PHASES + f * (MAX_PHASES - MIN_PHASES));
  };
  const set = (which: 0 | 1, v: number) => onChange(which === 0 ? [Math.min(v, hi), hi] : [lo, Math.max(v, lo)]);
  // The nearer thumb; with both on one stop, the side the pointer goes decides.
  const nearer = (v: number): 0 | 1 | 'either' => (v < lo ? 0 : v > hi ? 1 : lo === hi ? 'either' : v - lo <= hi - v ? 0 : 1);
  const moveTo = (v: number) => {
    let which = drag.current;
    if (which === 'either') {
      if (v === lo) return;
      which = drag.current = v < lo ? 0 : 1;
    }
    if (which !== null) set(which, v);
  };

  const down = (e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    const v = valueAt(e.clientX);
    drag.current = nearer(v);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    moveTo(v);
    e.preventDefault();
  };
  const move = (e: ReactPointerEvent) => {
    if (drag.current !== null) moveTo(valueAt(e.clientX));
  };
  const up = () => (drag.current = null);

  const key = (which: 0 | 1) => (e: ReactKeyboardEvent) => {
    const v = which === 0 ? lo : hi;
    const to =
      e.key === 'ArrowLeft' || e.key === 'ArrowDown'
        ? v - 1
        : e.key === 'ArrowRight' || e.key === 'ArrowUp'
          ? v + 1
          : e.key === 'Home'
            ? which === 0
              ? MIN_PHASES
              : lo
            : e.key === 'End'
              ? which === 0
                ? hi
                : MAX_PHASES
              : null;
    if (to === null) return;
    e.preventDefault();
    // A thumb stops where the other one is: the range never turns round.
    set(which, Math.min(which === 0 ? hi : MAX_PHASES, Math.max(which === 1 ? lo : MIN_PHASES, to)));
  };

  const thumbEl = (which: 0 | 1) => {
    const v = which === 0 ? lo : hi;
    return (
      <span
        role="slider"
        tabIndex={0}
        className={`mt-sb-thumb ${which === 1 ? 'is-hi' : ''}`}
        style={{ left: `${pos(v)}%` }}
        aria-label={which === 0 ? 'Fewest phases' : 'Most phases'}
        aria-valuemin={which === 0 ? MIN_PHASES : lo}
        aria-valuemax={which === 0 ? hi : MAX_PHASES}
        aria-valuenow={v}
        aria-valuetext={`${v} phases`}
        onKeyDown={key(which)}
      />
    );
  };

  return (
    <div className="mt-sb-range">
      <div ref={track} className="mt-sb-range-track" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <span className="mt-sb-range-rail" />
        <span className="mt-sb-range-fill" style={{ left: `${pos(lo)}%`, width: `${pos(hi) - pos(lo)}%` }} />
        {stops.map((s) => (
          <span key={s} className={`mt-sb-range-dot ${s >= lo && s <= hi ? 'is-in' : ''}`} style={{ left: `${pos(s)}%` }} />
        ))}
        {thumbEl(0)}
        {thumbEl(1)}
      </div>
      <div className="mt-sb-range-stops" aria-hidden="true">
        {stops.map((s) => (
          <button
            key={s}
            type="button"
            tabIndex={-1}
            className={`mt-mono ${s >= lo && s <= hi ? 'is-in' : ''}`}
            style={{ left: `${pos(s)}%` }}
            onClick={() => {
              const n = nearer(s);
              set(n === 'either' ? (s < lo ? 0 : 1) : n, s);
            }}
          >
            {s}
          </button>
        ))}
      </div>
    </div>
  );
}

// ---- The panel ------------------------------------------------------------------------------

type Tab = 'textures' | 'lithologies' | 'minerals';

/** In the panel every list is explicit: all ticked is all, none ticked is none. */
const toDraft = (s: Setup): Setup => ({
  ...structuredClone(s),
  textures: s.textures.length ? s.textures.slice() : ALL_TYPES.slice(),
  lithologies: s.lithologies.length ? s.lithologies.slice() : [...LITHOLOGY_IDS],
});
const fromDraft = (d: Setup): Setup =>
  cleanSetup({
    ...d,
    textures: d.textures.length === ALL_TYPES.length ? [] : d.textures,
    lithologies: d.lithologies.length === LITHOLOGY_IDS.length ? [] : d.lithologies,
  });
const draftPool = (d: Setup) => (!d.textures.length || (d.colorMode !== 'blind' && !d.lithologies.length) ? [] : poolOf(fromDraft(d)));

const toggleIn = <T,>(list: T[], items: T[], on: boolean): T[] => (on ? [...new Set([...list, ...items])] : list.filter((x) => !items.includes(x)));
const matches = (q: string, ...text: string[]) => !q || text.some((t) => t.toLowerCase().includes(q.trim().toLowerCase()));

const LOOKALIKES: { key: LookalikeMode; label: string }[] = [
  { key: 'none', label: 'None' },
  { key: 'one', label: '1 pair' },
  { key: 'tight', label: '2+ tight' },
];
const ABUNDANCE: { key: AbundanceMode; label: string }[] = [
  { key: 'balanced', label: 'Balanced' },
  { key: 'traceHeavy', label: 'Trace-heavy (<5%)' },
];
const COLORS: { key: ColorMode; label: string }[] = [
  { key: 'blind', label: 'Blind' },
  { key: 'realistic', label: 'Standard' },
  { key: 'varied', label: 'Natural range' },
];
const FEATURES: { key: keyof Features; name: string; desc: string }[] = [
  { key: 'veinsAndHalos', name: 'Veins & alteration halos', desc: 'Veins that swell and pinch, halos, vein blebs, overprints' },
  { key: 'glints', name: 'Metallic glints', desc: 'Sulfides and oxides catch the light' },
  { key: 'patchy', name: 'Patchy / uneven spread', desc: 'A phase crowds one part of the sample' },
];
const BLIND_TIP = 'Switch to Realistic rocks to filter by lithology or mineral';
const MAX_PINS = 6;

type Props = {
  phone: boolean;
  setup: Setup;
  /** The Logbook flags phases under 5% as a weak spot. */
  weakTrace: boolean;
  /** The trigger, so the desktop popover can sit under it and focus can return to it. */
  anchor: HTMLElement | null;
  apply: (setup: Setup) => void;
  close: () => void;
};

/** Sample setup: the visual-challenge dials and the geology. Changes apply with "New sample". */
export default function SetupPanel({ phone, setup, weakTrace, anchor, apply, close }: Props) {
  const [d, setD] = useState<Setup>(() => toDraft(setup));
  const [tab, setTab] = useState<Tab>('textures');
  const [pane, setPane] = useState<'challenge' | 'geology'>('challenge');
  const [cls, setCls] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [left, setLeft] = useState(16);
  const panel = useRef<HTMLDivElement>(null);

  const blind = d.colorMode === 'blind';
  const shownTab: Tab = blind ? 'textures' : tab;
  const pool = useMemo(() => draftPool(d), [d]);
  const rows = rowsOf(d);
  /** An edit to anything a preset sets makes the setup Custom. */
  const edit = (patch: Partial<Setup> | ((x: Setup) => Partial<Setup>)) => setD((x) => ({ ...x, ...(typeof patch === 'function' ? patch(x) : patch), preset: null }));
  const flipRow = (key: keyof RowOptions) => setD((x) => ({ ...x, rows: { ...rowsOf(x), [key]: !rowsOf(x)[key] } }));

  // Desktop: under the trigger, kept on screen.
  useLayoutEffect(() => {
    if (phone || !anchor) return;
    const place = () => {
      const width = Math.min(940, window.innerWidth - 32);
      setLeft(Math.max(16, Math.min(anchor.getBoundingClientRect().left - 8, window.innerWidth - width - 16)));
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [phone, anchor]);

  useEffect(() => {
    panel.current?.querySelector<HTMLElement>('.mt-sb-preset select')?.focus({ preventScroll: true });
    const body = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = body;
      anchor?.focus({ preventScroll: true });
    };
  }, [anchor]);

  const onKey = (e: ReactKeyboardEvent) => {
    // Keep the game's own keys (Enter for the next sample, digits on the phone) out of the panel.
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === 'Tab') {
      const items = [...(panel.current?.querySelectorAll<HTMLElement>('button:not(:disabled):not([tabindex="-1"]), input:not(:disabled), select:not(:disabled), [role="slider"]') ?? [])];
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last?.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first?.focus();
      }
    }
  };

  const switchTab = (t: Tab) => {
    setTab(t);
    setCls(null);
    setQuery('');
  };

  // ---- Header: title and preset ----

  const preset = (
    <label className="mt-sb-preset">
      <span className={phone ? 'mt-visually-hidden' : 'mt-muted'}>Preset:</span>
      <select
        value={d.preset ?? 'custom'}
        aria-label="Preset"
        onChange={(e) => {
          if (e.target.value !== 'custom') setD(toDraft(fromPreset(e.target.value, d.rows)));
        }}
      >
        {PRESETS.map((p) => (
          <option key={p.key} value={p.key}>
            {phone ? p.short : p.name}
          </option>
        ))}
        <option value="custom" disabled={d.preset !== null}>
          Custom
        </option>
      </select>
    </label>
  );

  // ---- Left pane: the challenge ----

  const [lo, hi] = d.phases;
  const challenge = (
    <div className="mt-sb-left">
      <Dial id="mt-sb-look" title="Lookalikes">
        <Seg label="Lookalikes" value={d.lookalikes} options={LOOKALIKES} onChange={(v) => edit({ lookalikes: v })} />
      </Dial>
      <Dial id="mt-sb-phases" title="Phases per sample" aside={<span className="mt-sb-readout mt-mono">{phasesText(d.phases)}</span>}>
        <PhaseSlider value={d.phases} onChange={(v) => edit({ phases: v })} />
      </Dial>
      <Dial
        id="mt-sb-abund"
        title="Abundance mix"
        aside={
          weakTrace && (
            <span className="mt-sb-weak" title="Your Logbook shows a habit of misjudging phases under 5%">
              Logbook weak spot
            </span>
          )
        }
      >
        <Seg label="Abundance mix" value={d.abundance} options={ABUNDANCE} onChange={(v) => edit({ abundance: v })} />
      </Dial>
      <Dial id="mt-sb-feat" title="Features & overprints">
        <div className="mt-sb-toggles">
          {FEATURES.map((f) => (
            <button
              key={f.key}
              type="button"
              role="switch"
              aria-checked={d.features[f.key]}
              className={`mt-sb-toggle ${d.features[f.key] ? 'is-on' : ''}`}
              onClick={() => edit((x) => ({ features: { ...x.features, [f.key]: !x.features[f.key] } }))}
            >
              <span className="mt-sb-toggle-text">
                <b>{f.name}</b>
                {!phone && <span className="mt-muted">{f.desc}</span>}
              </span>
              <span className="mt-switch" aria-hidden="true" />
            </button>
          ))}
        </div>
      </Dial>
      <Dial id="mt-sb-colors" title="Mineral colors">
        <Seg label="Mineral colors" value={d.colorMode} options={COLORS} onChange={(v) => edit({ colorMode: v })} />
        {blind && <p className="mt-sb-note mt-muted">Minerals get colours with no real identity: lithology and mineral filters are off.</p>}
        {d.colorMode === 'varied' && (
          <p className="mt-sb-note mt-muted">
            Minerals span their real colour range (rose/smoky/green quartz, purple/orange garnet, pinkish plagioclase, amazonite) so you cannot memorize one fixed colour.
          </p>
        )}
      </Dial>
    </div>
  );

  // ---- Right pane: the geology ----

  const texClass = (c: string) => ALL_TYPES.filter((t) => ROCK_TYPES[t].cls === c);
  const shownTextures = ALL_TYPES.filter((t) => (!cls || ROCK_TYPES[t].cls === cls) && matches(query, ROCK_TYPES[t].name, ROCK_TYPES[t].desc, ROCK_TYPES[t].cls));
  const shownLiths = LITHOLOGIES.filter((l) => (!cls || l.cls === cls) && matches(query, l.label, l.cls, ...l.minerals.map((m) => mineralInfo(m)?.name ?? m)));
  // All: the minerals; the rock clasts have a chip of their own.
  const shownMinerals = MINERALS.filter((m) => (cls ? m.cls === cls : m.cls !== 'Clasts') && matches(query, m.name, m.abbr, m.cls));

  const tabs: { key: Tab; label: string; n: number; search: string }[] = [
    { key: 'textures', label: 'Textures', n: ALL_TYPES.length, search: 'Filter textures…' },
    { key: 'lithologies', label: 'Lithologies', n: LITHOLOGIES.length, search: 'Filter lithologies…' },
    { key: 'minerals', label: 'Minerals', n: MINERALS.filter((m) => m.cls !== 'Clasts').length, search: 'Search minerals…' },
  ];
  const tabBar = (
    <div className="mt-sb-tabs" role="tablist" aria-label="Geology">
      {tabs.map((t) => {
        const off = blind && t.key !== 'textures';
        return (
          <button
            key={t.key}
            type="button"
            role="tab"
            id={`mt-sb-tab-${t.key}`}
            aria-selected={shownTab === t.key}
            aria-controls="mt-sb-tabpanel"
            disabled={off}
            title={off ? BLIND_TIP : undefined}
            onClick={() => switchTab(t.key)}
          >
            {t.label} <span className="mt-mono">{t.n}</span>
          </button>
        );
      })}
    </div>
  );
  const search = (
    <label className="mt-sb-search">
      <SearchIcon />
      <input type="search" value={query} placeholder={tabs.find((t) => t.key === shownTab)!.search} aria-label={tabs.find((t) => t.key === shownTab)!.search} onChange={(e) => setQuery(e.target.value)} />
    </label>
  );

  const chip = (key: string | null, label: string) => (
    <button key={key ?? 'all'} type="button" role="radio" aria-checked={cls === key} className="mt-sb-chip" onClick={() => setCls(key)}>
      {label}
    </button>
  );
  const allClear = (items: string[], list: string[], set: (l: string[]) => void) => (
    <span className="mt-sb-allclear">
      <button type="button" className="mt-link" onClick={() => set(toggleIn(list, items, true))}>
        All
      </button>
      <span className="mt-muted" aria-hidden="true">
        ·
      </span>
      <button type="button" className="mt-link" onClick={() => set(toggleIn(list, items, false))}>
        Clear
      </button>
    </span>
  );

  let filters: ReactNode;
  let grid: ReactNode;
  let strip: ReactNode;
  if (shownTab === 'textures') {
    filters = (
      <>
        <span className="mt-sb-chips" role="radiogroup" aria-label="Rock class">
          {chip(null, `All (${ALL_TYPES.length})`)}
          {CLASSES.map((c) => chip(c, `${c} (${texClass(c).length})`))}
        </span>
        {allClear(shownTextures, d.textures, (l) => edit({ textures: l as RockType[] }))}
      </>
    );
    grid = (
      <div className="mt-sb-grid is-textures">
        {shownTextures.map((t) => {
          const r = ROCK_TYPES[t];
          const on = d.textures.includes(t);
          const why = on ? excludedBecause(t, fromDraft(d)) : null;
          return (
            <button
              key={t}
              type="button"
              role="checkbox"
              aria-checked={on}
              className={`mt-sb-card ${on ? 'is-on' : ''} ${why ? 'is-out' : ''}`}
              title={why ? `Left out: ${why}` : undefined}
              onClick={() => edit((x) => ({ textures: toggleIn(x.textures, [t], !x.textures.includes(t)) }))}
            >
              <span className="mt-sb-card-img">
                <RockThumb lazy rock={t} w={phone ? 320 : 192} h={phone ? 200 : 128} />
              </span>
              <span className="mt-sb-card-text">
                <b>{r.name}</b>
                <span className="mt-muted">{why ? `${r.cls} · ${why}` : `${r.cls} · ${r.desc}`}</span>
              </span>
              <Tick state={on} />
            </button>
          );
        })}
      </div>
    );
    strip = (
      <div className="mt-sb-strip">
        <b>{phone ? 'Voids & gm.' : 'Voids & groundmass'}</b>
        <span className="mt-sb-pills">
          {ROW_SWITCHES.map(({ key, name, rock }) => {
            // A switch has a row to act on only while the rock that has it is ticked.
            const live = d.textures.includes(rock);
            return (
              <button
                key={key}
                type="button"
                role="switch"
                aria-checked={live && rows[key]}
                disabled={!live}
                className={`mt-sb-pill ${live ? '' : 'is-na'}`}
                title={live ? `${name} row: ${rows[key] ? 'asked' : 'left out of the 100'}` : `${ROCK_TYPES[rock].name} is not ticked`}
                onClick={() => flipRow(key)}
              >
                {name}
                {!live && <span className="mt-sb-na">n/a</span>}
              </button>
            );
          })}
        </span>
      </div>
    );
  } else if (shownTab === 'lithologies') {
    filters = (
      <>
        <span className="mt-sb-chips" role="radiogroup" aria-label="Rock class">
          {chip(null, `All (${LITHOLOGIES.length})`)}
          {CLASSES.map((c) => chip(c, `${c} (${LITHOLOGIES.filter((l) => l.cls === c).length})`))}
        </span>
        {allClear(
          shownLiths.map((l) => l.id),
          d.lithologies,
          (l) => edit({ lithologies: l }),
        )}
      </>
    );
    grid = (
      <div className="mt-sb-grid is-liths">
        {shownLiths.map((l) => {
          const on = d.lithologies.includes(l.id);
          const top = l.minerals.slice(0, 4).map((id) => mineralInfo(id)!);
          return (
            <button key={l.id} type="button" role="checkbox" aria-checked={on} className={`mt-sb-card is-lith ${on ? 'is-on' : ''}`} onClick={() => edit((x) => ({ lithologies: toggleIn(x.lithologies, [l.id], !x.lithologies.includes(l.id)) }))}>
              <span className="mt-sb-dots" aria-hidden="true">
                {top.map((m) => (
                  <span key={m.id} style={{ background: m.color }} />
                ))}
              </span>
              <span className="mt-sb-card-text">
                <b>{l.label}</b>
                <span className="mt-muted mt-mono">{top.map((m) => m.abbr).join(' · ')}</span>
              </span>
              <Tick state={on} />
            </button>
          );
        })}
      </div>
    );
    strip = (
      <div className="mt-sb-strip">
        <b>{phone ? 'Overprints' : 'Vein & alteration overprints'}</b>
        <span className="mt-sb-pills">
          {OVERPRINTS.map((o) => {
            const on = d.overprints.includes(o.id);
            return (
              <button
                key={o.id}
                type="button"
                role="checkbox"
                aria-checked={on}
                className={`mt-sb-pill ${on ? 'is-on' : ''}`}
                title={d.features.veinsAndHalos ? o.desc : `${o.desc}. Needs Veins & alteration halos.`}
                onClick={() => edit((x) => ({ overprints: toggleIn(x.overprints, [o.id], !x.overprints.includes(o.id)) }))}
              >
                {o.name}
              </button>
            );
          })}
        </span>
        {!phone && <span className="mt-muted mt-sb-strip-note">{!d.features.veinsAndHalos ? 'Off: veins are off' : d.overprints.length ? 'In every sample whose lithology takes it' : 'None ticked: some samples'}</span>}
      </div>
    );
  } else {
    const pins = d.pinnedMinerals;
    filters = (
      <>
        <span className="mt-sb-chips" role="radiogroup" aria-label="Mineral class">
          {chip(null, `All (${tabs[2].n})`)}
          {MINERAL_CLASSES.map((c) => chip(c, c))}
        </span>
        <label className="mt-sb-pinmode">
          <span className="mt-muted">Pin:</span>
          <select value={d.mineralPinMode} aria-label="Pinned minerals" onChange={(e) => edit({ mineralPinMode: e.target.value as PinMode })}>
            <option value="include">Must include</option>
            <option value="only">Only these</option>
          </select>
        </label>
      </>
    );
    grid = (
      <div className="mt-sb-grid is-minerals">
        {shownMinerals.map((m) => {
          const on = pins.includes(m.id);
          const full = !on && pins.length >= MAX_PINS;
          return (
            <button
              key={m.id}
              type="button"
              role="checkbox"
              aria-checked={on}
              disabled={full}
              className={`mt-sb-mineral ${on ? 'is-on' : ''}`}
              title={full ? `At most ${MAX_PINS} pinned minerals` : undefined}
              onClick={() => edit((x) => ({ pinnedMinerals: x.pinnedMinerals.includes(m.id) ? x.pinnedMinerals.filter((id) => id !== m.id) : x.pinnedMinerals.length < MAX_PINS ? [...x.pinnedMinerals, m.id] : x.pinnedMinerals }))}
            >
              <span className="mt-sb-swatch" style={{ background: m.color }} aria-hidden="true" />
              <span className="mt-sb-mineral-text">
                <span className="mt-sb-mineral-name">{m.name}</span>
                <span className="mt-sb-mineral-sub">
                  <span className="mt-mono mt-muted">{m.abbr}</span>
                  {m.glint && <span className="mt-sb-glint">glint</span>}
                </span>
              </span>
              <Tick state={on} />
            </button>
          );
        })}
      </div>
    );
    strip = (
      <div className="mt-sb-strip">
        <b>{phone ? 'Lookalike sets' : 'Quick lookalike sets'}</b>
        <span className="mt-sb-pills" role="radiogroup" aria-label="Quick lookalike sets">
          {LOOKALIKE_SETS.map((s) => {
            const on = d.lookalikeSet?.join() === s.minerals.join();
            return (
              <button
                key={s.key}
                type="button"
                role="radio"
                aria-checked={on}
                disabled={d.lookalikes === 'none'}
                className={`mt-sb-pill mt-mono ${on ? 'is-on' : ''}`}
                title={d.lookalikes === 'none' ? 'Lookalikes are set to None' : s.minerals.map((id) => mineralInfo(id)?.name).join(', ')}
                onClick={() => edit({ lookalikeSet: on ? null : s.minerals.slice() })}
              >
                {s.name}
              </button>
            );
          })}
        </span>
        {!phone && pins.length > 0 && <span className="mt-muted mt-sb-strip-note">{pins.length} pinned</span>}
      </div>
    );
  }

  const geology = (
    <div className="mt-sb-right">
      <div className="mt-sb-bar">
        {tabBar}
        {!phone && search}
      </div>
      <div className="mt-sb-filters">{filters}</div>
      <div className="mt-sb-scroll" id="mt-sb-tabpanel" role="tabpanel" aria-labelledby={`mt-sb-tab-${shownTab}`}>
        {grid}
        {((shownTab === 'textures' && !shownTextures.length) || (shownTab === 'lithologies' && !shownLiths.length) || (shownTab === 'minerals' && !shownMinerals.length)) && <p className="mt-muted mt-sb-empty">Nothing matches “{query}”.</p>}
      </div>
      {strip}
    </div>
  );

  // ---- Footer: what the setup will serve ----

  const empty = pool.length === 0;
  const why = !d.textures.length ? 'Tick at least one texture.' : !blind && !d.lithologies.length ? 'Tick at least one lithology.' : 'No ticked texture fits these phases and lithologies.';
  const liths = blind ? 'Blind palette' : d.lithologies.length === LITHOLOGY_IDS.length ? 'All lithologies' : `${d.lithologies.length} litholog${d.lithologies.length === 1 ? 'y' : 'ies'}`;
  const line1 = `${pool.length} of ${ALL_TYPES.length} textures · ${liths} · ${lo === hi ? `${lo} phases` : `${lo}–${hi} phases`}`;
  const tooMany = !blind && d.mineralPinMode === 'include' && d.pinnedMinerals.length >= hi;
  const pinned = !blind && d.pinnedMinerals.length ? ` · ${d.mineralPinMode === 'only' ? 'Only' : 'Must include'} ${d.pinnedMinerals.map((id) => mineralInfo(id)?.abbr ?? id).join(', ')}` : '';
  const line2 = empty ? why : tooMany ? `${d.pinnedMinerals.length} minerals must be in samples of at most ${hi} phases: some samples will miss one.` : challengeLine(d) + pinned;
  const summary = (
    <p className="mt-sb-summary" aria-live="polite">
      <b>{line1}</b>
      <span className={empty ? 'mt-sb-bad' : tooMany ? 'mt-sb-warn' : 'mt-muted'}>{line2}</span>
    </p>
  );
  const go = (
    <button type="button" className="mt-btn mt-btn-primary" disabled={empty} onClick={() => apply(fromDraft(d))}>
      New sample <ArrowIcon size={18} />
    </button>
  );

  // On the body, so the header's nowrap and ellipsis rules stay out of the panel.
  return createPortal(
    <div className={`mt-setup-layer ${phone ? 'is-phone' : ''}`} onKeyDown={onKey}>
      <div className="mt-setup-backdrop" onClick={close} />
      <div ref={panel} className="mt-setup mt-sb" role="dialog" aria-modal="true" aria-labelledby="mt-setup-title" style={phone ? undefined : { left }}>
        <div className="mt-setup-head mt-sb-head">
          {phone && <span className="mt-setup-grab" aria-hidden="true" />}
          <h2 id="mt-setup-title">Sample setup</h2>
          {preset}
          {phone && (
            <button type="button" className="mt-setup-x" aria-label="Close" onClick={close}>
              <CloseIcon />
            </button>
          )}
        </div>
        {phone ? (
          <>
            <div className="mt-sb-panes">
              <Seg
                label="Section"
                value={pane}
                options={[
                  { key: 'challenge', label: 'Challenge' },
                  { key: 'geology', label: 'Geology' },
                ]}
                onChange={setPane}
              />
            </div>
            <div className="mt-sb-body">{pane === 'challenge' ? challenge : geology}</div>
          </>
        ) : (
          <div className="mt-sb-body">
            {challenge}
            {geology}
          </div>
        )}
        <div className="mt-setup-foot mt-sb-foot">
          {summary}
          {!phone && (
            <button type="button" className="mt-btn mt-btn-quiet mt-setup-cancel" onClick={close}>
              Cancel
            </button>
          )}
          {go}
        </div>
      </div>
    </div>,
    document.body,
  );
}
