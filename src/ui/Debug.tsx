import { useEffect, useMemo, useState } from 'react';
import SampleCanvas from './SampleCanvas';
import { randomSeed, requestBatch, requestSample, requestSelfCheck, type GoldenCheck, type SampleRecord, type SampleView } from '../sampler';
import { gapFillShare, groupBy, rowVerdict, runBatch as runBatchHere, STAGES, summarise, type Summary } from '../batch';
import {
  crossesLayers,
  GEN_VERSION,
  idToSeed,
  makeRecipe,
  KNOWN_FAILURES,
  MAX_LEVEL,
  parseSampleId,
  PRESETS,
  REALISM,
  seedToId,
  suiteById,
  TEXTURE_MIX,
  unexpected,
  type GenOptions,
  type TextureId,
} from 'petrobiblos';
import { historyText, HISTORY_MAX, loadProgress, saveProgress, spreadByBin, spreadOf, toggleFlag, type Spread } from '../stats';
import { staleNotice } from '../uiLogic';

// Maximally distinct flat colors for the label-map view.
const FLAT = ['#e6194b', '#3cb44b', '#ffe119', '#4363d8', '#f58231', '#911eb4', '#46f0f0', '#f032e6', '#bcf60c', '#fabebe'];

export default function Debug() {
  const params = new URLSearchParams(location.search);
  const shared = parseSampleId(params.get('sample') || '');
  const [seedText, setSeedText] = useState(shared ? seedToId(shared.seed) : seedToId(randomSeed()));
  const [level, setLevel] = useState(shared?.level ?? 1);
  const [sample, setSample] = useState<SampleView | null>(null);
  const [view, setView] = useState<'render' | 'flat'>('render');
  const [highlight, setHighlight] = useState<number | null>(null);
  const [batch, setBatch] = useState<SampleRecord[]>([]);
  const [batchN, setBatchN] = useState(200);
  const [renderSome, setRenderSome] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState('');
  const [clientMs, setClientMs] = useState(0);
  const [selfCheck, setSelfCheck] = useState<GoldenCheck | 'running' | null>(null);
  // Catalogue preview (note 08). Off is the generator as the game runs it.
  const [catalogue, setCatalogue] = useState(false);
  const [realism, setRealism] = useState(REALISM);
  const genOf = (on: boolean, v: number): GenOptions | undefined => (on ? { catalogue: true, realism: v } : undefined);

  const seed = useMemo(() => (/^\d+$/.test(seedText) && Number(seedText) <= 0xffffffff ? Number(seedText) : idToSeed(seedText)), [seedText]);

  // `made`: the generator version of the ID in the address bar, for the first sample only.
  const run = (s = seed, l = level, made?: number, gen = genOf(catalogue, realism)) => {
    if (s === null) return;
    const t = performance.now();
    requestSample(s, l, made, undefined, gen).then((v) => {
      setClientMs(performance.now() - t);
      setSample(v);
      setHighlight(null);
    });
  };
  useEffect(() => run(seed, level, shared?.version), []); // eslint-disable-line react-hooks/exhaustive-deps

  // ?noworker=1 runs the batch on the main thread, for CPU-throttled runs in DevTools (note 09).
  const noWorker = params.get('noworker') === '1';
  const runBatch = async (levels: number[]) => {
    setBusy(true);
    setBatch([]);
    setCopied('');
    let out: SampleRecord[] = [];
    const renderEvery = renderSome ? 4 : 0;
    for (const l of levels) {
      const recs = noWorker
        ? await new Promise<SampleRecord[]>((resolve) => setTimeout(() => resolve(runBatchHere(l, batchN, randomSeed(), { renderEvery })), 0))
        : await requestBatch(l, batchN, randomSeed(), renderEvery);
      out = out.concat(recs);
      setBatch(out);
    }
    setBusy(false);
  };
  const byLevel = useMemo(() => [...groupBy(batch, (r) => r.level)].map(([l, rs]) => summarise(String(l), rs)), [batch]);
  const byTexture = useMemo(() => [...groupBy(batch, (r) => r.texture)].map(([t, rs]) => summarise(t, rs)), [batch]);
  const copyResults = () => {
    const nav = navigator as Navigator & { deviceMemory?: number };
    const json = {
      generator: GEN_VERSION,
      date: new Date().toISOString(),
      userAgent: nav.userAgent,
      hardwareConcurrency: nav.hardwareConcurrency,
      deviceMemory: nav.deviceMemory ?? null,
      mainThread: noWorker,
      perLevel: batchN,
      levels: byLevel,
      textures: byTexture,
    };
    navigator.clipboard?.writeText(JSON.stringify(json, null, 1)).then(
      () => setCopied('Copied.'),
      () => setCopied('Could not copy.'),
    );
  };

  const r = sample?.recipe;
  return (
    <div className="mt-app mt-debug">
      <header className="mt-top">
        <div className="mt-brand">
          <div>
            <h1>Mineral Estimator · generator debug</h1>
            <p className="mt-sub">Not part of the game. Tune textures and colors by seed and level.</p>
          </div>
        </div>
        <a className="mt-btn mt-btn-quiet" href="./">
          Back to game
        </a>
      </header>

      <form
        className="mt-card mt-debug-controls"
        onSubmit={(e) => {
          e.preventDefault();
          run();
        }}
      >
        <label>
          Seed
          <input className="mt-input mt-mono" value={seedText} onChange={(e) => setSeedText(e.target.value)} aria-invalid={seed === null || undefined} />
        </label>
        <label>
          Level
          <input className="mt-input" type="number" min={1} max={MAX_LEVEL} value={level} onChange={(e) => setLevel(Math.min(MAX_LEVEL, Math.max(1, Number(e.target.value) || 1)))} />
        </label>
        <button className="mt-btn mt-btn-primary" type="submit" disabled={seed === null}>
          Generate
        </button>
        <button
          className="mt-btn mt-btn-quiet"
          type="button"
          onClick={() => {
            const s = randomSeed();
            setSeedText(seedToId(s));
            run(s, level);
          }}
        >
          Random seed
        </button>
        <label className="mt-debug-check">
          <input
            type="checkbox"
            checked={catalogue}
            onChange={(e) => {
              setCatalogue(e.target.checked);
              run(seed, level, undefined, genOf(e.target.checked, realism));
            }}
          />
          Catalogue preview
        </label>
        <label>
          Realism
          <select
            className="mt-input"
            value={realism}
            disabled={!catalogue}
            onChange={(e) => {
              setRealism(Number(e.target.value));
              run(seed, level, undefined, genOf(catalogue, Number(e.target.value)));
            }}
          >
            {[0.7, REALISM, 1].map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <span className="mt-seg" role="group" aria-label="View">
          <button type="button" className={view === 'render' ? 'on' : ''} onClick={() => setView('render')}>
            Rendered
          </button>
          <button type="button" className={view === 'flat' ? 'on' : ''} onClick={() => setView('flat')}>
            Label map
          </button>
        </span>
      </form>

      {sample && r && (
        <main className="mt-main">
          <section className="mt-stage">
            <div className="mt-stage-inner">
              <SampleCanvas
                pixels={sample.pixels}
                label={sample.label}
                size={sample.size}
                highlight={view === 'render' ? highlight : null}
                flat={view === 'flat' ? sample.minerals.map((_, i) => FLAT[i % FLAT.length]) : undefined}
                ariaLabel="Debug sample"
              />
            </div>
            <div className="mt-stage-bar mt-mono">
              {sample.id} · seed {sample.seed}
            </div>
          </section>
          <section className="mt-sheet">
            <div className="mt-card">
              <h2>Recipe</h2>
              <dl className="mt-kv">
                {sample.stale && (
                  <>
                    <dt>ID</dt>
                    <dd>{staleNotice(sample.stale, sample.version)}</dd>
                  </>
                )}
                <dt>Texture</dt>
                <dd>
                  {PRESETS[r.texture].label} <small>{r.texture}</small>
                </dd>
                {r.suite && (
                  <>
                    <dt>Suite</dt>
                    <dd>
                      {suiteById(r.suite)?.label} <small>{r.suite}</small>
                      {r.overprint && (
                        <>
                          {' '}
                          + {suiteById(r.overprint)?.label} <small>{r.overprint}</small>
                        </>
                      )}
                      <br />
                      <small>Catalogue preview: not the rock this ID opens in the game.</small>
                    </dd>
                  </>
                )}
                <dt>Trace-heavy</dt>
                <dd>{r.traceHeavy ? 'yes' : 'no'}</dd>
                <dt>Dark on light</dt>
                <dd>{r.darkOnLight ? 'yes' : 'no'}</dd>
                <dt>Base</dt>
                <dd>
                  {r.base.kind}
                  {r.base.kind === 'prescribed' && (
                    <>
                      : {r.base.grains} crystals, size spread σ {r.base.sizeSpread.toFixed(2)}, rough {r.base.roughness.toFixed(1)}
                    </>
                  )}
                  {(r.base.kind === 'tessellate' || r.base.kind === 'cells') && (
                    <>
                      : spacing {r.base.grain.spacing.toFixed(1)}, stretch {r.base.grain.stretch.toFixed(2)}, Lloyd {r.base.grain.lloyd ? `×${r.base.grain.lloyd}` : 'off'}, Laguerre σ{' '}
                      {r.base.grain.weights.toFixed(2)}
                    </>
                  )}
                  {r.base.kind === 'cells' && (
                    <>
                      {' '}
                      · round {r.base.round.toFixed(2)}, soft {r.base.soft.toFixed(1)}, rough {r.base.rough.toFixed(1)}, patch {r.base.patch.toFixed(1)} · core{' '}
                      {r.base.core.map((i) => sample.minerals[i].letter).join('')}, rim {r.base.rim === null ? 'none' : sample.minerals[r.base.rim].letter}, rest{' '}
                      {sample.minerals[r.base.rest].letter}
                      {r.base.fine && <>, in grains of spacing {r.base.fine.grain.spacing.toFixed(1)} ({r.base.fine.minerals.map((i) => sample.minerals[i].letter).join('')})</>}
                    </>
                  )}
                  {r.bands && r.texture === 'sandstone' && <> · laminae {r.bands.width.toFixed(0)} cells wide</>}
                  {r.bands?.layers && (
                    <>
                      {' '}
                      · layers {r.bands.width.toFixed(0)} cells a pair, thickness spread {r.bands.layers.spread.toFixed(2)}, pinch {r.bands.layers.pinch.toFixed(2)}, strays{' '}
                      {(r.bands.layers.strays * 100).toFixed(0)}%
                    </>
                  )}
                  {r.variant && <> · {r.variant}</>}
                  {r.fabric && (
                    <>
                      {' '}
                      · {r.fabric.kind} at {((r.fabric.angle * 180) / Math.PI).toFixed(0)}°, ±{r.fabric.strength.toFixed(3)} L
                    </>
                  )}
                </dd>
                {r.bodies && (
                  <>
                    <dt>Bodies</dt>
                    <dd>
                      {r.bodies.shape}
                      {r.bodies.aspect && r.bodies.angle !== undefined && (
                        <>
                          {' '}
                          {r.bodies.aspect[0].toFixed(1)}–{r.bodies.aspect[1].toFixed(1)} long at {((r.bodies.angle * 180) / Math.PI).toFixed(0)}°
                        </>
                      )}
                      , radius {r.bodies.rMin.toFixed(1)}–{r.bodies.rMax.toFixed(1)}, gap {r.bodies.gap.toFixed(1)}, overlap{' '}
                      {Math.round(r.bodies.overlap * 100)}% · total {r.bodies.minerals.reduce((a, i) => a + sample.truth[i], 0).toFixed(1)}%
                    </dd>
                  </>
                )}
                <dt>Lookalikes</dt>
                <dd>
                  {r.pairs.length ? r.pairs.map(([a, b]) => `${sample.minerals[a].letter}~${sample.minerals[b].letter}`).join(', ') : 'none'} (target ΔE {r.gap.toFixed(3)})
                </dd>
                <dt>Noise</dt>
                <dd>{r.params.noise.toFixed(2)}</dd>
                <dt>Timing</dt>
                <dd className="mt-mono">
                  {Object.entries(sample.timings)
                    .map(([k, v]) => `${k} ${v.toFixed(0)}`)
                    .join(' · ')}{' '}
                  · round trip {clientMs.toFixed(0)} ms
                </dd>
              </dl>
            </div>
            <div className="mt-card">
              <h2>Targets vs actual</h2>
              <table className="mt-table">
                <thead>
                  <tr>
                    <th />
                    <th>Mineral</th>
                    <th>Role / habit</th>
                    <th className="num">Target</th>
                    <th className="num">Actual</th>
                    <th className="num">Δ</th>
                  </tr>
                </thead>
                <tbody>
                  {r.minerals.map((m, i) => (
                    <tr key={i} className={highlight === i ? 'is-hi' : ''} onClick={() => setHighlight(highlight === i ? null : i)}>
                      <td>
                        <span className="mt-swatch" style={{ background: view === 'flat' ? FLAT[i % FLAT.length] : sample.minerals[i].hex }} />
                      </td>
                      <td>
                        {sample.minerals[i].letter} <small>{sample.minerals[i].key}</small>
                        {sample.minerals[i].lookalikeDE !== null && <small> ΔE {sample.minerals[i].lookalikeDE!.toFixed(3)}</small>}
                        {m.via && <small> {m.via}</small>}
                        {m.glint && <small> glint</small>}
                      </td>
                      <td>
                        {m.kind === 'void' ? `${m.name} (hole)` : m.role === 'groundmass' ? 'groundmass' : m.role === 'body' ? `body (${r.bodies?.shape})` : m.habits.map((h) => `${h.habit}${h.host !== undefined ? `→${sample.minerals[h.host].letter}` : ''} ${Math.round(h.share * 100)}%`).join(' + ')}
                        {m.uneven && <small> uneven</small>}
                        {m.band ? <small> band {m.band.toFixed(1)}</small> : null}
                        {r.bands?.layers && r.bands.layers.side[i] >= 0 && (m.role === 'groundmass' || m.habits.some((h) => !crossesLayers(h.habit))) ? (
                          <small> {r.bands.layers.side[i] ? 'dark' : 'light'} layers</small>
                        ) : null}
                      </td>
                      <td className="num mt-mono">{m.target.toFixed(2)}</td>
                      <td className="num mt-mono">{sample.truth[i].toFixed(1)}</td>
                      <td className="num mt-mono">{(sample.truth[i] - m.target).toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td />
                    <td colSpan={2}>Sum</td>
                    <td className="num mt-mono">{r.minerals.reduce((a, m) => a + m.target, 0).toFixed(2)}</td>
                    <td className="num mt-mono">{sample.truth.reduce((a, b) => a + b, 0).toFixed(1)}</td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>
        </main>
      )}

      <section className="mt-card">
        <h2>Batch check</h2>
        <p className="mt-card-sub">
          Generates samples and runs the hard checks, per level and per texture; checks over a whole row (percentiles, shares) need {BATCH_CHECK_MIN}{' '}
          samples in it. Times are generation only, in ms; render is timed on 1 sample in 4 when asked.{' '}
          {noWorker ? 'Running on the main thread (?noworker=1).' : 'Runs in the worker; add ?noworker=1 to run on the main thread.'}
        </p>
        <div className="mt-debug-controls">
          <label>
            Samples per level
            <input className="mt-input" type="number" min={10} max={10000} value={batchN} onChange={(e) => setBatchN(Number(e.target.value) || 100)} />
          </label>
          <button className="mt-btn mt-btn-quiet" disabled={busy} onClick={() => runBatch([level])}>
            This level
          </button>
          <button className="mt-btn mt-btn-quiet" disabled={busy} onClick={() => runBatch(Array.from({ length: MAX_LEVEL }, (_, k) => k + 1))}>
            All levels
          </button>
          <label className="mt-debug-check">
            <input type="checkbox" checked={renderSome} onChange={(e) => setRenderSome(e.target.checked)} />
            Render 1 in 4
          </label>
          <button className="mt-btn mt-btn-quiet" disabled={busy || !batch.length} onClick={copyResults}>
            Copy results
          </button>
          {copied && <span className="mt-note">{copied}</span>}
        </div>
        {batch.length > 0 && (
          <>
            <BatchTable rows={byLevel} perLevel />
            <BatchTable rows={byTexture} perLevel={false} />
          </>
        )}
        {busy && <p className="mt-note">Running…</p>}
      </section>

      <Gallery level={level} gen={genOf(catalogue, realism)} />

      <section className="mt-card">
        <h2>Self-check</h2>
        <p className="mt-card-sub">
          Generates the 36 golden samples in this browser and compares their hashes with the ones recorded for generator v{GEN_VERSION}. Run it once in each
          browser: a mismatch means the same ID gives a different rock there.
        </p>
        <div className="mt-debug-controls">
          <button
            className="mt-btn mt-btn-quiet"
            disabled={selfCheck === 'running'}
            onClick={() => {
              setSelfCheck('running');
              requestSelfCheck().then(setSelfCheck);
            }}
          >
            Run self-check
          </button>
        </div>
        {selfCheck === 'running' && <p className="mt-note">Running…</p>}
        {selfCheck && selfCheck !== 'running' && (
          <p className="mt-note" role="status">
            {!selfCheck.recorded
              ? `No hashes are recorded for generator v${selfCheck.version}.`
              : selfCheck.mismatches.length === 0
                ? `All ${selfCheck.total} samples match (generator v${selfCheck.version}).`
                : `${selfCheck.mismatches.length} of ${selfCheck.total} samples differ: ${selfCheck.mismatches.map((m) => `level ${m.level} seed ${m.seed} (${m.what})`).join(', ')}.`}
          </p>
        )}
      </section>

      <SpreadReadout />
    </div>
  );
}

const ms = (v: number) => v.toFixed(1);

/**
 * How precise the player's own estimates are, by size of the actual value, from the guess
 * history (note 02, section 3.4). Read once when the page opens.
 */
function SpreadReadout() {
  const [{ history, mode }] = useState(loadProgress);
  const [copied, setCopied] = useState('');
  const bins = useMemo(() => spreadByBin(history, mode), [history, mode]);
  const all = useMemo(() => spreadOf(history, mode), [history, mode]);
  const copy = () =>
    navigator.clipboard?.writeText(historyText(history)).then(
      () => setCopied(`Copied ${history.length} estimates.`),
      () => setCopied('Could not copy.'),
    );
  const row = (s: Spread, label: string) => (
    <tr key={label}>
      <td>{label}</td>
      <td className="num">{s.n}</td>
      <td className="num">{s.n ? s.rms.toFixed(2) : '–'}</td>
      <td className="num">{!s.n ? '–' : Number.isFinite(s.eqCount) ? Math.round(s.eqCount) : 'exact'}</td>
      <td className="num">{s.n ? `${Math.round(s.goodShare * 100)}%` : '–'}</td>
    </tr>
  );
  return (
    <section className="mt-card">
      <h2>Your spread</h2>
      <p className="mt-card-sub">
        Your estimates in this browser (the game keeps the newest {HISTORY_MAX}), by size of the actual value. Error is your guess minus the actual, in points.
        &ldquo;Count&rdquo; is the size of point count with the same error: the geologists in Dennison and Shea&rsquo;s study were about 16, twice as precise is
        64, four times 256. Good is scored {mode === 'field' ? 'with the field tolerance curve' : mode === 'share' ? 'strictly as a share of the actual' : 'in points'}, the rule in force now.
      </p>
      <div className="mt-debug-controls">
        <button className="mt-btn mt-btn-quiet" disabled={!history.length} onClick={copy}>
          Copy my estimates
        </button>
        {copied && <span className="mt-note">{copied}</span>}
      </div>
      {history.length === 0 ? (
        <p className="mt-note">No estimates yet. Check a few samples in the game, then reload this page.</p>
      ) : (
        <div className="mt-batch-wrap">
          <table className="mt-table mt-batch">
            <thead>
              <tr>
                <th>Actual</th>
                <th className="num">n</th>
                <th className="num">RMS error</th>
                <th className="num">count</th>
                <th className="num">good</th>
              </tr>
            </thead>
            <tbody>{bins.map((s) => row(s, `${s.lo} to ${s.hi}%`))}</tbody>
            <tfoot>{row(all, 'All')}</tfoot>
          </table>
        </div>
      )}
    </section>
  );
}

/** Rows smaller than this skip the checks over the whole batch (percentiles, shares): too noisy. */
const BATCH_CHECK_MIN = 200;

/**
 * One batch table: a row per level or per texture (note 09, section 3.1). A known failure is
 * shown as known whatever its share: a debug batch is too small to judge the share.
 */
function BatchTable({ rows, perLevel }: { rows: Summary[]; perLevel: boolean }) {
  const failures = rows.flatMap((r) => Object.entries(r.hard).map(([msg, t]) => ({ row: r.key, msg, ...t })));
  return (
    <>
      <div className="mt-batch-wrap">
        <table className="mt-table mt-batch">
          <thead>
            <tr>
              <th>{perLevel ? 'Level' : 'Texture'}</th>
              <th className="num">n</th>
              <th className="num">mean</th>
              <th className="num">95th</th>
              <th className="num">worst</th>
              <th className="num" title="Mean per stage: outline · base · bodies · overlays">
                stages, mean
              </th>
              <th className="num" title="Worst per stage: outline · base · bodies · overlays">
                stages, worst
              </th>
              <th className="num">render</th>
              <th className="num">&lt; 0.2%</th>
              <th className="num">largest fills gaps</th>
              <th className="num">trace-heavy</th>
              <th className="num">trace err. 95th</th>
              <th className="num">hard checks</th>
              <th>slowest</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const v = rowVerdict(r, perLevel);
              const failed = unexpected(r.n >= BATCH_CHECK_MIN ? v.failed : Object.keys(r.hard));
              const known = Object.keys(r.hard).filter((m) => m in KNOWN_FAILURES);
              return (
                <tr key={r.key}>
                  <td>{perLevel ? r.key : (PRESETS[r.key as TextureId]?.label ?? r.key)}</td>
                  <td className="num">{r.n}</td>
                  <td className="num">{ms(r.ms.mean)}</td>
                  <td className="num">{ms(r.ms.p95)}</td>
                  <td className="num">{r.ms.max.toFixed(0)}</td>
                  <td className="num mt-mono">{STAGES.map((st) => ms(r.stages[st].mean)).join(' · ')}</td>
                  <td className="num mt-mono">{STAGES.map((st) => r.stages[st].max.toFixed(0)).join(' · ')}</td>
                  <td className="num">{r.render ? ms(r.render.mean) : '–'}</td>
                  <td className="num">{r.under}</td>
                  <td className="num" title={gapFillShare(r).declared ? 'The groundmass is a declared row: not part of the check' : undefined}>
                    {Math.round(gapFillShare(r).share * 100)}%{gapFillShare(r).declared ? ' (declared)' : ''}
                  </td>
                  <td className="num">{Math.round((r.traceHeavy / r.n) * 100)}%</td>
                  <td className="num">{r.errors.trace.p95.toFixed(2)}</td>
                  <td className="num">{failed.length ? `${failed.length} failed` : known.length ? 'known only' : 'pass'}</td>
                  <td className="mt-mono">
                    {r.slowest.slice(0, 3).map((x) => (
                      <a key={x.id} href={`?sample=${x.id}`} title={`${x.ms.toFixed(0)} ms`}>
                        {x.id}{' '}
                      </a>
                    ))}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {failures.length > 0 && (
        <ul className="mt-note mt-batch-fails">
          {failures.map((f) => (
            <li key={`${f.row}-${f.msg}`}>
              {perLevel ? `Level ${f.row}` : f.row}: {f.msg} ({f.n}
              {f.msg in KNOWN_FAILURES ? ', known' : ''}) <span className="mt-mono">{f.ids.join(' ')}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** Twelve live samples of one texture, each with its ID and a flag toggle (note 10, section 3.2). */
function Gallery({ level: startLevel, gen }: { level: number; gen?: GenOptions }) {
  const [texture, setTexture] = useState<TextureId>(TEXTURE_MIX[0].id);
  const from = TEXTURE_MIX.find((t) => t.id === texture)!.from;
  const [level, setLevel] = useState(startLevel);
  const lv = Math.max(from, level);
  const [views, setViews] = useState<SampleView[]>([]);
  const [busy, setBusy] = useState(false);
  const [flags, setFlags] = useState(() => loadProgress().flags);
  const show = async () => {
    setBusy(true);
    setViews([]);
    const out: SampleView[] = [];
    for (let k = 0; k < 12; k++) {
      // A seed whose level-only recipe is this texture, so the ID shown opens the same rock.
      let seed = randomSeed();
      for (let k = 0; k < 4000 && makeRecipe(seed, lv, gen).texture !== texture; k++) seed = randomSeed();
      out.push(await requestSample(seed, lv, undefined, undefined, gen));
      setViews(out.slice());
    }
    setBusy(false);
  };
  const flip = (id: string) => {
    const p = loadProgress();
    p.flags = toggleFlag(p.flags, id);
    saveProgress(p);
    setFlags(p.flags);
  };
  return (
    <section className="mt-card">
      <h2>Gallery</h2>
      <p className="mt-card-sub">Twelve fresh samples of one texture. Flags go to the same list as in the game (Logbook, Flagged samples).</p>
      <div className="mt-debug-controls">
        <label>
          Texture
          <select className="mt-input" value={texture} onChange={(e) => setTexture(e.target.value as TextureId)}>
            {TEXTURE_MIX.map((t) => (
              <option key={t.id} value={t.id}>
                {PRESETS[t.id].label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Level
          <input
            className="mt-input"
            type="number"
            min={from}
            max={MAX_LEVEL}
            value={lv}
            onChange={(e) => setLevel(Math.min(MAX_LEVEL, Math.max(1, Number(e.target.value) || 1)))}
          />
        </label>
        <button className="mt-btn mt-btn-quiet" disabled={busy} onClick={show}>
          Show 12
        </button>
      </div>
      {views.length > 0 && (
        <ul className="mt-gallery">
          {views.map((v) => {
            const on = flags.some((f) => f.id === v.id);
            return (
              <li key={v.id}>
                <SampleCanvas pixels={v.pixels} label={v.label} size={v.size} highlight={null} ariaLabel={`Sample ${v.id}`} />
                <div className="mt-gallery-bar">
                  <a className="mt-mono" href={`?sample=${v.id}`}>
                    {v.id}
                  </a>
                  <button type="button" className={`mt-btn mt-btn-quiet ${on ? 'is-on' : ''}`} aria-pressed={on} onClick={() => flip(v.id)}>
                    {on ? 'Flagged' : 'Flag'}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
