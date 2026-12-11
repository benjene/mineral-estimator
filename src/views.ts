import { deltaE, generate, hex, renderSample, SCALE, truthFromCounts, type AnyTextureId, type GenOptions, type Group, type PhaseKind, type Recipe, type Sample } from 'petrobiblos';
import { applyNaturalColorRange } from './naturalColors';
import { ALL_ROWS, DEFAULT_SETUP, GAME_LEVEL, gameId, genOptions, LITHOLOGIES, pickSample, rowsOf, seedSequence, type RockType, type RowOptions, type SampleConfig, type Setup } from './setup';

/** What the UI needs from a generated sample (structured-clone friendly). */
const LETTERS = 'ABCDEFGHIJKLMNOP';

export type SampleView = {
  id: string;
  /** Generator version that made this sample. */
  version: number;
  /** Set when the ID that was opened came from another generator version: same seed, a different rock. */
  stale: { made: number } | null;
  seed: number;
  level: number;
  /** What shaped the rock, for a sample made from a setup; null for an older ID (seed and level). */
  config: SampleConfig | null;
  size: number;
  label: Uint8Array;
  pixels: Uint8ClampedArray;
  /**
   * Actual percentages of the rows that are asked, summing to 100.0. With every row on, this is
   * the sample's truth; a hole whose row is switched off is left out of the count (0 here), as
   * cells outside the outline are.
   */
  truth: number[];
  /**
   * `name` is the row name: "Mineral C", or the phase's own name when it has one. `scored`
   * is false for a hole whose row the player switched off: drawn, but not asked.
   */
  minerals: { name: string; letter: string; kind: PhaseKind; scored: boolean; hex: string; key: string; lookalikeOf: number | null; lookalikeDE: number | null }[];
  /** Unscored totals shown after the check, such as "All clasts". */
  groups: Group[];
  /** Unscored lines shown after the check: the share of the whole rock of each phase left out, such as Pores 18.2. */
  info: { label: string; value: number; index: number }[];
  recipe: Recipe;
  groundmass: number[];
  timings: Record<string, number>;
};

/** Which switch a hole's row answers to, by the name of the row. */
const HOLE_ROWS: Record<string, keyof RowOptions> = { Pores: 'pores', Vesicles: 'vesicles' };

/**
 * `made`: the generator version of the ID that was opened, when it came from an ID. `rows`:
 * the player's row switches. They change what is asked, never the rock: the label map and the
 * pixels are the same whatever the settings.
 */
export function buildView(s: Sample, pixels: Uint8ClampedArray, renderMs: number, made = s.version, rows: RowOptions = ALL_ROWS, config: SampleConfig | null = null): SampleView {
  const ms = s.recipe.minerals;
  const scored = ms.map((m) => !(m.kind === 'void' && m.name !== null && HOLE_ROWS[m.name] !== undefined && !rows[HOLE_ROWS[m.name]]));
  // Each remaining value can only grow when a phase is left out, so the 0.2% floor still holds.
  const truth = scored.every(Boolean) ? s.truth : truthFromCounts(Array.from(s.counts, (c, i) => (scored[i] ? c : 0)));
  return {
    id: config ? gameId(s.seed, config, s.version) : s.id,
    version: s.version,
    stale: made === s.version ? null : { made },
    seed: s.seed,
    level: s.level,
    config,
    size: s.size,
    label: s.label,
    pixels,
    truth,
    minerals: ms.map((m, i) => ({
      name: m.name ?? `Mineral ${LETTERS[i]}`,
      letter: LETTERS[i],
      kind: m.kind,
      scored: scored[i],
      hex: hex(m.color.lab),
      key: m.color.key,
      lookalikeOf: m.color.lookalikeOf,
      lookalikeDE: m.color.lookalikeOf === null ? null : deltaE(m.color.lab, ms[m.color.lookalikeOf].color.lab),
    })),
    groups: s.groups,
    info: ms.flatMap((m, i) => (scored[i] ? [] : [{ label: m.name!, value: s.truth[i], index: i }])),
    recipe: s.recipe,
    groundmass: s.groundmass,
    timings: { ...s.timings, render: renderMs },
  };
}

/**
 * A sample from an older ID (seed and level). `gen` and `texture`: generator overrides for the
 * debug page's previews; the game never passes any.
 */
export function makeView(seed: number, level: number, made?: number, rows?: RowOptions, gen?: GenOptions, texture?: AnyTextureId): SampleView {
  const s = generate(seed, level, gen, texture ? { texture } : undefined);
  const t = performance.now();
  const px = renderSample(s);
  return buildView(s, px, performance.now() - t, made, rows);
}

/** A sample made from a setup: the seed and the config are the whole ID, so it opens the same rock for anyone. */
export function makeConfigView(seed: number, config: SampleConfig, made?: number, rows?: RowOptions): SampleView {
  const s = generate(seed, GAME_LEVEL, genOptions(config), { texture: config.texture });
  if (config.colorMode === 'varied') applyNaturalColorRange(s, seed);
  const t = performance.now();
  const px = renderSample(s);
  return buildView(s, px, performance.now() - t, made, rows, config);
}

/** A fresh sample the setup allows (the default setup's, should the setup allow nothing). */
export function makeNext(setup: Setup, nextSeed: () => number): SampleView {
  const got = pickSample(setup, nextSeed) ?? pickSample(DEFAULT_SETUP, nextSeed)!;
  return makeConfigView(got.seed, got.config, undefined, rowsOf(setup));
}

export type Thumb = { w: number; h: number; pixels: Uint8ClampedArray };

/** An example of each texture: realistic colours, four or five phases, no lookalikes or overprints. */
export function thumbConfig(texture: RockType): SampleConfig {
  const lith = LITHOLOGIES.find((l) => l.textures.includes(texture));
  return {
    texture,
    suite: lith?.id ?? null,
    overprint: null,
    phases: texture === 'bioclastic' ? [3, 4] : [4, 5],
    lookalikes: 'none',
    abundance: 'balanced',
    features: { veinsAndHalos: false, glints: true, patchy: false },
    colorMode: 'realistic',
    pins: [],
    pinMode: 'include',
    lookalikeSet: null,
  };
}

/** The middle of a fixed example rock of one texture, w × h rendered pixels, for the setup panel. */
export function makeThumb(type: RockType, w: number, h: number): Thumb {
  const c = thumbConfig(type);
  const s = generate(seedSequence()(), GAME_LEVEL, genOptions(c), { texture: type });
  const px = renderSample(s);
  const W = s.size * SCALE;
  const x0 = Math.round((W - w) / 2);
  const y0 = Math.round((W - h) / 2);
  const pixels = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      const i = ((y0 + y) * W + x0 + x) * 4;
      // Outside the rock: the stage grey, as in the mineral chips.
      const out = s.label[(((y0 + y) / SCALE) | 0) * s.size + (((x0 + x) / SCALE) | 0)] === 255;
      pixels[o] = out ? 123 : px[i];
      pixels[o + 1] = out ? 127 : px[i + 1];
      pixels[o + 2] = out ? 125 : px[i + 2];
      pixels[o + 3] = 255;
    }
  }
  return { w, h, pixels };
}
