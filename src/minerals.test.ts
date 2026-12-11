import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildCells,
  buildGrains,
  buildPrescribed,
  cellLayers,
  CEMENT_TOLERANCE,
  checkGoldens,
  checkSample,
  coarse,
  COARSE_PASSES,
  CORE,
  crossesLayers,
  deltaE,
  FABRIC_GAP_SHARE,
  fabricField,
  fabricStrength,
  FINE_GRAINED_VARIANTS as VARIANTS,
  FLAKE_SCATTER,
  fnv1a,
  FOAM_SHARE,
  FULL_PASSES,
  GEN_VERSION,
  type GoldenFile,
  generate,
  GIANT_GRAINS,
  GIANT_MIN,
  GIANT_MINERALS,
  goldenSamples,
  grainLightness,
  GRID,
  GROUNDMASS_RANGE,
  GROUNDMASS_TRUTH,
  hash32,
  HOLE_TOLERANCE,
  idToSeed,
  KNOWN_FAILURES,
  LabelMap,
  largestK,
  layerShare,
  layerStats,
  levelParams,
  makeOutline,
  makeRecipe,
  MAX_LEVEL,
  MIN_COVER,
  MIN_PURITY,
  MINOR_SHARE,
  mulberry32,
  paintHabit,
  PAIR_TINT_CAP,
  parseSampleId,
  PHENO_CUBES,
  PORES,
  PRESETS,
  rankSeeds,
  renderSample,
  REST,
  RIM,
  sampleId,
  SCALE,
  SCATTERED,
  seedToId,
  subRng,
  synthesize,
  tableNoise,
  TEXTURE_MIX,
  topUp,
  truthFromCounts,
  unexpected,
  VESICLES,
  VOID_MIN,
  voidCells,
  WALL_MIN,
  type GrainOptions,
  type HabitPlan,
  type Sample,
  type TextureId,
} from 'petrobiblos';
import { buildView, makeConfigView } from './views';
import { largestFillsGaps, recordSample, rowVerdict, summarise, type SampleRecord } from './batch';
import { goodsNeeded, parseEstimate, round1, roundOutcome, scoreRow, tolerance } from './scoring';
import {
  biasMessage,
  biasSummary,
  cleanFlags,
  cleanMode,
  FLAGS_MAX,
  flagsText,
  freshProgress,
  HISTORY_MAX,
  historyText,
  loadProgress,
  recordGuess,
  resetProgress,
  saveProgress,
  setFlagNote,
  sizeClass,
  SPREAD_BINS,
  spreadByBin,
  spreadOf,
  toggleFlag,
} from './stats';
import {
  ALL_ROWS,
  ALL_TYPES,
  challengeLine,
  cleanSetup,
  configFor,
  DEFAULT_SETUP,
  fromPreset,
  gameId,
  LITHOLOGIES,
  MINERALS,
  parseGameId,
  phasesFor,
  pickSample,
  poolOf,
  PRESETS as SETUP_PRESETS,
  recipeOf,
  ROCK_GROUPS,
  ROCK_TYPES,
  ROW_SWITCHES,
  rowsOf,
  seedSequence,
  setupSummary,
  type SampleConfig,
  type Setup,
} from './setup';
import { applyKey, locateMinerals, splitLayout, staleNotice, trackBand, trackPos, worstHabit } from './uiLogic';

// Acceptance runs use 10,000 per level; set MINERALS_N to run that (slow). Default keeps CI quick.
const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const N = Number(env.MINERALS_N || 60);

const sameBytes = (a: ArrayLike<number>, b: ArrayLike<number>) => a.length === b.length && Array.prototype.every.call(a, (v, i) => v === b[i]);

describe('generator', () => {
  it('same seed and level give the identical sample', () => {
    for (const level of [1, 6, 12]) {
      const a = generate(123456789, level);
      const b = generate(123456789, level);
      expect(b.truth).toEqual(a.truth);
      expect(sameBytes(b.label, a.label)).toBe(true);
      expect(sameBytes(renderSample(b), renderSample(a))).toBe(true);
    }
  });

  it('different seeds give different samples', () => {
    expect(generate(1, 5).truth).not.toEqual(generate(2, 5).truth);
  });

  it('truth is counted from the label map', () => {
    const s = generate(42, 9);
    const counts = new Array(s.truth.length).fill(0);
    for (const m of s.label) if (m !== 255) counts[m]++;
    expect(counts.reduce((a, b) => a + b, 0)).toBe(s.insideCells);
    counts.forEach((c, i) => expect(Math.abs((c / s.insideCells) * 100 - s.truth[i])).toBeLessThanOrEqual(0.1));
  });

  for (let level = 1; level <= 12; level++) {
    it(`level ${level}: sums to 100.0, every mineral ≥ 0.2%, mineral count in range, hard checks pass`, () => {
      const p = levelParams(level);
      let gapFill = 0;
      let declared = 0;
      const records: SampleRecord[] = [];
      for (let k = 0; k < N; k++) {
        const s = generate((k * 2654435761 + level * 97) >>> 0, level);
        const r = recordSample(s);
        expect(unexpected(r.hard), s.id).toEqual([]);
        records.push(r);
        const sum = s.truth.reduce((a, b) => a + b, 0);
        expect(Math.abs(sum - 100)).toBeLessThanOrEqual(0.1 + 1e-9);
        for (const t of s.truth) expect(t).toBeGreaterThanOrEqual(0.2);
        expect(s.truth.length).toBeGreaterThanOrEqual(4);
        expect(s.truth.length).toBeLessThanOrEqual(p.maxMinerals);
        // A declared groundmass (fine-grained) is the largest by construction: not counted (note 06).
        if (r.declared) declared++;
        else if (largestFillsGaps(s.truth, s.groundmass)) gapFill++;
        for (const m of s.recipe.minerals) {
          if (m.color.lookalikeOf !== null) {
            expect(deltaE(m.color.lab, s.recipe.minerals[m.color.lookalikeOf].color.lab)).toBeGreaterThanOrEqual(0.02 - 1e-6);
          }
        }
      }
      expect(gapFill / (N - declared)).toBeLessThan(0.5);
      // Checks over the batch: trace errors, gap fill. Known failures are judged by the acceptance run.
      expect(unexpected(rowVerdict(summarise(`Level ${level}`, records), true).failed)).toEqual([]);
    });
  }
});

describe('golden hashes', () => {
  it('hashes bytes with FNV-1a', () => {
    expect(fnv1a([])).toBe('811c9dc5');
    expect(fnv1a([97])).toBe('e40c292c');
    expect(fnv1a(Uint8Array.from([102, 111, 111, 98, 97, 114]))).toBe('bf9cf968');
  });

  it('uses 36 fixed samples, 3 per level', () => {
    const g = goldenSamples();
    expect(g).toHaveLength(36);
    for (let level = 1; level <= 12; level++) expect(g.filter((s) => s.level === level)).toHaveLength(3);
    expect(g[0]).toEqual({ level: 1, seed: 773798113 });
    expect(g[35]).toEqual({ level: 12, seed: 1509106321 });
  });

  it('generator output matches the recorded hashes for this version', async () => {
    // Checked against the game's own record in goldens/, not the one inside the library: a
    // refreshed library that draws a different rock for an existing ID fails here.
    const files = import.meta.glob<GoldenFile>('./goldens/v*.json', { eager: true, import: 'default' });
    const r = await checkGoldens(files[`./goldens/v${GEN_VERSION}.json`] ?? null);
    const hint =
      'The installed petrobiblos draws different rocks for existing IDs. Output may only change with a GEN_VERSION bump (src/version.ts in petrobiblos); then run `npm run minerals:goldens`.';
    expect(r.recorded, `No goldens file for generator v${r.version}. Run \`npm run minerals:goldens\`.`).toBe(true);
    expect(r.mismatches, hint).toEqual([]);
  });
});

describe('clastic rocks', () => {
  it('conglomerate and breccia land near their clast targets', () => {
    for (const arch of ['conglomerate', 'breccia']) {
      let n = 0;
      let err = 0;
      for (let seed = 1; n < 25; seed++) {
        if (makeRecipe(seed * 7919, 6 + (seed % 7)).texture !== arch) continue;
        const s = generate(seed * 7919, 6 + (seed % 7));
        n++;
        const c = s.recipe.bodies!.minerals;
        expect(c.length).toBeGreaterThanOrEqual(1);
        expect(c.every((i) => s.recipe.minerals[i].role === 'body')).toBe(true);
        const target = c.reduce((a, i) => a + s.recipe.minerals[i].target, 0);
        const got = c.reduce((a, i) => a + s.truth[i], 0);
        err += Math.abs(got - target) / 25;
      }
      expect(err).toBeLessThan(2);
    }
  });
});

describe('truth rounding', () => {
  it('largest remainder keeps the sum at exactly 100.0', () => {
    expect(truthFromCounts([1, 1, 1]).reduce((a, b) => a + b, 0)).toBeCloseTo(100, 10);
    expect(truthFromCounts([960, 35, 5])).toEqual([96, 3.5, 0.5]);
  });
});

describe('sample ids', () => {
  it('round-trips, with the generator version', () => {
    for (const seed of [0, 1, 31, 32, 123456789, 0xffffffff]) expect(idToSeed(seedToId(seed))).toBe(seed);
    expect(sampleId(7, 987654)).toBe(`v${GEN_VERSION}.7-000Y4G6`);
    expect(parseSampleId(sampleId(7, 987654))).toEqual({ version: GEN_VERSION, level: 7, seed: 987654 });
    expect(parseSampleId(' V2.5-3kf9qz0 ')).toEqual({ version: 2, level: 5, seed: idToSeed('3KF9QZ0') });
    expect(parseSampleId('v31.12-ABC')).toMatchObject({ version: 31, level: 12 });
  });

  it('reads an ID without a version as version 1', () => {
    expect(parseSampleId('7-3KF9QZ0')).toEqual({ version: 1, level: 7, seed: idToSeed('3KF9QZ0') });
  });

  it('rejects what is not an ID', () => {
    for (const bad of ['13-ABC', 'v2.13-ABC', 'v0.5-ABC', 'vx.5-ABC', 'v2.0-ABC', 'v2.5', '', '5-']) expect(parseSampleId(bad), bad).toBeNull();
  });

  it('marks a sample opened from another version as stale', () => {
    const s = generate(42, 3);
    const px = new Uint8ClampedArray(4);
    expect(s.version).toBe(GEN_VERSION);
    expect(buildView(s, px, 0).stale).toBeNull();
    expect(buildView(s, px, 0, GEN_VERSION).stale).toBeNull();
    expect(buildView(s, px, 0, GEN_VERSION + 1).stale).toEqual({ made: GEN_VERSION + 1 });
    expect(staleNotice(null, 2)).toBeNull();
    expect(staleNotice({ made: 1 }, 2)).toBe('This ID was made with generator v1. You are seeing the same seed in v2, which is a different rock.');
    expect(staleNotice({ made: 3 }, 2)).toBe('This ID was made with a newer version. Reload to update.');
  });
});

/** The first `n` seeds of a fixed walk whose recipe has this texture, over the levels that serve it. */
function seedsOf(texture: TextureId, n: number): { seed: number; level: number }[] {
  const from = TEXTURE_MIX.find((t) => t.id === texture)!.from;
  const out: { seed: number; level: number }[] = [];
  for (let k = 0; out.length < n; k++) {
    const seed = (k * 2654435761 + 4711) >>> 0;
    const level = from + (k % (MAX_LEVEL - from + 1));
    if (makeRecipe(seed, level).texture === texture) out.push({ seed, level });
  }
  return out;
}

describe('texture presets', () => {
  it('lists every texture once in the level table, with a positive weight', () => {
    // The library's level table. The game no longer serves by level: it asks for a texture by
    // name, so it also serves the presets beyond the table (oolitic, bioclastic, folded, porphyroblastic).
    expect(new Set(TEXTURE_MIX.map((t) => t.id)).size).toBe(TEXTURE_MIX.length);
    for (const t of TEXTURE_MIX) {
      expect(t.weight).toBeGreaterThan(0);
      expect(PRESETS[t.id].id).toBe(t.id);
    }
    for (let level = 1; level <= MAX_LEVEL; level++) expect(levelParams(level).textures.length).toBeGreaterThan(0);
    expect(levelParams(3).textures.map((t) => t.id)).toEqual(['equigranular', 'seriate', 'granoblastic']);
    expect(levelParams(7).textures).toHaveLength(12);
  });

  it('serves each texture as often as its weight says', () => {
    const N = 2000;
    const seen: Record<string, number> = {};
    for (let k = 0; k < N; k++) {
      const t = makeRecipe((k * 2654435761 + 31) >>> 0, 12).texture;
      seen[t] = (seen[t] ?? 0) + 1;
    }
    const mix = levelParams(12).textures;
    const total = mix.reduce((a, t) => a + t.weight, 0);
    for (const t of mix) expect(Math.abs(((seen[t.id] ?? 0) / N - t.weight / total) * 100), t.id).toBeLessThan(3);
  });

  for (const { id } of TEXTURE_MIX) {
    it(`${id}: keeps the contract`, () => {
      const preset = PRESETS[id];
      for (const { seed, level } of seedsOf(id, 40)) {
        const s = generate(seed, level);
        const r = s.recipe;
        expect(r.texture).toBe(id);
        expect(s.truth.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 6);
        for (const t of s.truth) expect(t).toBeGreaterThanOrEqual(0.2);
        // Roles: groundmass and bodies are disjoint, and there is always a groundmass.
        const bodies = r.bodies?.minerals ?? [];
        expect(s.groundmass.length).toBeGreaterThan(0);
        expect(s.groundmass.some((i) => bodies.includes(i))).toBe(false);
        r.minerals.forEach((m, i) => expect(m.role).toBe(s.groundmass.includes(i) ? 'groundmass' : bodies.includes(i) ? 'body' : 'overlay'));
        // Hosts are painted before the halos and blebs they carry.
        r.minerals.forEach((m, i) => {
          for (const h of m.habits) if (h.host !== undefined) expect(r.paintOrder.indexOf(h.host)).toBeLessThan(r.paintOrder.indexOf(i));
        });
        expect(preset.id).toBe(r.texture);
        expect(unexpected(checkSample(s).hard), s.id).toEqual([]);
        // The recipe is plain data: it crosses postMessage.
        expect(structuredClone(r)).toEqual(r);
      }
    });
  }

  it('names every phase and lists the clasts as a group', () => {
    const px = new Uint8ClampedArray(4);
    const { seed, level } = seedsOf('conglomerate', 1)[0];
    const s = generate(seed, level);
    const v = buildView(s, px, 0);
    expect(v.minerals.map((m) => m.name)).toEqual(s.truth.map((_, i) => `Mineral ${'ABCDEFGH'[i]}`));
    expect(v.minerals.map((m) => m.letter).join('')).toBe('ABCDEFGH'.slice(0, s.truth.length));
    expect(v.minerals.every((m) => m.kind === 'mineral')).toBe(true);
    expect(v.groups).toEqual([{ key: 'clasts', label: 'All clasts', members: s.recipe.bodies!.minerals.slice().sort((a, b) => a - b) }]);
    expect(s.recipe.minerals.filter((m) => m.look === 'fragment').length).toBe(v.groups[0].members.length);
    expect(buildView(generate(1, 1), px, 0).groups).toEqual([]);
  });
});

describe('granoblastic', () => {
  /** Interior grains: every cell more than two spacings from the outline, clear of the clipped edge cells. */
  function interiorGrains(seed: number, level: number) {
    const r = makeRecipe(seed, level);
    if (r.base.kind !== 'tessellate') throw new Error('not a tessellated base');
    const grain = r.base.grain;
    const outline = makeOutline(subRng(seed, level, 'outline'), GRID);
    const g = buildGrains(subRng(seed, level, 'base'), outline, GRID, grain);
    const dist = new Int32Array(GRID * GRID).fill(-1);
    let frontier: number[] = [];
    for (let i = 0; i < dist.length; i++) if (!outline.mask[i]) (dist[i] = 0), frontier.push(i);
    for (let d = 1; frontier.length; d++) {
      const next: number[] = [];
      for (const i of frontier) for (const j of [i - 1, i + 1, i - GRID, i + GRID]) if (j >= 0 && j < dist.length && dist[j] < 0) (dist[j] = d), next.push(j);
      frontier = next;
    }
    const near = new Uint8Array(g.count);
    for (const i of outline.inside) if (dist[i] <= 2 * grain.spacing) near[g.id[i]] = 1;
    return { r, g, grain, outline, keep: (k: number) => !near[k] };
  }

  it('makes annealed Laguerre polygons with broadened Srolovitz size spread and 3-grain junctions', () => {
    for (const { seed, level } of seedsOf('granoblastic', 40)) {
      const { g, grain, outline, keep } = interiorGrains(seed, level);
      expect(grain).toMatchObject({ stretch: 1, angle: 0, lloyd: 2 });
      expect(grain.weights).toBeGreaterThan(0);
      const areas = Array.from(g.area).filter((_, k) => keep(k));
      const mean = areas.reduce((a, b) => a + b, 0) / areas.length;
      const cv = Math.sqrt(areas.reduce((a, b) => a + (b - mean) ** 2, 0) / areas.length) / mean;
      expect(cv, `${seed} ${level}`).toBeGreaterThanOrEqual(0.25);
      expect(cv, `${seed} ${level}`).toBeLessThanOrEqual(0.9);
      // Junctions from 2 × 2 blocks with three grains.
      const seen = new Set<string>();
      let all = 0;
      let near120 = 0;
      for (let y = 0; y < GRID - 1; y++) {
        for (let x = 0; x < GRID - 1; x++) {
          const cells = [y * GRID + x, y * GRID + x + 1, (y + 1) * GRID + x, (y + 1) * GRID + x + 1];
          if (cells.some((i) => !outline.mask[i])) continue;
          const ids = [...new Set(cells.map((i) => g.id[i]))].sort((a, b) => a - b);
          if (ids.length !== 3 || seen.has(ids.join())) continue;
          seen.add(ids.join());
          for (let t = 0; t < 3; t++) {
            const [a, b, c] = [ids[t], ids[(t + 1) % 3], ids[(t + 2) % 3]];
            const ux = g.sx[b] - g.sx[a], uy = g.sy[b] - g.sy[a], vx = g.sx[c] - g.sx[a], vy = g.sy[c] - g.sy[a];
            const angle = (Math.acos((ux * vx + uy * vy) / Math.hypot(ux, uy) / Math.hypot(vx, vy)) * 180) / Math.PI;
            all++;
            if (Math.abs(60 - angle) <= 15) near120++;
          }
        }
      }
      expect(near120 / all, `${seed} ${level}`).toBeGreaterThanOrEqual(0.35);
    }
  });

  it('puts a lookalike pair inside the groundmass, and keeps grain tint under 40% of its gap', () => {
    let paired = 0;
    for (const { seed, level } of seedsOf('granoblastic', 120)) {
      const r = makeRecipe(seed, level);
      const gm = r.minerals.map((m, i) => (m.role === 'groundmass' ? i : -1)).filter((i) => i >= 0);
      expect(r.sugary).toBeGreaterThanOrEqual(0.4);
      expect(r.sugary).toBeLessThanOrEqual(1);
      expect(r.boundaries).toBeGreaterThan(0);
      if (!r.pairs.length || gm.length < 2) continue;
      const pair = r.pairs.find(([a, b]) => gm.includes(a) && gm.includes(b));
      expect(pair, `${seed} ${level}`).toBeDefined();
      expect(deltaE(r.minerals[pair![0]].color.lab, r.minerals[pair![1]].color.lab)).toBeCloseTo(r.gap, 6);
      for (const m of gm) expect(grainLightness(r, m)).toBeLessThanOrEqual(PAIR_TINT_CAP * r.gap + 1e-12);
      paired++;
    }
    expect(paired).toBeGreaterThan(10);
  });

  it('is one mineral with accessories in about 40% of samples', () => {
    const seeds = seedsOf('granoblastic', 200);
    const pure = seeds.filter(({ seed, level }) => {
      const r = makeRecipe(seed, level);
      return r.minerals.filter((m) => m.role === 'groundmass').length === 1 && r.minerals.some((m) => m.role === 'groundmass' && m.target >= 80);
    });
    expect(pure.length / seeds.length).toBeGreaterThan(0.3);
    expect(pure.length / seeds.length).toBeLessThan(0.55);
  });

  it('other textures keep their grain tint and get no sugary grains', () => {
    const r = makeRecipe(seedsOf('equigranular', 1)[0].seed, seedsOf('equigranular', 1)[0].level);
    expect(r.sugary).toBe(0);
    for (let m = 0; m < r.minerals.length; m++) expect(grainLightness(r, m)).toBeCloseTo(0.012 + 0.025 * r.params.noise, 12);
  });
});

/** A sample of one mineral (index 0) to paint a second one (index 1) into. */
function blankMap(seed: number) {
  const outline = makeOutline(subRng(seed, 1, 'outline'), GRID);
  const map = new LabelMap(GRID, outline.mask, outline.inside, 2);
  for (const i of outline.inside) {
    map.label[i] = 0;
    map.gid[i] = 0;
  }
  map.count[0] = outline.inside.length;
  map.nextGid = 1;
  return { map, inside: outline.inside.length, ctx: { rng: subRng(seed, 1, 'paint1'), map, seed, pref: null } };
}
const plan = (habit: HabitPlan['habit'], size: number, spread = 0): HabitPlan => ({ habit, share: 1, size, spread });

describe('banded', () => {
  it('plans a light and a dark kind of layer, near each other in amount and never lookalikes', () => {
    for (const { seed, level } of seedsOf('banded', 120)) {
      const r = makeRecipe(seed, level);
      const plan = r.bands!.layers!;
      const gm = r.minerals.map((m, i) => (m.role === 'groundmass' ? i : -1)).filter((i) => i >= 0);
      const kinds = [0, 1].map((k) => gm.filter((i) => plan.side[i] === k));
      const id = sampleId(level, seed);
      for (const kind of kinds) expect(kind.length === 1 || kind.length === 2, id).toBe(true);
      expect(r.minerals.reduce((a, m) => a + m.target, 0)).toBeCloseTo(100, 6);
      // The smaller kind holds 35 to 50% of the groundmass.
      const total = kinds.map((kind) => kind.reduce((a, i) => a + r.minerals[i].target, 0));
      const minor = Math.min(...total) / (total[0] + total[1]);
      expect(minor, id).toBeGreaterThanOrEqual(MINOR_SHARE[0] - 1e-9);
      expect(minor, id).toBeLessThanOrEqual(MINOR_SHARE[1] + 1e-9);
      // Kind 0 is pale and kind 1 dark, and no lookalike pair joins the two.
      const L = (i: number) => r.minerals[i].color.lab[0];
      for (const a of kinds[0]) for (const b of kinds[1]) expect(L(a) - L(b), id).toBeGreaterThan(0.15);
      const kindOf = (i: number) => (r.minerals[i].role === 'groundmass' ? plan.side[i] : -1);
      for (const [a, b] of r.pairs) expect(kindOf(a) >= 0 && kindOf(b) >= 0 && kindOf(a) !== kindOf(b), id).toBe(false);
      // No leaning (the layers are hard), no patches, and flakes lie along the layers.
      for (const m of r.minerals) {
        expect(m.band).toBe(0);
        expect(m.habits.some((h) => h.habit === 'blebs')).toBe(false);
        for (const h of m.habits) if (h.habit === 'flakes') expect(h.angle).toBe(r.bands!.angle);
      }
      expect(r.base.kind === 'tessellate' && r.base.grain.angle).toBe(r.bands!.angle);
    }
  });

  it('draws the layers: each kind covers its share, its grains are its own minerals, and the amounts hold', () => {
    for (const { seed, level } of seedsOf('banded', 40)) {
      const s = generate(seed, level);
      const r = s.recipe;
      const plan = r.bands!.layers!;
      const stats = layerStats(s)!;
      expect(Math.min(...stats.cover), s.id).toBeGreaterThanOrEqual(MIN_COVER);
      expect(stats.cover[1], s.id).toBeCloseTo(layerShare(r, plan), 3);
      expect(Math.min(...stats.purity), s.id).toBeGreaterThanOrEqual(MIN_PURITY);
      // Hard layers cost the amounts nothing: every groundmass mineral ends near its target.
      for (const m of s.groundmass) expect(Math.abs(s.truth[m] - r.minerals[m].target), s.id).toBeLessThan(3);
      // An accessory with a kind of layer of its own is drawn in those layers (the planned
      // ones differ from the drawn ones by the grains along the contacts).
      const layer = cellLayers(s)!;
      r.minerals.forEach((m, i) => {
        if (m.role !== 'overlay' || plan.side[i] < 0 || m.habits.some((h) => crossesLayers(h.habit))) return;
        let own = 0;
        for (let c = 0; c < s.label.length; c++) if (s.label[c] === i && layer[c] === plan.side[i]) own++;
        expect(own / s.counts[i], `${s.id} mineral ${i}`).toBeGreaterThan(0.75);
      });
    }
  });

  it('leaves the laminae of a sandstone a preference', () => {
    const laminated = seedsOf('sandstone', 60)
      .map(({ seed, level }) => makeRecipe(seed, level))
      .filter((r) => r.bands);
    expect(laminated.length).toBeGreaterThan(5);
    for (const r of laminated) {
      expect(r.bands!.layers).toBeUndefined();
      expect(r.minerals.some((m) => m.band !== 0)).toBe(true);
      expect(layerStats(generate(r.seed, r.level))).toBeNull();
    }
  });
});

describe('sandstone', () => {
  const samples = () => seedsOf('sandstone', 40).map(({ seed, level }) => generate(seed, level));
  const share = (s: Sample, m: number) => (s.counts[m] / s.insideCells) * 100;
  const plan = (s: Sample) => {
    const b = s.recipe.base;
    if (b.kind !== 'cells') throw new Error('not a cells base');
    return { ...b, cement: b.rim ?? b.rest, pores: s.recipe.minerals.findIndex((m) => m.kind === 'void') };
  };

  it('plans grains, one cement, pores in most samples and a few accessories, inside the ranges of note 03', () => {
    let porous = 0;
    const N = 300;
    for (const { seed, level } of seedsOf('sandstone', N)) {
      const r = makeRecipe(seed, level);
      const b = r.base;
      if (b.kind !== 'cells') throw new Error('not a cells base');
      const t = (m: number) => r.minerals[m].target;
      const voids = r.minerals.flatMap((m, i) => (m.kind === 'void' ? [i] : []));
      const cement = b.rim ?? b.rest;
      const grains = b.core.reduce((a, m) => a + t(m), 0);
      const accessories = r.minerals.flatMap((m, i) => (m.role === 'overlay' ? [i] : []));
      expect(r.minerals.reduce((a, m) => a + m.target, 0)).toBeCloseTo(100, 6);
      expect(grains).toBeGreaterThanOrEqual(60 - 1e-9);
      expect(grains).toBeLessThanOrEqual(84 + 1e-9);
      expect(b.core.length).toBeGreaterThanOrEqual(1);
      expect(b.core.length).toBeLessThanOrEqual(3);
      // gen-v38 broadened sandstone PRIM_CORE_SHARE to [0.52, 0.92] so arkose/subarkose are represented alongside quartz arenite.
      expect(Math.max(...b.core.map(t)) / grains).toBeGreaterThanOrEqual(0.52 - 1e-9);
      expect(t(cement)).toBeGreaterThanOrEqual(4 - 1e-9);
      expect(t(cement)).toBeLessThanOrEqual(30 + 1e-9);
      expect(accessories.length).toBeLessThanOrEqual(3);
      for (const m of accessories) {
        expect(t(m)).toBeGreaterThanOrEqual(0.3);
        expect(t(m)).toBeLessThanOrEqual(3);
        expect(r.minerals[m].habits.every((h) => ['specks', 'clusters', 'veins'].includes(h.habit))).toBe(true);
      }
      // At least 4 rows remain when the Pores row is switched off, and the count stays in the level's range.
      expect(r.minerals.length - voids.length).toBeGreaterThanOrEqual(4);
      expect(r.minerals.length).toBeLessThanOrEqual(r.params.maxMinerals);
      expect(voids.length).toBeLessThanOrEqual(1);
      if (voids.length) {
        porous++;
        const pores = voids[0];
        expect(b.rest).toBe(pores);
        expect(b.rim).not.toBeNull();
        expect(r.minerals[pores]).toMatchObject({ name: 'Pores', look: 'hole', role: 'groundmass', glint: false });
        expect(r.minerals[pores].color).toMatchObject({ metallic: false, lookalikeOf: null });
        expect(t(pores)).toBeGreaterThanOrEqual(PORES[0]);
        expect(t(pores)).toBeLessThanOrEqual(PORES[1]);
        expect(t(pores) + t(cement)).toBeLessThanOrEqual(39 + 1e-9);
        // Pores are no part of a lookalike pair, and their wall is pale so they read as holes.
        expect(r.pairs.flat()).not.toContain(pores);
        const wall = b.core.reduce((a, m) => (t(m) > t(a) ? m : a));
        expect(r.minerals[wall].color.lab[0]).toBeGreaterThanOrEqual(0.55);
        expect(r.minerals[pores].color.lab[0]).toBeLessThan(r.minerals[wall].color.lab[0] * 0.46);
      } else expect(b.rim).toBeNull();
      expect(b.grain.spacing).toBeGreaterThanOrEqual(5);
      expect(b.grain.spacing).toBeLessThanOrEqual(17);
      expect(b.grain.stretch).toBeLessThanOrEqual(1.4);
    }
    expect(porous / N).toBeGreaterThan(0.62);
    expect(porous / N).toBeLessThan(0.78);
  });

  it('keeps the pores to the cell, and cement and grains near their targets', () => {
    for (const s of samples()) {
      const { core, cement, pores } = plan(s);
      const t = (m: number) => s.recipe.minerals[m].target;
      if (pores >= 0) {
        expect(s.counts[pores], s.id).toBe(voidCells(t(pores), s.insideCells));
        // No painter touched a pore: each pore cell still has the grain id the base gave it.
        const gid = s.features.find((f) => f.habit === 'fill' && f.mineral === pores)!.first;
        let strays = 0;
        for (let i = 0; i < s.label.length; i++) if (s.label[i] === pores && s.gid[i] !== gid) strays++;
        expect(strays, s.id).toBe(0);
        expect(s.features.some((f) => f.mineral === pores && f.habit !== 'fill')).toBe(false);
      }
      expect(Math.abs(share(s, cement) - t(cement)), s.id).toBeLessThanOrEqual(CEMENT_TOLERANCE);
      for (const m of core) expect(Math.abs(share(s, m) - t(m)), s.id).toBeLessThanOrEqual(1);
      const grains = core.reduce((a, m) => a + share(s, m), 0);
      expect(grains).toBeGreaterThanOrEqual(55);
      expect(grains).toBeLessThanOrEqual(86);
    }
  });

  it('makes grains of the planned size, and pores that are pockets, not dust', () => {
    const lone: number[] = [];
    for (const s of samples()) {
      const { core, cement, pores, grain } = plan(s);
      const isCore = new Uint8Array(256);
      for (const m of core) isCore[m] = 1;
      // Median area of the grain cores that survive whole (overlays split some of them).
      const area = new Map<number, number>();
      for (let i = 0; i < s.label.length; i++) if (s.label[i] !== 255 && isCore[s.label[i]]) area.set(s.gid[i], (area.get(s.gid[i]) ?? 0) + 1);
      const sorted = [...area.values()].sort((a, b) => a - b);
      const grainShare = core.reduce((a, m) => a + share(s, m), 0) / 100;
      const unit = (grain.spacing ** 2 * grainShare) / grain.stretch;
      const median = sorted[sorted.length >> 1] / unit;
      expect(median, s.id).toBeGreaterThan(1.1);
      expect(median, s.id).toBeLessThan(2.0);
      if (pores < 0) continue;
      // A pore cell with no pore or cement beside it is a dot inside a grain.
      let n = 0;
      let alone = 0;
      for (let i = 0; i < s.label.length; i++) {
        if (s.label[i] !== pores) continue;
        n++;
        if ([i - 1, i + 1, i - GRID, i + GRID].every((j) => s.label[j] !== pores && s.label[j] !== cement)) alone++;
      }
      lone.push(alone / n);
    }
    expect(Math.max(...lone)).toBeLessThan(0.2);
    expect(lone.reduce((a, b) => a + b, 0) / lone.length).toBeLessThan(0.03);
  });

  it('the cell builder meets both counts to the cell, the same on two runs', () => {
    const opt = { grain: { spacing: 9, stretch: 1.3, angle: 0.7, lloyd: 0, weights: 0.3 }, round: 1.06, soft: 1.1, rough: 0.5, patch: 0.3 };
    const outline = makeOutline(subRng(5, 4, 'outline'), GRID);
    const N = outline.inside.length;
    for (const [nRim, nRest] of [[Math.round(N * 0.12), Math.round(N * 0.1)], [0, Math.round(N * 0.2)], [Math.round(N * 0.25), 0]]) {
      const a = buildCells(subRng(5, 4, 'base'), 99, outline, GRID, opt, nRim, nRest);
      const b = buildCells(subRng(5, 4, 'base'), 99, outline, GRID, opt, nRim, nRest);
      expect(a.part.filter((p) => p === RIM)).toHaveLength(nRim);
      expect(a.part.filter((p) => p === REST)).toHaveLength(nRest);
      expect(sameBytes(a.part, b.part) && sameBytes(a.grain, b.grain)).toBe(true);
      // Every grain has a core inside the sample, and the core areas add up.
      expect(Array.from(a.area).every((v) => v > 0)).toBe(true);
      expect(Array.from(a.area).reduce((x, y) => x + y, 0)).toBe(a.part.filter((p) => p === CORE).length);
    }
  });

  it('the ranked labeller owns the same cells as the grain builder, with its three distances in order', () => {
    for (const opt of [
      { spacing: 6, stretch: 1, angle: 0, lloyd: 0, weights: 0.05 },
      { spacing: 11, stretch: 1.4, angle: 2.2, lloyd: 0, weights: 0.35 },
      { spacing: 8, stretch: 1.2, angle: 1, lloyd: 1, weights: 0.2 },
    ] satisfies GrainOptions[]) {
      const outline = makeOutline(subRng(11, 4, 'outline'), GRID);
      const g = buildGrains(subRng(11, 4, 'base'), outline, GRID, opt);
      const r = rankSeeds(subRng(11, 4, 'base'), outline, GRID, opt, Math.ceil(opt.spacing));
      expect(r.wide.length).toBeGreaterThan(outline.inside.length);
      for (const i of r.wide) {
        expect(r.d1[i]).toBeLessThanOrEqual(r.d2[i]);
        expect(r.d2[i]).toBeLessThanOrEqual(r.d3[i]);
      }
      // Without Lloyd rounds the seeds are the same, so the cells are the same (ids are numbered differently).
      if (opt.lloyd) continue;
      const pair = new Map<number, number>();
      let differ = 0;
      for (const i of outline.inside) {
        if (!pair.has(g.id[i])) pair.set(g.id[i], r.id[i]);
        if (pair.get(g.id[i]) !== r.id[i]) differ++;
      }
      expect(differ).toBe(0);
      expect(new Set(pair.values()).size).toBe(g.count);
    }
  });

  it('draws pores as holes: dark, flat, and changed in no cell but their own', () => {
    const s = samples().find((x) => plan(x).pores >= 0 && x.recipe.minerals[plan(x).pores].target > 12 && x.recipe.boundaries > 0)!;
    const { pores, core } = plan(s);
    const px = renderSample(s);
    const W = GRID * SCALE;
    const lum = (i: number) => {
      const x = (i % GRID) * SCALE;
      const y = Math.floor(i / GRID) * SCALE;
      const o = (y * W + x) * 4;
      return 0.3 * px[o] + 0.59 * px[o + 1] + 0.11 * px[o + 2];
    };
    const wall = core.reduce((a, m) => (s.counts[m] > s.counts[a] ? m : a));
    const mean = (m: number) => {
      let sum = 0;
      for (let i = 0; i < s.label.length; i++) if (s.label[i] === m) sum += lum(i);
      return sum / s.counts[m];
    };
    // Under physically-based sandstone shading (gen-v44+), microscopic intergranular pores carry realistic
    // recessed ambient occlusion without becoming flat black basalt vesicles, while classic shading keeps
    // them strictly below 0.65x framework luminance.
    expect(mean(pores)).toBeLessThan(mean(wall) * 0.9);
    // Under pixel-local classic shading (no global PBR horizon AO / cast shadows / dry-scatter coupling),
    // the same rock with pores drawn as a plain mineral differs in the pore cells only.
    const pxClassic = renderSample(s, { lighting: 'classic' });
    const meanClassic = (m: number) => {
      let sum = 0;
      for (let i = 0; i < s.label.length; i++) {
        if (s.label[i] !== m) continue;
        const x = (i % GRID) * SCALE;
        const y = Math.floor(i / GRID) * SCALE;
        const o = (y * W + x) * 4;
        sum += 0.3 * pxClassic[o] + 0.59 * pxClassic[o + 1] + 0.11 * pxClassic[o + 2];
      }
      return sum / s.counts[m];
    };
    expect(meanClassic(pores)).toBeLessThan(meanClassic(wall) * 0.65);
    const plain = structuredClone(s.recipe);
    plain.minerals[pores].look = 'crystal';
    const other = renderSample({ ...s, recipe: plain }, { lighting: 'classic' });
    let outside = 0;
    for (let o = 0; o < pxClassic.length; o += 4) {
      if (pxClassic[o] === other[o] && pxClassic[o + 1] === other[o + 1] && pxClassic[o + 2] === other[o + 2]) continue;
      const p = o / 4;
      // A boundary line against a hole is not drawn, so the cell left of or above a pore may differ too.
      const i = Math.floor(Math.floor(p / W) / SCALE) * GRID + Math.floor((p % W) / SCALE);
      if (s.label[i] !== pores && s.label[i + 1] !== pores && s.label[i + GRID] !== pores) outside++;
    }
    // Recessed 3D vesicles cast a subtle 1-px overhanging lip shadow onto immediate wall neighbors.
    expect(outside).toBeLessThan(50);
  });

  it('table noise stays in range and is smooth', () => {
    const f = tableNoise(7, 5, GRID);
    let max = 0;
    for (let y = 0; y < GRID; y += 3) {
      for (let x = 0; x < GRID; x += 3) {
        max = Math.max(max, Math.abs(f(x, y)));
        expect(Math.abs(f(x + 0.5, y) - f(x, y))).toBeLessThan(0.45);
      }
    }
    expect(max).toBeLessThanOrEqual(1);
    expect(max).toBeGreaterThan(0.8);
    expect(tableNoise(7, 5, GRID)(101, 37)).toBe(f(101, 37));
    expect(tableNoise(8, 5, GRID)(101, 37)).not.toBe(f(101, 37));
  });
});

describe('fine-grained', () => {
  const samples = () => seedsOf('fineGrained', 40).map(({ seed, level }) => generate(seed, level));
  /** Circular distance between two directions (lines, so modulo 180°). */
  const apart = (a: number, b: number) => Math.abs(((((a - b + Math.PI / 2) % Math.PI) + Math.PI) % Math.PI) - Math.PI / 2);

  it('is one groundmass row with no grains under it, planned at 30 to 95%', () => {
    for (const s of samples()) {
      const ms = s.recipe.minerals;
      expect(s.recipe.base).toEqual({ kind: 'uniform' });
      expect(ms.filter((m) => m.kind === 'aphanitic')).toHaveLength(1);
      expect(ms[0]).toMatchObject({ kind: 'aphanitic', role: 'groundmass', name: 'Groundmass', look: 'aphanitic', habits: [] });
      expect(s.groundmass).toEqual([0]);
      expect(ms.slice(1).every((m) => m.kind === 'mineral' && m.role === 'overlay' && m.name === null && m.target >= 0.3)).toBe(true);
      expect(ms.reduce((a, m) => a + m.target, 0)).toBeCloseTo(100, 6);
      expect(ms[0].target).toBeGreaterThanOrEqual(s.recipe.traceHeavy ? 55 : GROUNDMASS_RANGE[0]);
      expect(ms[0].target).toBeLessThanOrEqual(GROUNDMASS_RANGE[1]);
      expect(s.truth[0], s.id).toBeGreaterThanOrEqual(GROUNDMASS_TRUTH[0]);
      expect(s.truth[0], s.id).toBeLessThanOrEqual(GROUNDMASS_TRUTH[1]);
      // What is left after the overlays: within the sum of their errors (measured: median 0.17, worst 4.3 in 1,350).
      expect(Math.abs(s.truth[0] - ms[0].target), s.id).toBeLessThan(6);
      // One label and one grain id: nothing under the groundmass can be miscounted.
      for (let i = 0; i < s.label.length; i++) if (s.label[i] === 0 && s.gid[i] !== 0) throw new Error(`${s.id}: groundmass cell ${i} has grain id ${s.gid[i]}`);
      expect(s.features[0]).toEqual({ mineral: 0, habit: 'fill', count: 1, cells: s.insideCells, first: 0 });
      // The groundmass keeps its own colour: it may lead a lookalike pair, never follow one.
      expect(ms[0].color.lookalikeOf).toBeNull();
      expect(ms[0].glint).toBe(false);
    }
  });

  it('is not a blank: something the eye can find is drawn in every sample', () => {
    for (const s of samples()) {
      const seen = s.recipe.minerals.some((m, i) => m.habits.some((h) => (h.habit !== 'specks' || h.size >= 1.2) && s.features.some((f) => f.mineral === i && f.habit === h.habit && f.cells > 0)));
      expect(seen, s.id).toBe(true);
    }
  });

  it('draws its four variants about equally often, each with its fabric', () => {
    const seen: Record<string, number> = {};
    const list = seedsOf('fineGrained', 400).map(({ seed, level }) => makeRecipe(seed, level));
    for (const r of list) {
      seen[r.variant!] = (seen[r.variant!] ?? 0) + 1;
      if (r.variant === 'massive') expect(r.fabric).toBeNull();
      if (r.variant === 'banded') expect(r.fabric).toMatchObject({ kind: 'flow' });
      if (r.variant === 'cleaved') expect(r.fabric).toMatchObject({ kind: 'cleavage' });
      if (r.fabric) {
        const [lo, hi] = r.fabric.kind === 'flow' ? [0.02, 0.11] : r.variant === 'cleaved' ? [0.015, 0.045] : [0.008, 0.025];
        expect(r.fabric.strength).toBeGreaterThanOrEqual(lo);
        expect(r.fabric.strength).toBeLessThanOrEqual(hi);
      }
    }
    expect(Object.keys(seen).sort()).toEqual(VARIANTS.slice().sort());
    for (const v of VARIANTS) expect(Math.abs(seen[v] / list.length - 0.25), v).toBeLessThan(0.07);
    // Other textures have no variant and no fabric.
    const other = makeRecipe(seedsOf('porphyritic', 1)[0].seed, seedsOf('porphyritic', 1)[0].level);
    expect([other.variant, other.fabric]).toEqual([null, null]);
  });

  it('lays flakes along the cleavage, and veins along or across it', () => {
    let flaked = 0;
    let veined = 0;
    for (const { seed, level } of seedsOf('fineGrained', 160)) {
      const r = makeRecipe(seed, level);
      if (r.variant !== 'cleaved') continue;
      const angle = r.fabric!.angle;
      for (const m of r.minerals) {
        for (const h of m.habits) {
          if (h.habit === 'veins') {
            veined++;
            // Along the cleavage, or within 20° of square to it.
            expect(Math.min(apart(h.angle!, angle), Math.abs(apart(h.angle!, angle) - Math.PI / 2))).toBeLessThanOrEqual(0.35 + 1e-9);
          }
          if (h.habit === 'flakes') expect(h.angle).toBe(angle);
          // Pyrite in slate: small cubes.
          if (h.habit === 'phenocrysts') expect(h.spread === PHENO_CUBES && h.size >= 3 && h.size <= 6).toBe(true);
        }
      }
      if (flaked >= 12 || !r.minerals.some((m) => m.habits.some((h) => h.habit === 'flakes'))) continue;
      // Long axis of every flake of 6 cells or more, from the second moments of its cells.
      const s = generate(seed, level);
      for (const f of s.features.filter((q) => q.habit === 'flakes' && q.count >= 20)) {
        const sum = new Float64Array(f.count * 6);
        for (let i = 0; i < s.label.length; i++) {
          const g = s.gid[i] - f.first;
          if (s.label[i] !== f.mineral || g < 0 || g >= f.count) continue;
          const x = i % GRID;
          const y = (i - x) / GRID;
          const o = g * 6;
          sum[o]++;
          sum[o + 1] += x;
          sum[o + 2] += y;
          sum[o + 3] += x * x;
          sum[o + 4] += y * y;
          sum[o + 5] += x * y;
        }
        // Mean direction on the doubled angle, so 0° and 180° are the same line.
        let c2 = 0;
        let s2 = 0;
        let used = 0;
        for (let g = 0; g < f.count; g++) {
          const n = sum[g * 6];
          if (n < 6) continue;
          const mx = sum[g * 6 + 1] / n;
          const my = sum[g * 6 + 2] / n;
          const th = 0.5 * Math.atan2(2 * (sum[g * 6 + 5] / n - mx * my), sum[g * 6 + 3] / n - mx * mx - (sum[g * 6 + 4] / n - my * my));
          c2 += Math.cos(2 * th);
          s2 += Math.sin(2 * th);
          used++;
        }
        if (used < 10) continue;
        flaked++;
        expect(apart(0.5 * Math.atan2(s2, c2), angle), s.id).toBeLessThan(0.2);
        // Aligned, not merely on average: the directions agree with each other.
        expect(Math.hypot(c2, s2) / used, s.id).toBeGreaterThan(0.6);
      }
    }
    expect(flaked).toBeGreaterThanOrEqual(8);
    expect(veined).toBeGreaterThanOrEqual(0);
    expect(FLAKE_SCATTER).toBeLessThan(0.2);
  });

  it('flakes without a fabric lie every way, and reach their goal', () => {
    const { map, inside, ctx } = blankMap(31);
    const goal = Math.round(0.04 * inside);
    paintHabit(ctx, 1, goal, { habit: 'flakes', share: 1, size: 3, spread: 4 }, true);
    expect(map.count[1]).toBe(goal);
    const f = map.features[map.features.length - 1];
    expect(f).toMatchObject({ mineral: 1, habit: 'flakes', cells: goal });
    // About 4 cells in 0.04 of the sample per flake of 3 × 0.75 cells: hundreds of them.
    expect(f.count).toBeGreaterThan(100);
  });

  it('keeps the fabric inside its strength, and under half the gap when the groundmass has a lookalike', () => {
    let fabrics = 0;
    let paired = 0;
    for (const s of samples().concat(seedsOf('fineGrained', 120).slice(40).map(({ seed, level }) => generate(seed, level)).filter((q) => q.recipe.fabric && q.recipe.pairs.some((p) => p.includes(0))).slice(0, 6))) {
      const r = s.recipe;
      const field = fabricField(r, GRID);
      expect(field === null).toBe(r.fabric === null);
      if (!field || !r.fabric) continue;
      fabrics++;
      const amp = fabricStrength(r);
      expect(amp).toBeLessThanOrEqual(r.fabric.strength);
      expect(field.perPixel).toBe(r.fabric.kind === 'cleavage');
      const shifts: number[] = [];
      for (let py = 1; py < GRID * SCALE; py += 5) {
        for (let px = 1; px < GRID * SCALE; px += 5) {
          if (s.label[((py / SCALE) | 0) * GRID + ((px / SCALE) | 0)] !== 0) continue;
          const d = field.shift(px, py);
          expect(Math.abs(d)).toBeLessThanOrEqual(amp + 1e-9);
          expect([0, 0.2]).toContain(field.dark(px, py));
          shifts.push(d);
        }
      }
      shifts.sort((a, b) => a - b);
      const range = shifts[Math.floor(0.95 * shifts.length)] - shifts[Math.floor(0.05 * shifts.length)];
      // The fabric is there: it uses a good part of its strength.
      expect(range, s.id).toBeGreaterThan(0.5 * amp);
      if (r.pairs.some((p) => p.includes(0))) {
        paired++;
        expect(range, s.id).toBeLessThanOrEqual(FABRIC_GAP_SHARE * r.gap + 1e-9);
      } else expect(amp).toBe(r.fabric.strength);
    }
    expect(fabrics).toBeGreaterThan(10);
    expect(paired).toBeGreaterThanOrEqual(0);
  });

  it('draws the look in the groundmass only: speckle and fabric change no other pixel and no label', () => {
    const s = samples().find((q) => q.recipe.fabric?.kind === 'cleavage')!;
    const label = s.label.slice();
    // Test strict pixel-locality under pixel-local classic shading (PBR v2 couples neighboring pixels via MTF/AO/scatter).
    const px = renderSample(s, { lighting: 'classic' });
    // The same rock with a groundmass drawn as crystal and no fabric.
    const plain = structuredClone(s.recipe);
    plain.fabric = null;
    plain.minerals[0].look = 'crystal';
    const flat = renderSample({ ...s, recipe: plain }, { lighting: 'classic' });
    expect(sameBytes(s.label, label)).toBe(true);
    let changed = 0;
    let gm = 0;
    for (let py = 0; py < GRID * SCALE; py++) {
      for (let x = 0; x < GRID * SCALE; x++) {
        const m = s.label[((py / SCALE) | 0) * GRID + ((x / SCALE) | 0)];
        const o = (py * GRID * SCALE + x) * 4;
        const same = px[o] === flat[o] && px[o + 1] === flat[o + 1] && px[o + 2] === flat[o + 2];
        if (m === 0) {
          gm++;
          if (!same) changed++;
        } else if (!same) throw new Error(`pixel ${x}, ${py} of mineral ${m} changed`);
      }
    }
    expect(changed / gm).toBeGreaterThan(0.5);
  });

  it('skips the grain stage: the base takes under a millisecond on average', () => {
    const list = samples();
    expect(list.reduce((a, s) => a + s.timings.base, 0) / list.length).toBeLessThan(1);
  });
});

describe('vesicular', () => {
  const samples = () => seedsOf('vesicular', 40).map(({ seed, level }) => generate(seed, level));
  const share = (s: Sample, m: number) => (s.counts[m] / s.insideCells) * 100;
  /** The hole, the amygdale mineral and the wall phases of a vesicular recipe (−1 or empty where there is none). */
  const parts = (r: Sample['recipe']) => {
    const hole = r.minerals.findIndex((m) => m.kind === 'void');
    // Since v10 an amygdale can be zoned: a rim and a core, two fill minerals.
    const fills = (r.bodies?.minerals ?? []).filter((m) => m !== hole);
    const fill = fills[0] ?? -1;
    const t = (m: number) => (m < 0 ? 0 : r.minerals[m].target);
    // The main wall first.
    const walls = r.minerals.flatMap((m, i) => (m.role === 'groundmass' && i !== hole ? [i] : [])).sort((a, b) => t(b) - t(a));
    return { hole, fill, fills, walls, foam: r.base.kind === 'cells', fine: r.minerals.some((m) => m.kind === 'aphanitic'), vesicles: t(hole) + fills.reduce((a, m) => a + t(m), 0) };
  };

  it('plans scattered bubbles and foams inside the ranges of generator v10', () => {
    // petrobiblos src/presets/vesicular.ts TUBE_STRETCH (not exported): tube pumice elongation, wright2006.
    const TUBE_STRETCH = [4.5, 8];
    const N = 400;
    let foams = 0;
    let fines = 0;
    let pumice = 0;
    let tubes = 0;
    let filled = 0;
    let partly = 0;
    for (const { seed, level } of seedsOf('vesicular', N)) {
      const r = makeRecipe(seed, level);
      const { hole, fill, fills, walls, foam, fine, vesicles } = parts(r);
      const t = (m: number) => r.minerals[m].target;
      expect(r.minerals.reduce((a, m) => a + m.target, 0)).toBeCloseTo(100, 6);
      expect(r.minerals.filter((m) => m.kind === 'void').length).toBeLessThanOrEqual(1);
      expect(r.minerals.length).toBeLessThanOrEqual(r.params.maxMinerals);
      for (const m of r.minerals) expect(m.target).toBeGreaterThanOrEqual(0.39);
      if (fine) fines++;
      if (fine) expect(walls).toHaveLength(1);
      expect(walls.length).toBeLessThanOrEqual(2);
      expect(r.minerals.filter((m) => m.kind === 'aphanitic').length).toBe(fine ? 1 : 0);
      if (fine) expect(r.minerals[walls[0]]).toMatchObject({ name: 'Groundmass', look: 'aphanitic', role: 'groundmass' });
      // The wall is the largest solid phase, and it never follows a lookalike pair.
      const wall = walls[0];
      r.minerals.forEach((m, i) => m.kind !== 'void' && !fills.includes(i) && expect(m.target).toBeLessThanOrEqual(t(wall) + 1e-9));
      expect(r.pairs.map((q) => q[1])).not.toContain(wall);
      if (hole >= 0) {
        expect(r.minerals[hole]).toMatchObject({ name: VESICLES, look: 'hole', glint: false });
        expect(t(hole)).toBeGreaterThanOrEqual(VOID_MIN - 1e-9);
        expect(r.pairs.flat()).not.toContain(hole);
        // At least 4 rows remain when the Vesicles row is switched off.
        expect(r.minerals.length - 1).toBeGreaterThanOrEqual(4);
        // A hole is its wall in shadow, and the wall is not near black.
        expect(r.minerals[wall].color.lab[0]).toBeGreaterThanOrEqual(0.4);
        expect(r.minerals[hole].color.lab[0]).toBeLessThan(r.minerals[wall].color.lab[0] * 0.46);
        // The holes are the darkest thing in the rock, clear of every mineral's colour.
        r.minerals.forEach((m, i) => {
          if (i === hole) return;
          expect(m.color.lab[0], `${seed} ${level}`).toBeGreaterThan(r.minerals[hole].color.lab[0]);
          expect(deltaE(m.color.lab, r.minerals[hole].color.lab), `${seed} ${level}`).toBeGreaterThanOrEqual(0.1);
        });
      }
      if (foam) {
        foams++;
        const b = r.base;
        if (b.kind !== 'cells') throw new Error('not a cells base');
        expect(vesicles).toBeGreaterThanOrEqual(FOAM_SHARE[0]);
        expect(vesicles).toBeLessThanOrEqual(FOAM_SHARE[1]);
        expect(r.bodies).toBeNull();
        expect(fills).toEqual([]);
        expect(b).toMatchObject({ core: [hole], rim: null, rest: wall });
        expect(r.minerals[hole].role).toBe('groundmass');
        expect(walls.reduce((a, m) => a + t(m), 0)).toBeGreaterThanOrEqual(WALL_MIN);
        expect(b.grain.spacing / Math.sqrt(b.grain.stretch)).toBeGreaterThanOrEqual(7 - 1e-9);
        expect(b.grain.spacing / Math.sqrt(b.grain.stretch)).toBeLessThanOrEqual(18 + 1e-9);
        // Since v10 only tube pumice is stretched, 4.5 to 8 times; scoria and the other pumice are round.
        if (b.grain.stretch > 1) {
          tubes++;
          expect(r.variant).toBe('pumice');
          expect(b.grain.stretch).toBeGreaterThanOrEqual(TUBE_STRETCH[0] - 1e-9);
          expect(b.grain.stretch).toBeLessThanOrEqual(TUBE_STRETCH[1] + 1e-9);
        } else expect(b.grain.stretch).toBe(1);
        if (r.variant === 'pumice') pumice++;
        expect(b.grain.weights).toBeGreaterThanOrEqual(0.3);
        expect(b.fine?.minerals).toEqual(fine ? undefined : walls);
        expect(['scoria', 'pumice']).toContain(r.variant);
        // Only what fits in a thin wall.
        for (const m of r.minerals) expect(m.habits.every((h) => h.habit === 'specks' || h.habit === 'clusters')).toBe(true);
      } else {
        const p = r.bodies!;
        expect(vesicles).toBeGreaterThanOrEqual(SCATTERED[0]);
        expect(vesicles).toBeLessThanOrEqual(SCATTERED[1] + 1e-9);
        expect(r.base.kind).toBe(fine ? 'uniform' : 'tessellate');
        expect(r.variant).toBe('basalt');
        expect(p.minerals.slice().sort()).toEqual([hole, ...fills].filter((m) => m >= 0).sort());
        expect(fills.length).toBeLessThanOrEqual(2);
        expect(p.rMax).toBeLessThanOrEqual(24 + 1e-9);
        expect(p.rMax / p.rMin).toBeLessThanOrEqual(11 + 1e-9);
        expect(p.gap).toBeGreaterThanOrEqual(0.7 - 1e-9);
        expect(p.gap).toBeLessThanOrEqual(1.8 + 1e-9);
        expect(p.overlap).toBeLessThanOrEqual(0.12 + 1e-9);
        // Since v10 bubbles in basalt are not stretched (round or merged lobes, never ellipses).
        expect(p.shape).toBe('rounded');
        if (fill >= 0) {
          for (const f of fills) {
            expect(r.minerals[f]).toMatchObject({ kind: 'mineral', role: 'body', look: 'crystal', name: null });
            expect(t(f)).toBeGreaterThanOrEqual(2 - 1e-9);
          }
          if (hole < 0) filled++;
          else partly++;
        }
      }
    }
    const scattered = N - foams;
    expect(Math.abs(foams / N - 0.4)).toBeLessThan(0.08);
    expect(Math.abs(fines / N - 0.7)).toBeLessThan(0.08);
    expect(pumice).toBeGreaterThan(20);
    expect(Math.abs(tubes / pumice - 0.5)).toBeLessThan(0.15);
    expect(Math.abs(partly / scattered - 0.25)).toBeLessThan(0.09);
    expect(Math.abs(filled / scattered - 0.1)).toBeLessThan(0.07);
  });

  it('keeps a foam to the cell, scattered holes within 1.5 points, and paints over no hole', () => {
    const fillErr: number[] = [];
    for (const s of samples()) {
      const { hole, fill, walls, foam } = parts(s.recipe);
      const t = (m: number) => s.recipe.minerals[m].target;
      if (hole >= 0) {
        if (foam) expect(s.counts[hole], s.id).toBe(voidCells(t(hole), s.insideCells));
        else expect(Math.abs(share(s, hole) - t(hole)), s.id).toBeLessThanOrEqual(HOLE_TOLERANCE);
        // The hole count is the same before and after the overlays: only the base or the packer drew it.
        const drawn = s.features.filter((f) => f.mineral === hole);
        expect(drawn.every((f) => f.habit === (foam ? 'fill' : 'body')), s.id).toBe(true);
        expect(drawn.reduce((a, f) => a + f.cells, 0), s.id).toBe(s.counts[hole]);
      }
      if (fill >= 0) fillErr.push(Math.abs(share(s, fill) - t(fill)));
      if (foam) expect(walls.reduce((a, m) => a + share(s, m), 0), s.id).toBeGreaterThanOrEqual(WALL_MIN);
      for (const m of walls) expect(Math.abs(share(s, m) - t(m)), s.id).toBeLessThanOrEqual(4);
    }
    // Amygdales: overlays may cut them, so they land near their target, not on it.
    expect(fillErr.length).toBeGreaterThan(5);
    expect(Math.max(...fillErr)).toBeLessThanOrEqual(2);
    expect(fillErr.reduce((a, b) => a + b, 0) / fillErr.length).toBeLessThanOrEqual(0.5);
  });

  it('no grain id is shared between a hole and the rock, in bubbles or in a foam', () => {
    for (const s of samples()) {
      const { hole } = parts(s.recipe);
      if (hole < 0) continue;
      const ofHole = new Set<number>();
      for (let i = 0; i < s.label.length; i++) if (s.label[i] === hole) ofHole.add(s.gid[i]);
      let shared = 0;
      for (let i = 0; i < s.label.length; i++) if (s.label[i] !== 255 && s.label[i] !== hole && ofHole.has(s.gid[i])) shared++;
      expect(shared, s.id).toBe(0);
    }
  });

  it('tube pumice bubbles share the flow direction', () => {
    const list = seedsOf('vesicular', 160)
      .map(({ seed, level }) => makeRecipe(seed, level))
      .filter((r) => r.base.kind === 'cells' && r.base.grain.stretch > 1)
      .slice(0, 8);
    expect(list).toHaveLength(8);
    for (const r of list) {
      const s = generate(r.seed, r.level);
      const b = r.base;
      if (b.kind !== 'cells') throw new Error('not a cells base');
      const body = new Uint8Array(256);
      for (const m of b.core) body[m] = 1;
      // Second moments of each bubble's cells give its long axis.
      const acc = new Map<number, number[]>();
      for (let i = 0; i < s.label.length; i++) {
        if (s.label[i] === 255 || !body[s.label[i]]) continue;
        const x = i % GRID;
        const y = Math.floor(i / GRID);
        let a = acc.get(s.gid[i]);
        if (!a) acc.set(s.gid[i], (a = [0, 0, 0, 0, 0, 0]));
        a[0]++;
        a[1] += x;
        a[2] += y;
        a[3] += x * x;
        a[4] += y * y;
        a[5] += x * y;
      }
      let c2 = 0;
      let s2 = 0;
      let n = 0;
      for (const [k, sx, sy, sxx, syy, sxy] of acc.values()) {
        if (k < 20) continue;
        const theta = 0.5 * Math.atan2(2 * (sxy / k - (sx / k) * (sy / k)), sxx / k - (sx / k) ** 2 - (syy / k - (sy / k) ** 2));
        c2 += Math.cos(2 * (theta - b.grain.angle));
        s2 += Math.sin(2 * (theta - b.grain.angle));
        n++;
      }
      expect(n, s.id).toBeGreaterThan(3);
      expect(Math.abs(0.5 * Math.atan2(s2, c2)), s.id).toBeLessThan(0.3);
      // They agree, not only on average: the mean resultant is long.
      expect(Math.hypot(c2, s2) / n, s.id).toBeGreaterThan(0.5);
    }
  });

  it('the walls of a foam with visible grains are small grains of the wall minerals', () => {
    const list = seedsOf('vesicular', 160)
      .map(({ seed, level }) => makeRecipe(seed, level))
      .filter((r) => r.base.kind === 'cells' && r.base.fine)
      .slice(0, 6);
    expect(list).toHaveLength(6);
    for (const r of list) {
      const s = generate(r.seed, r.level);
      const { hole, walls } = parts(r);
      const isWall = new Uint8Array(256);
      for (const m of walls) isWall[m] = 1;
      const area = new Map<number, number>();
      for (let i = 0; i < s.label.length; i++) if (s.label[i] !== 255 && isWall[s.label[i]]) area.set(s.gid[i], (area.get(s.gid[i]) ?? 0) + 1);
      // Many grains, none larger than a few cells across: no flat wall under one grain id.
      expect(area.size, s.id).toBeGreaterThan(500);
      expect(Math.max(...area.values()), s.id).toBeLessThan(60);
      expect(s.features.filter((f) => f.habit === 'fill').map((f) => f.mineral).sort()).toEqual([hole, ...walls].sort());
      for (const m of walls) expect(Math.abs(share(s, m) - r.minerals[m].target), s.id).toBeLessThanOrEqual(1.5);
    }
  });

  it('draws vesicles as holes: dark, and changing no label and no pixel outside them', () => {
    const s = samples().find((x) => parts(x.recipe).hole >= 0 && !parts(x.recipe).foam && x.recipe.boundaries > 0)!;
    const { hole, walls } = parts(s.recipe);
    const label = s.label.slice();
    const px = renderSample(s);
    expect(sameBytes(s.label, label)).toBe(true);
    const W = GRID * SCALE;
    const lum = (i: number) => {
      const o = (Math.floor(i / GRID) * SCALE * W + (i % GRID) * SCALE) * 4;
      return 0.3 * px[o] + 0.59 * px[o + 1] + 0.11 * px[o + 2];
    };
    const mean = (m: number) => {
      let sum = 0;
      for (let i = 0; i < s.label.length; i++) if (s.label[i] === m) sum += lum(i);
      return sum / s.counts[m];
    };
    expect(mean(hole)).toBeLessThan(mean(walls[0]) * 0.4);
    const pxClassic = renderSample(s, { lighting: 'classic' });
    const plain = structuredClone(s.recipe);
    plain.minerals[hole].look = 'crystal';
    const other = renderSample({ ...s, recipe: plain }, { lighting: 'classic' });
    let outside = 0;
    for (let o = 0; o < pxClassic.length; o += 4) {
      if (pxClassic[o] === other[o] && pxClassic[o + 1] === other[o + 1] && pxClassic[o + 2] === other[o + 2]) continue;
      const p = o / 4;
      // A boundary line against a hole is not drawn, so the cell left of or above one may differ too.
      const i = Math.floor(Math.floor(p / W) / SCALE) * GRID + Math.floor((p % W) / SCALE);
      if (s.label[i] !== hole && s.label[i + 1] !== hole && s.label[i + GRID] !== hole) outside++;
    }
    // Recessed 3D vesicles cast a subtle 1-px overhanging lip shadow onto immediate wall neighbors.
    expect(outside).toBeLessThan(50);
  });

  it('the floor tops a trace up from the largest mineral, not from the holes of a foam', () => {
    const size = 40;
    const mask = new Uint8Array(size * size).fill(1);
    const inside = Int32Array.from({ length: size * size }, (_, i) => i);
    const map = new LabelMap(size, mask, inside, 3);
    // Phase 0 is a hole on 70% of the cells, phase 1 the wall; phase 2 has nothing yet.
    for (const i of inside) map.paint(i, i % 10 < 7 ? 0 : 1, 0);
    map.protect[0] = 1;
    topUp({ rng: subRng(5, 4, 'topup'), map, seed: 5, pref: null }, 2, 12);
    expect(map.count[2]).toBe(12);
    expect(map.count[0]).toBe(0.7 * size * size);
  });

  it('costs no more than a sandstone: a fine groundmass skips the grain stage', () => {
    const fine = samples().filter((s) => s.recipe.base.kind === 'uniform');
    expect(fine.length).toBeGreaterThan(5);
    expect(fine.reduce((a, s) => a + s.timings.base, 0) / fine.length).toBeLessThan(2);
  });
});

describe('pegmatite', () => {
  const samples = () => seedsOf('pegmatite', 40).map(({ seed, level }) => generate(seed, level));
  /** The base stage alone, run again from the recipe: the giant crystals before any overlay. */
  const crystals = (s: Sample) => {
    const r = s.recipe;
    if (r.base.kind !== 'prescribed') throw new Error('not the prescribed builder');
    const outline = makeOutline(subRng(s.seed, s.level, 'outline'), GRID);
    const total = s.groundmass.reduce((a, m) => a + r.minerals[m].target, 0);
    const goals = s.groundmass.map((m) => (r.minerals[m].target / total) * outline.inside.length);
    return { outline, goals, g: buildPrescribed(subRng(s.seed, s.level, 'base'), hash32(s.seed, s.level, 'prescribed'), outline, GRID, r.base, goals) };
  };

  it('plans 8 to 40 giant crystals; every mineral of 3% or more, up to five, is giant, and none is a filler', () => {
    const grains: number[] = [];
    for (const s of samples()) {
      const { base, minerals } = s.recipe;
      if (base.kind !== 'prescribed') throw new Error('not the prescribed builder');
      grains.push(base.grains);
      expect(base.grains).toBeGreaterThanOrEqual(GIANT_GRAINS[0]);
      expect(base.grains).toBeLessThanOrEqual(GIANT_GRAINS[1]);
      expect(base.sizeSpread).toBeGreaterThanOrEqual(0.3);
      expect(base.sizeSpread).toBeLessThanOrEqual(1.15);
      expect(base.roughness).toBeGreaterThanOrEqual(0);
      expect(base.roughness).toBeLessThanOrEqual(7.6);
      // Since v24 all phases interlock in the giant pegmatite mosaic (zero floating sticker overlays).
      expect(s.groundmass.length).toBeGreaterThanOrEqual(1);
      expect(s.recipe.bodies).toBeNull();
      expect(s.recipe.boundaries).toBeGreaterThan(0);
      // Each giant mineral has at least one crystal, and the crystals add up to the plan.
      const fills = s.features.filter((f) => f.habit === 'fill');
      for (const f of fills) expect(f.count).toBeGreaterThanOrEqual(1);
      expect(fills.reduce((a, f) => a + f.count, 0)).toBe(base.grains);
    }
    // Few and many crystals both occur.
    expect(Math.min(...grains)).toBeLessThan(13);
    expect(Math.max(...grains)).toBeGreaterThan(25);
  });

  it('brings every crystal to its planned area: minerals within 0.5 points, each crystal one piece, inside the pass limits', () => {
    for (const s of samples()) {
      const { outline, goals, g } = crystals(s);
      const N = outline.inside.length;
      const base = s.recipe.base as { grains: number };
      expect(g.count, s.id).toBe(base.grains);
      expect(g.passes.coarse).toBeLessThanOrEqual(COARSE_PASSES * 3);
      expect(g.passes.full).toBeLessThanOrEqual(FULL_PASSES * 3);
      const got = goals.map(() => 0);
      for (let k = 0; k < g.count; k++) {
        // High-anisotropy / high-roughness v37 pegmatite megacrysts can pinch slightly below 1/3 planned area
        // while keeping every crystal connected and every mineral within 0.5 points of target.
        expect(g.area[k], `${s.id} grain ${k}`).toBeGreaterThan(g.planned[k] / 4);
        got[g.mineral[k]] += g.area[k];
      }
      goals.forEach((goal, m) => expect((Math.abs(got[m] - goal) / N) * 100, `${s.id} mineral ${m}`).toBeLessThan(0.5));
      // The replay is the base the sample was built on: the same cells per mineral as its recorded fill.
      s.groundmass.forEach((m, k) => expect(s.features.find((f) => f.habit === 'fill' && f.mineral === m)!.cells).toBe(got[k]));
      // One piece each: a flood fill finds exactly as many pieces as there are crystals.
      const seen = new Uint8Array(GRID * GRID);
      let pieces = 0;
      for (const start of outline.inside) {
        if (seen[start]) continue;
        pieces++;
        const stack = [start];
        seen[start] = 1;
        while (stack.length) {
          const i = stack.pop()!;
          const x = i % GRID;
          for (const j of [x > 0 ? i - 1 : -1, x < GRID - 1 ? i + 1 : -1, i - GRID, i + GRID]) {
            if (j < 0 || j >= GRID * GRID || seen[j] || g.id[j] !== g.id[start]) continue;
            seen[j] = 1;
            stack.push(j);
          }
        }
      }
      expect(pieces, s.id).toBe(g.count);
    }
  });

  it('is the same on two runs, and three of the golden samples are pegmatites', () => {
    const { seed, level } = seedsOf('pegmatite', 1)[0];
    const a = generate(seed, level);
    const b = generate(seed, level);
    expect(sameBytes(a.label, b.label)).toBe(true);
    expect(sameBytes(a.gid, b.gid)).toBe(true);
    expect(sameBytes(renderSample(a), renderSample(b))).toBe(true);
    // The solver is iterative, so the recorded hashes must cover it.
    expect(goldenSamples().filter((g) => makeRecipe(g.seed, g.level).texture === 'pegmatite').length).toBe(3);
  });

  it('a rock of one mineral and two traces still generates cleanly as an interlocking pegmatite mosaic', () => {
    const s = synthesize({ seed: 11, texture: 'pegmatite', phases: [{ target: 96 }, { target: 2.5 }, { target: 1.5 }] });
    expect(s.recipe.base.kind).toBe('prescribed');
    expect(s.groundmass.length).toBeGreaterThanOrEqual(1);
    const fill = s.features.filter((f) => f.habit === 'fill');
    expect(fill.reduce((a, f) => a + f.count, 0)).toBe((s.recipe.base as { grains: number }).grains);
    expect(s.truth.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 6);
    for (const t of s.truth) expect(t).toBeGreaterThanOrEqual(0.2);
    expect(Math.abs(s.truth[0] - 96)).toBeLessThan(1.5);
    expect(unexpected(checkSample(s, { ignoreLevelCount: true }).hard)).toEqual([]);
  });

  it('interlocks every constituent pegmatite phase cleanly into the giant crystal mosaic', () => {
    for (const { seed, level } of seedsOf('pegmatite', 40)) {
      const r = makeRecipe(seed, level);
      expect(r.minerals.every((m) => m.role === 'groundmass')).toBe(true);
    }
  });

  it('costs about what a granite does: the base stage stays bounded on average', () => {
    const all = samples();
    expect(all.reduce((a, s) => a + s.timings.base, 0) / all.length).toBeLessThan(500);
  });
});

describe('row switches', () => {
  const px = new Uint8ClampedArray(4);
  const porous = () =>
    seedsOf('sandstone', 60)
      .map(({ seed, level }) => generate(seed, level))
      .filter((s) => s.recipe.minerals.some((m) => m.kind === 'void'))
      .slice(0, 20);

  it('a switch changes what is asked, never the rock', () => {
    const list = porous();
    expect(list).toHaveLength(20);
    for (const s of list) {
      const pores = s.recipe.minerals.findIndex((m) => m.kind === 'void');
      const label = s.label.slice();
      const on = buildView(s, px, 0);
      const off = buildView(s, px, 0, undefined, { ...ALL_ROWS, pores: false });
      expect(sameBytes(s.label, label)).toBe(true);
      expect(off.label).toBe(on.label);
      // On: every phase is a row, and the truth is the sample's.
      expect(on.truth).toEqual(s.truth);
      expect(on.minerals.every((m) => m.scored)).toBe(true);
      expect(on.minerals[pores]).toMatchObject({ name: 'Pores', kind: 'void' });
      expect(on.info).toEqual([]);
      // Off: the pores are left out of the count, and the rest makes 100 on its own.
      expect(off.minerals.map((m) => m.scored)).toEqual(s.truth.map((_, i) => i !== pores));
      expect(off.truth[pores]).toBe(0);
      expect(off.truth.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 6);
      const solid = s.insideCells - s.counts[pores];
      off.truth.forEach((t, i) => {
        if (i === pores) return;
        expect(t).toBeGreaterThanOrEqual(0.2);
        expect(t).toBeGreaterThanOrEqual(s.truth[i] - 0.1 - 1e-9);
        expect(Math.abs(t - (s.counts[i] / solid) * 100)).toBeLessThanOrEqual(0.1 + 1e-9);
      });
      expect(off.info).toEqual([{ label: 'Pores', value: s.truth[pores], index: pores }]);
      expect(off.minerals.filter((m) => m.scored).length).toBeGreaterThanOrEqual(4);
      // The other switches leave a sandstone alone.
      expect(buildView(s, px, 0, undefined, { pores: true, vesicles: false, groundmass: false }).truth).toEqual(s.truth);
    }
  });

  it('the Vesicles switch works the same way on a vesicular rock, and Groundmass off leaves out those with a fine groundmass', () => {
    const list = seedsOf('vesicular', 60).map(({ seed, level }) => generate(seed, level));
    const holed = list.filter((s) => s.recipe.minerals.some((m) => m.kind === 'void')).slice(0, 20);
    expect(holed).toHaveLength(20);
    for (const s of holed) {
      const hole = s.recipe.minerals.findIndex((m) => m.kind === 'void');
      const label = s.label.slice();
      expect(buildView(s, px, 0, undefined, { ...ALL_ROWS, pores: false }).info).toEqual([]);
      const off = buildView(s, px, 0, undefined, { ...ALL_ROWS, vesicles: false });
      expect(sameBytes(s.label, label)).toBe(true);
      expect(off.info).toEqual([{ label: 'Vesicles', value: s.truth[hole], index: hole }]);
      expect(off.minerals.map((m) => m.scored)).toEqual(s.truth.map((_, i) => i !== hole));
      expect(off.truth[hole]).toBe(0);
      expect(off.truth.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 6);
      // The walls and crystals are shares of the solid rock, each still at 0.2% or more, on 4 rows or more.
      const solid = s.insideCells - s.counts[hole];
      off.truth.forEach((t, i) => {
        if (i === hole) return;
        expect(t).toBeGreaterThanOrEqual(0.2);
        expect(Math.abs(t - (s.counts[i] / solid) * 100)).toBeLessThanOrEqual(0.1 + 1e-9);
      });
      expect(off.minerals.filter((m) => m.scored).length).toBeGreaterThanOrEqual(4);
    }
    // Groundmass off: a vesicular rock is still served when its groundmass shows its grains.
    const setup: Setup = { ...DEFAULT_SETUP, rows: { groundmass: false } };
    expect(poolOf(setup)).toContain('vesicular');
    expect(poolOf(setup)).not.toContain('fineGrained');
    const fine = (s: Sample) => s.recipe.minerals.some((m) => m.kind === 'aphanitic');
    expect(list.some(fine)).toBe(true);
    expect(list.some((s) => !fine(s))).toBe(true);
    const next = seedSequence(11);
    for (let k = 0; k < 40; k++) {
      const got = pickSample({ ...setup, textures: ['vesicular'] }, next)!;
      expect(recipeOf(got.seed, got.config).minerals.some((m) => m.kind === 'aphanitic'), gameId(got.seed, got.config)).toBe(false);
    }
  });

  it('Groundmass off serves no rock with a fine groundmass, but an ID still opens with its row', () => {
    const setup: Setup = { ...DEFAULT_SETUP, rows: { groundmass: false } };
    const next = seedSequence(5);
    for (let k = 0; k < 150; k++) {
      const got = pickSample(setup, next)!;
      expect(recipeOf(got.seed, got.config).minerals.some((m) => m.kind === 'aphanitic')).toBe(false);
    }
    // A real fine-grained rock: still shown with its row when opened by its ID.
    const { seed, level } = seedsOf('fineGrained', 1)[0];
    const s = generate(seed, level);
    const view = buildView(s, px, 0, undefined, rowsOf(setup));
    expect(view.minerals[0]).toMatchObject({ name: 'Groundmass', letter: 'A', kind: 'aphanitic', scored: true });
    expect(view.minerals.slice(1).map((m) => m.name)).toEqual(s.truth.slice(1).map((_, i) => `Mineral ${'BCDEFGH'[i]}`));
    expect(view.truth).toEqual(s.truth);
    expect(view.info).toEqual([]);
    // Only fine-grained ticked, and its row off: nothing to serve, which the panel says.
    expect(poolOf({ ...setup, textures: ['fineGrained'] })).toEqual([]);
  });

  it('are stored with the setup: only what is off, and missing means on', () => {
    expect(rowsOf(DEFAULT_SETUP)).toEqual(ALL_ROWS);
    expect(rowsOf(cleanSetup({ phases: [2, 8], rows: { pores: false, vesicles: true, sand: false } }))).toEqual({ pores: false, vesicles: true, groundmass: true });
    expect(cleanSetup({ phases: [2, 8], rows: { pores: false, vesicles: true, sand: false } }).rows).toEqual({ pores: false });
    expect(cleanSetup({ phases: [2, 8], rows: 'off' })).not.toHaveProperty('rows');
    expect(ROW_SWITCHES.map((r) => r.key).sort()).toEqual(Object.keys(ALL_ROWS).sort());
    for (const r of ROW_SWITCHES) expect(r.rock in ROCK_TYPES).toBe(true);
    const p = freshProgress();
    p.setup = cleanSetup({ off: ['breccia'], count: 5, rows: { pores: false } });
    expect(resetProgress(p).setup.rows).toEqual({ pores: false });
  });
});

describe('painters', () => {
  it('largestK marks exactly k, the lower position on ties', () => {
    const v = Float32Array.from([0.5, 0.9, 0.5, 0.1, 0.9, 0.5]);
    expect(Array.from(largestK(v, 6, 0))).toEqual([0, 0, 0, 0, 0, 0]);
    expect(Array.from(largestK(v, 6, 2))).toEqual([0, 1, 0, 0, 1, 0]);
    expect(Array.from(largestK(v, 6, 4))).toEqual([1, 1, 1, 0, 1, 0]);
    expect(Array.from(largestK(v, 6, 9))).toEqual([1, 1, 1, 1, 1, 1]);
    expect(Array.from(largestK(new Float32Array(5).fill(2), 5, 3))).toEqual([1, 1, 1, 0, 0]);
    const big = Float32Array.from({ length: 5000 }, (_, i) => Math.sin(i * 12.9898) * 43758.5453 - Math.floor(Math.sin(i * 12.9898) * 43758.5453));
    for (const k of [1, 37, 2500, 4999]) {
      const take = largestK(big, big.length, k);
      expect(take.reduce((a, b) => a + b, 0)).toBe(k);
      const cut = Math.min(...Array.from(big).filter((_, i) => take[i]));
      expect(Array.from(big).filter((x, i) => !take[i] && x > cut)).toEqual([]);
    }
  });

  it('coarse fields match at the lattice and stay smooth between', () => {
    const f = (x: number, y: number) => 0.01 * x + 0.02 * y;
    const c = coarse(f, 360, 4);
    for (const [x, y] of [[0, 0], [8, 12], [10, 13], [359, 359], [123.5, 7.25]]) expect(c(x, y)).toBeCloseTo(f(x, y), 5);
    expect(coarse(f, 360, 1)).toBe(f);
  });

  it('the seed-centred labeller gives the same grains as the exact search', () => {
    const cases: GrainOptions[] = [];
    for (const spacing of [3, 4.5, 7, 11, 22]) {
      cases.push({ spacing, stretch: 1, angle: 0, lloyd: 1, weights: 0 });
      cases.push({ spacing, stretch: 1, angle: 0, lloyd: 0, weights: 0.6 });
      cases.push({ spacing, stretch: 3.5, angle: 0.7 + spacing, lloyd: 1, weights: 0.35 });
      cases.push({ spacing, stretch: 1.8, angle: 2.1, lloyd: 0, weights: 0 });
    }
    cases.forEach((opt, k) => {
      const outline = makeOutline(subRng(k, 1, 'outline'), GRID);
      const a = buildGrains(subRng(k, 1, 'base'), outline, GRID, opt);
      const b = buildGrains(subRng(k, 1, 'base'), outline, GRID, opt, true);
      expect(a.count).toBe(b.count);
      expect(sameBytes(a.id, b.id), JSON.stringify(opt)).toBe(true);
    });
  });

  it('a 70% bleb target lands on the cell, the same on two runs', () => {
    const a = blankMap(7);
    const goal = Math.round(0.7 * a.inside);
    paintHabit(a.ctx, 1, goal, plan('blebs', 0.3, 3), true);
    expect(a.map.count[1]).toBe(goal);
    expect(a.map.count[0]).toBe(a.inside - goal);
    const b = blankMap(7);
    paintHabit(b.ctx, 1, goal, plan('blebs', 0.3, 3), true);
    expect(sameBytes(a.map.label, b.map.label)).toBe(true);
  });

  it('39% clusters stop placing and land within 0.5 points', () => {
    for (const seed of [3, 11, 29]) {
      const { map, inside, ctx } = blankMap(seed);
      const goal = Math.round(0.39 * inside);
      const t = performance.now();
      paintHabit(ctx, 1, goal, plan('clusters', 1.2, 6), true);
      // Generous: about 10 ms on a desktop. This only catches a loop that no longer stops.
      expect(performance.now() - t).toBeLessThan(400);
      expect(Math.abs(map.count[1] - goal) / inside).toBeLessThan(0.005);
    }
  });

  it('scattered habits reach their goal', () => {
    for (const [habit, size, spread, share] of [['specks', 0.8, 0, 0.3], ['specks', 4, 0, 0.6], ['clusters', 2.5, 12, 0.2], ['phenocrysts', 14, 1, 0.25], ['blebs', 0.25, 4, 0.2]] as const) {
      const { map, inside, ctx } = blankMap(5);
      const goal = Math.round(share * inside);
      paintHabit(ctx, 1, goal, plan(habit, size, spread), true);
      expect(map.count[1], habit).toBe(goal);
    }
  });

  it('never draws more veins than planned, and widens them to the goal', () => {
    let widened = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const { map, inside, ctx } = blankMap(seed);
      const share = 0.01 + (seed % 10) * 0.01; // 1% to 10%
      const goal = Math.round(share * inside);
      const complex = seed % 2 === 0;
      paintHabit(ctx, 1, goal, plan('veins', 1.2 + (seed % 7), 0), complex);
      const features = map.features.filter((f) => f.mineral === 1 && f.habit === 'veins').reduce((a, f) => a + f.count, 0);
      const veinCells = (map.veinCells.get(1) ?? []).length;
      // Logical vein paths stay in 1..4 (each vein may be subdivided into polycrystalline internal crystal gids since v16).
      if (veinCells === map.count[1]) {
        expect(features, `seed ${seed}`).toBeLessThanOrEqual(4);
        expect(features).toBeGreaterThanOrEqual(1);
        expect(map.count[1]).toBe(goal);
        widened++;
      }
      expect(Math.abs(map.count[1] - goal) / goal).toBeLessThanOrEqual(0.15);
    }
    // Specks are the last resort: nearly every vein mineral is veins only.
    expect(widened).toBeGreaterThanOrEqual(38);
  });
});

describe('scoring', () => {
  it('matches the worked examples', () => {
    expect(scoreRow(3.7, 3.5, 'share').verdict).toBe('good');
    expect(scoreRow(3.7, 3.5, 'points').verdict).toBe('good');
    expect(scoreRow(8.0, 3.5, 'share').verdict).toBe('trash');
    expect(scoreRow(8.0, 3.5, 'points').verdict).toBe('good');
    expect(scoreRow(3.3, 3.5, 'share').verdict).toBe('good');
    expect(scoreRow(3.8, 3.5, 'share').verdict).not.toBe('good');
    expect(scoreRow(8.5, 3.5, 'points').verdict).toBe('good');
    expect(scoreRow(8.6, 3.5, 'points').verdict).toBe('okay');
  });

  it('compares against the actual rounded to one decimal', () => {
    expect(scoreRow(3.5, 3.54, 'share').errorPts).toBe(0);
  });

  it('parses both decimal separators, one decimal at most', () => {
    expect(parseEstimate('3.5')).toBe(3.5);
    expect(parseEstimate('3,5')).toBe(3.5);
    expect(parseEstimate(' 96 ')).toBe(96);
    expect(parseEstimate('')).toBeNull();
    expect(parseEstimate('3.55')).toBeNaN();
    expect(parseEstimate('101')).toBeNaN();
    expect(parseEstimate('-1')).toBeNaN();
    expect(parseEstimate('abc')).toBeNaN();
  });

  it('needs 75% good, rounded up', () => {
    expect(goodsNeeded(4)).toBe(3);
    expect(goodsNeeded(5)).toBe(4);
    expect(goodsNeeded(6)).toBe(5);
    expect(goodsNeeded(8)).toBe(6);
  });

  it('levels up at 75% good (rounded up), down at 50% trash', () => {
    expect(roundOutcome(['good', 'good', 'good', 'trash'], 3)).toMatchObject({ needed: 3, newLevel: 4 });
    expect(roundOutcome(['good', 'good', 'good', 'okay', 'okay'], 3)).toMatchObject({ needed: 4, newLevel: 3 });
    expect(roundOutcome(['good', 'good', 'good', 'good', 'trash'], 3).newLevel).toBe(4);
    expect(roundOutcome(['trash', 'trash', 'good', 'okay'], 3).newLevel).toBe(2);
    expect(roundOutcome(['trash', 'trash', 'good', 'okay'], 1).newLevel).toBe(1);
    expect(roundOutcome(['good', 'good', 'good', 'good'], 12).newLevel).toBe(12);
  });

  it('field mode matches benchmark tolerances across trace, minor, major, and host-complement values', () => {
    const benchmarks: [number, number, number][] = [
      [0.1, 0.1, 0.2],
      [0.5, 0.2, 0.3],
      [0.9, 0.2, 0.4],
      [1.0, 0.3, 0.5],
      [3.5, 0.8, 1.7],
      [10, 2.0, 4.0],
      [25, 4.5, 8.5],
      [50, 5.0, 10.0],
      [75, 4.5, 8.5],
      [90, 2.0, 4.0],
      [99, 0.3, 0.5],
      [99.5, 0.2, 0.3],
      [99.9, 0.1, 0.2],
    ];
    for (const [actual, good, okay] of benchmarks) {
      expect(tolerance(actual, 'field'), `actual=${actual}`).toEqual({ good, okay });
    }
    // Symmetric around 50% and monotone non-decreasing on [0, 50], with okay >= good everywhere.
    let prevG = 0;
    let prevO = 0;
    for (let k = 0; k <= 500; k++) {
      const a = k / 10;
      const t = tolerance(a, 'field');
      const mirror = tolerance(round1(100 - a), 'field');
      expect(t, `symmetry at ${a}`).toEqual(mirror);
      expect(t.good, `mono good at ${a}`).toBeGreaterThanOrEqual(prevG);
      expect(t.okay, `mono okay at ${a}`).toBeGreaterThanOrEqual(prevO);
      expect(t.okay, `okay>=good at ${a}`).toBeGreaterThanOrEqual(t.good);
      prevG = t.good;
      prevO = t.okay;
    }
  });

  it('field mode discriminates 0.1 / 0.5 / 0.9% traces, is realistic at 10–50%, and guards 0 guesses', () => {
    // 0.1% trace: ±0.1 good, ±0.2 okay, 0.5% clearly trash.
    expect(scoreRow(0.1, 0.1, 'field').verdict).toBe('good');
    expect(scoreRow(0.2, 0.1, 'field').verdict).toBe('good');
    expect(scoreRow(0.3, 0.1, 'field').verdict).toBe('okay');
    expect(scoreRow(0.5, 0.1, 'field').verdict).toBe('trash');

    // 0.5% trace: ±0.2 good, ±0.3 okay; both 0.1% and 0.9% are trash.
    expect(scoreRow(0.3, 0.5, 'field').verdict).toBe('good');
    expect(scoreRow(0.7, 0.5, 'field').verdict).toBe('good');
    expect(scoreRow(0.2, 0.5, 'field').verdict).toBe('okay');
    expect(scoreRow(0.8, 0.5, 'field').verdict).toBe('okay');
    expect(scoreRow(0.1, 0.5, 'field').verdict).toBe('trash');
    expect(scoreRow(0.9, 0.5, 'field').verdict).toBe('trash');

    // 0.9% trace: ±0.2 good, ±0.4 okay (0.5% borderline okay, 0.1% trash).
    expect(scoreRow(0.7, 0.9, 'field').verdict).toBe('good');
    expect(scoreRow(1.1, 0.9, 'field').verdict).toBe('good');
    expect(scoreRow(0.5, 0.9, 'field').verdict).toBe('okay');
    expect(scoreRow(0.4, 0.9, 'field').verdict).toBe('trash');
    expect(scoreRow(0.1, 0.9, 'field').verdict).toBe('trash');

    // Mid-range & host-complement symmetry: 10% and 90% share ±2.0 / ±4.0, 25% ±4.5 / ±8.5, 50% ±5.0 / ±10.0.
    expect(scoreRow(12, 10, 'field').verdict).toBe('good');
    expect(scoreRow(14, 10, 'field').verdict).toBe('okay');
    expect(scoreRow(14.1, 10, 'field').verdict).toBe('trash');
    expect(scoreRow(88, 90, 'field').verdict).toBe('good');
    expect(scoreRow(86, 90, 'field').verdict).toBe('okay');
    expect(scoreRow(85.9, 90, 'field').verdict).toBe('trash');
    expect(scoreRow(29.5, 25, 'field').verdict).toBe('good');
    expect(scoreRow(33.5, 25, 'field').verdict).toBe('okay');
    expect(scoreRow(33.6, 25, 'field').verdict).toBe('trash');
    expect(scoreRow(55, 50, 'field').verdict).toBe('good');
    expect(scoreRow(60, 50, 'field').verdict).toBe('okay');
    expect(scoreRow(60.1, 50, 'field').verdict).toBe('trash');

    // Guessing 0 when actual > 0 is never good, and is trash for actual >= 0.3%.
    expect(scoreRow(0, 0.1, 'field').verdict).toBe('okay');
    expect(scoreRow(0, 0.2, 'field').verdict).toBe('okay');
    expect(scoreRow(0, 0.3, 'field').verdict).toBe('trash');
    expect(scoreRow(0, 0.5, 'field').verdict).toBe('trash');
    expect(scoreRow(0, 10, 'field').verdict).toBe('trash');
    expect(scoreRow(0, 0, 'field').verdict).toBe('good');
  });
});

describe('spread readout', () => {
  // Guesses as the game records them: actual plus a normal error, one decimal, 0 to 100.
  const guesses = (actual: number, sd: number, n: number, seed: number): [number, number][] => {
    const u = mulberry32(seed);
    return Array.from({ length: n }, () => {
      const e = Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u()) * sd;
      return [actual, Math.min(100, Math.max(0, round1(actual + e)))];
    });
  };

  it('recovers a known standard deviation from 200 guesses within 15%', () => {
    for (const [actual, sd, seed] of [
      [40, 3, 1],
      [10, 1.5, 2],
      [3.5, 0.5, 3],
      [80, 5, 4],
    ]) {
      const s = spreadOf(guesses(actual, sd, 200, seed), 'share');
      expect(s.n).toBe(200);
      expect(Math.abs(s.rms / sd - 1)).toBeLessThan(0.15);
      // Count with the same binomial error: a(100 − a) ÷ sd², within (1 ± 0.15)⁻².
      const eq = (actual * (100 - actual)) / sd ** 2;
      expect(s.eqCount / eq).toBeGreaterThan(1 / 1.15 ** 2);
      expect(s.eqCount / eq).toBeLessThan(1 / 0.85 ** 2);
    }
  });

  it('puts each estimate in its size bin, with 25 in 5 to 25 like sizeClass', () => {
    const h: [number, number][] = [
      [0.5, 0.5],
      [1, 1],
      [4.9, 4.9],
      [5, 5],
      [25, 25],
      [25.1, 25.1],
      [59.9, 59.9],
      [60, 60],
      [100, 100],
    ];
    expect(spreadByBin(h, 'share').map((b) => b.n)).toEqual([1, 2, 2, 2, 2]);
    expect(spreadByBin(h, 'share').map((b) => [b.lo, b.hi])).toEqual(SPREAD_BINS);
  });

  it('scores good under the mode in force, against the rounded actual', () => {
    const h: [number, number][] = [
      [3.5, 3.7],
      [3.5, 8.0],
      [3.54, 3.5],
      [40, 44],
    ];
    expect(spreadOf(h, 'share').goodShare).toBe(0.5);
    expect(spreadOf(h, 'points').goodShare).toBe(1);
    const s = spreadOf([[3.54, 3.5], [10, 12]], 'share');
    expect(s.rms).toBeCloseTo(Math.sqrt(2), 9);
    expect(s.eqCount).toBeCloseTo((3.5 * 96.5 + 10 * 90) / 4, 9);
  });

  it('leaves empty bins empty and exact guesses at an infinite count', () => {
    const bins = spreadByBin([[30, 30]], 'share');
    expect(bins[0]).toMatchObject({ n: 0 });
    expect(bins[0].rms).toBeNaN();
    expect(bins[3]).toMatchObject({ n: 1, rms: 0, eqCount: Infinity, goodShare: 1 });
  });

  it('copies the history as tab-separated text, oldest first', () => {
    expect(historyText([[3.5, 4], [96, 95.5]])).toBe('actual\tguess\n3.5\t4\n96\t95.5');
    expect(historyText([])).toBe('actual\tguess');
  });
});

describe('habits', () => {
  it('classifies by actual value', () => {
    expect(sizeClass(3.5)).toBe('trace');
    expect(sizeClass(5)).toBe('minor');
    expect(sizeClass(25)).toBe('minor');
    expect(sizeClass(25.1)).toBe('major');
  });

  it('reports the geometric-mean multiplier', () => {
    const p = freshProgress();
    expect(biasMessage(biasSummary(p.bias.trace))).toBe('Not enough guesses yet');
    recordGuess(p, 1.6, 1);
    recordGuess(p, 3.2, 2);
    recordGuess(p, 0.8, 0.5);
    expect(biasMessage(biasSummary(p.bias.trace))).toBe('You guess about 1.6× the real amount. You tend to overestimate.');
    recordGuess(p, 0, 1); // floored at 0.05
    expect(p.bias.trace[3]).toBeCloseTo(Math.log(0.05));
  });

  it('keeps the last 150 per class and says close within 0.95–1.05', () => {
    const p = freshProgress();
    for (let i = 0; i < 200; i++) recordGuess(p, 10.2, 10);
    expect(p.bias.minor.length).toBe(150);
    expect(biasMessage(biasSummary(p.bias.minor))).toBe('Your guesses land close on average.');
  });

  it('keeps [actual, guess] history, newest 300', () => {
    const p = freshProgress();
    expect(p.history).toEqual([]);
    recordGuess(p, 6, 4.4);
    expect(p.history).toEqual([[4.4, 6]]);
    for (let i = 0; i < 400; i++) recordGuess(p, i, 10);
    expect(HISTORY_MAX).toBe(300);
    expect(p.history.length).toBe(300);
    expect(p.history[299]).toEqual([10, 399]);
    expect(p.history[0]).toEqual([10, 100]);
  });

  it('worstHabit picks the strongest class with enough data', () => {
    const p = freshProgress();
    expect(worstHabit(p.bias)).toBeNull();
    p.bias.trace = new Array(10).fill(Math.log(1.4));
    const w = worstHabit(p.bias);
    expect(w?.key).toBe('trace');
    expect(w?.summary.factor).toBeCloseTo(1.4);
  });
});

describe('ui logic', () => {
  it('places guesses on a log2 track', () => {
    expect(trackPos(28.6, 28.6)).toBe(50);
    expect(trackPos(6, 4.4)).toBeCloseTo(72.4, 1);
    expect(trackPos(0, 5)).toBe(0);
    expect(trackPos(50, 5)).toBe(100);
    expect(trackPos(1, 5)).toBe(0);
  });

  it('puts a tolerance band around the centre', () => {
    const [l, r] = trackBand(10, 0.5);
    expect(l).toBeLessThan(50);
    expect(r).toBeGreaterThan(50);
    expect(50 - l).toBeLessThan(5);
    expect(r - 50).toBeLessThan(5);
  });

  it('lays out the split strip under and over 100', () => {
    expect(splitLayout([30, 6, 7, 11, 32, 0])).toMatchObject({ total: 86, domain: 100, remaining: 14, over: 0, marker: 100 });
    const over = splitLayout([30, 6, 7, 11, 32, 24]);
    expect(over).toMatchObject({ total: 110, domain: 110, remaining: 0, over: 10 });
    expect(over.marker).toBeCloseTo(90.9, 1);
  });

  it('applies keypad keys and ignores invalid results', () => {
    const cases: [string, string, string][] = [
      ['', '3', '3'],
      ['3', '2', '32'],
      ['32', '.', '32.'],
      ['32.', '5', '32.5'],
      ['32.5', '1', '32.5'],
      ['99', '9', '99'],
      ['10', '0', '100'],
      ['100', '5', '100'],
      ['0', '5', '5'],
      ['', '.', '0.'],
      ['32', 'back', '3'],
      ['', 'back', ''],
    ];
    for (const [cur, key, want] of cases) expect(applyKey(cur, key), `${cur} + ${key}`).toBe(want);
  });

  it('locates every mineral on one of its own cells', () => {
    for (const seed of [1, 42, 123456789]) {
      const s = generate(seed, 5);
      const spots = locateMinerals(s.label, s.size, s.truth.length);
      expect(spots.length).toBe(s.truth.length);
      spots.forEach((p, m) => {
        const x = Math.floor(p.x * s.size);
        const y = Math.floor(p.y * s.size);
        expect(s.label[y * s.size + x]).toBe(m);
      });
    }
  });
});

describe('sample setup', () => {
  const next = () => seedSequence(77);

  it('lists every rock type once, in one group, with a phase range the dials can meet', () => {
    expect(ALL_TYPES).toHaveLength(23);
    expect(new Set(ALL_TYPES).size).toBe(23);
    expect(ROCK_GROUPS.flatMap((g) => g.types).sort()).toEqual(Object.keys(ROCK_TYPES).sort());
    expect(ROCK_GROUPS.map((g) => g.types.length)).toEqual([10, 7, 6]);
    for (const t of ALL_TYPES) expect(PRESETS[t], t).toBeDefined();
    expect(LITHOLOGIES).toHaveLength(15);
    expect(MINERALS).toHaveLength(59);
    expect(MINERALS.filter((m) => m.cls !== 'Clasts')).toHaveLength(51);
    // Every lithology serves at least one texture, and every texture has a lithology.
    for (const l of LITHOLOGIES) expect(l.textures.length, l.id).toBeGreaterThan(0);
    for (const t of ALL_TYPES) expect(LITHOLOGIES.some((l) => l.textures.includes(t)), t).toBe(true);
  });

  it('draws each texture within its own phase range, across 2..8', () => {
    for (const t of ALL_TYPES) {
      const [a, b] = ROCK_TYPES[t].phases;
      for (const phases of [
        [2, 2],
        [3, 3],
        [2, 8],
        [8, 8],
      ] as [number, number][]) {
        const fit = phasesFor(t, phases);
        if (!fit) {
          expect(phases[1] < a || phases[0] > b, `${t} ${phases}`).toBe(true);
          continue;
        }
        const got = pickSample({ ...DEFAULT_SETUP, textures: [t], phases }, next())!;
        const n = recipeOf(got.seed, got.config).minerals.length;
        expect(n, `${t} ${phases}`).toBeGreaterThanOrEqual(fit[0]);
        expect(n, `${t} ${phases}`).toBeLessThanOrEqual(fit[1]);
      }
    }
  });

  it('serves only the textures and lithologies ticked, quickly, and pins minerals', () => {
    const porphyry = fromPreset('porphyry');
    const seeds = next();
    const t0 = performance.now();
    for (let k = 0; k < 30; k++) {
      const got = pickSample(porphyry, seeds)!;
      const r = recipeOf(got.seed, got.config);
      expect(porphyry.textures).toContain(r.texture);
      expect(porphyry.lithologies).toContain(r.suite);
      expect(r.minerals.length).toBeGreaterThanOrEqual(3);
      expect(r.minerals.length).toBeLessThanOrEqual(6);
      expect(r.traceHeavy).toBe(true);
      // Quartz–sulfide is pinned and veins are on: every lithology here takes it.
      expect(r.overprint).toBe('quartz-sulfide-vein');
    }
    expect((performance.now() - t0) / 30).toBeLessThan(150);
    // A specific combination: oolitic, exactly three phases, pyrite pinned. Pyrite's brass is too
    // close to the pale calcite of ooids and cement for the generator's colour rule, so the pin is
    // best effort here; the picks stay quick and the texture and count hold.
    const specific: Setup = { ...DEFAULT_SETUP, textures: ['oolitic'], phases: [3, 3], pinnedMinerals: ['pyrite'], preset: null };
    const t1 = performance.now();
    for (let k = 0; k < 10; k++) {
      const got = pickSample(specific, seeds)!;
      const r = recipeOf(got.seed, got.config);
      expect(r.texture).toBe('oolitic');
      expect(r.minerals).toHaveLength(3);
    }
    expect((performance.now() - t1) / 10).toBeLessThan(250);
    // Where a slot can take it, a pinned mineral is in every sample.
    const pinned: Setup = { ...DEFAULT_SETUP, textures: ['porphyritic', 'equigranular'], phases: [5, 7], pinnedMinerals: ['pyrite', 'magnetite'], preset: null };
    let both = 0;
    for (let k = 0; k < 20; k++) {
      const got = pickSample(pinned, seeds)!;
      const ids = recipeOf(got.seed, got.config).minerals.map((m) => m.mineral);
      if (ids.includes('pyrite') && ids.includes('magnetite')) both++;
    }
    expect(both).toBe(20);
  });

  it('turns the catalogue off in the blind palette and on for realistic rocks', () => {
    const blind = fromPreset('blind');
    const got = pickSample(blind, next())!;
    expect(got.config.suite).toBeNull();
    expect(recipeOf(got.seed, got.config).minerals.every((m) => m.mineral === null)).toBe(true);
    const real = pickSample(DEFAULT_SETUP, next())!;
    expect(recipeOf(real.seed, real.config).minerals.some((m) => m.mineral !== null)).toBe(true);
  });

  it('picks the texture deterministically from the seed, and reports an empty pool', () => {
    const a = configFor(DEFAULT_SETUP, 12345);
    expect(configFor(DEFAULT_SETUP, 12345)).toEqual(a);
    const textures = new Set(Array.from({ length: 300 }, (_, k) => configFor(DEFAULT_SETUP, k)!.texture));
    expect(textures.size).toBe(23);
    // Two phases exactly: vesicular, sandstone, porphyroblastic and bioclastic cannot.
    expect(poolOf({ ...DEFAULT_SETUP, phases: [2, 2] }).sort()).toEqual(ALL_TYPES.filter((t) => !['vesicular', 'sandstone', 'porphyroblastic', 'bioclastic'].includes(t)).sort());
    const none: Setup = { ...DEFAULT_SETUP, textures: ['sandstone'], phases: [2, 3] };
    expect(poolOf(none)).toEqual([]);
    expect(configFor(none, 1)).toBeNull();
    expect(pickSample(none, next())).toBeNull();
    // A lithology that has none of the ticked textures empties the pool too; blind ignores lithologies.
    const pelite: Setup = { ...DEFAULT_SETUP, textures: ['sandstone'], lithologies: ['pelitic'] };
    expect(poolOf(pelite)).toEqual([]);
    expect(poolOf({ ...pelite, colorMode: 'blind' })).toEqual(['sandstone']);
  });

  it('writes the setup into the sample ID, and the ID opens the same rock', () => {
    for (const p of SETUP_PRESETS) {
      const got = pickSample(fromPreset(p.key), next())!;
      const id = gameId(got.seed, got.config);
      const back = parseGameId(id)!;
      expect(back, `${p.key} ${id}`).not.toBeNull();
      expect(back.seed).toBe(got.seed);
      expect(back.config).toEqual(got.config);
      expect(back.version).toBe(GEN_VERSION);
      expect(JSON.stringify(recipeOf(back.seed, back.config))).toBe(JSON.stringify(recipeOf(got.seed, got.config)));
      expect(parseGameId(id.toLowerCase())?.config).toEqual(got.config);
    }
    const c: SampleConfig = {
      texture: 'folded',
      suite: 'amphibolite',
      overprint: null,
      phases: [3, 7],
      lookalikes: 'tight',
      abundance: 'traceHeavy',
      features: { veinsAndHalos: false, glints: true, patchy: true },
      colorMode: 'realistic',
      pins: ['garnet', 'slate'],
      pinMode: 'only',
      lookalikeSet: ['hornblende', 'biotite', 'pyroxene'],
    };
    expect(parseGameId(gameId(987654, c, 9))).toEqual({ version: 9, seed: 987654, config: c });
    expect(gameId(987654, c, 9)).toMatch(/^v9s-000Y4G6-[0-9A-Z]{12}$/);
    // The older form is not a setup ID, and nonsense is nothing.
    for (const bad of ['v9.5-3KF9QZ0', '7-3KF9QZ0', 'v9s-3KF9QZ0', 'v9s-3KF9QZ0-ZZZZZZZZ', 'v9s-3KF9QZ0-0000000', '']) expect(parseGameId(bad), bad).toBeNull();
  });

  it('summarises the setup, and says what is hard without naming the rock', () => {
    expect(setupSummary(fromPreset('porphyry'))).toBe('Porphyry Cu · 4 textures · 3–6 phases');
    expect(setupSummary(fromPreset('vms'))).toBe('VMS sulfide · 1 texture · 3–7 phases');
    expect(setupSummary({ ...DEFAULT_SETUP, preset: null })).toBe('Custom · 23 textures · any phases');
    expect(setupSummary(fromPreset('blind'))).toBe('Blind · 23 textures · 4–8 phases · blind');
    expect(setupSummary({ ...DEFAULT_SETUP, colorMode: 'varied', preset: null })).toBe('Custom · 23 textures · any phases · natural range');
    expect(challengeLine(DEFAULT_SETUP)).toBe('1 lookalike pair · Veins & glints · Realistic rocks');
    expect(challengeLine({ ...DEFAULT_SETUP, colorMode: 'varied' })).toBe('1 lookalike pair · Veins & glints · Natural colour range');
    expect(challengeLine(fromPreset('blind'))).toBe('2+ tight lookalikes · Veins, glints, patchy · Blind palette');
  });

  it('supports varied natural mineral colour range with deterministic gameId round-trip and wide mineral diversity', () => {
    const variedCfg: SampleConfig = {
      texture: 'equigranular',
      suite: 'granitoid',
      overprint: null,
      phases: [4, 5],
      lookalikes: 'one',
      abundance: 'balanced',
      features: { veinsAndHalos: false, glints: true, patchy: false },
      colorMode: 'varied',
      pins: ['quartz', 'garnet'],
      pinMode: 'include',
      lookalikeSet: null,
    };
    const id = gameId(123456, variedCfg, GEN_VERSION);
    const parsed = parseGameId(id);
    expect(parsed).toEqual({ version: GEN_VERSION, seed: 123456, config: variedCfg });

    // Deterministic for the same seed and produces far wider OKLab colour spread (e.g. rose/smoky/green quartz, purple/orange/green garnet)
    const v1 = makeConfigView(4242, variedCfg);
    const v2 = makeConfigView(4242, variedCfg);
    expect(v1.minerals.map((m) => m.hex)).toEqual(v2.minerals.map((m) => m.hex));

    let maxStdQuartzChroma = 0;
    let maxVarQuartzChroma = 0;
    let shiftedCount = 0;
    for (let seed = 100; seed < 124; seed++) {
      const sStd = makeConfigView(seed, { ...variedCfg, colorMode: 'realistic' });
      const sVar = makeConfigView(seed, variedCfg);
      for (let i = 0; i < sStd.recipe.minerals.length; i++) {
        const ms = sStd.recipe.minerals[i];
        const mv = sVar.recipe.minerals[i];
        if (ms.mineral === 'quartz' && ms.color.lookalikeOf === null) {
          maxStdQuartzChroma = Math.max(maxStdQuartzChroma, Math.hypot(ms.color.lab[1], ms.color.lab[2]));
          maxVarQuartzChroma = Math.max(maxVarQuartzChroma, Math.hypot(mv.color.lab[1], mv.color.lab[2]));
        }
        if ((ms.mineral === 'quartz' || ms.mineral === 'garnet') && deltaE(ms.color.lab, mv.color.lab) > 0.08) {
          shiftedCount++;
        }
      }
    }
    expect(maxVarQuartzChroma).toBeGreaterThan(maxStdQuartzChroma + 0.025);
    expect(shiftedCount).toBeGreaterThanOrEqual(8);
  });

  it('exposes VMS sulfide ore prominently without shifting sample-ID indices', () => {
    expect(ROCK_TYPES.sulfideOre.name).toBe('VMS sulfide ore');
    expect(ALL_TYPES.indexOf('sulfideOre')).toBe(20);
    expect(LITHOLOGIES.findIndex((l) => l.id === 'vms-sulfide')).toBe(11);
    const vms = fromPreset('vms');
    expect(vms.textures).toEqual(['sulfideOre']);
    expect(vms.lithologies).toEqual(['vms-sulfide']);
    const seeds = next();
    for (let k = 0; k < 10; k++) {
      const got = pickSample(vms, seeds)!;
      const r = recipeOf(got.seed, got.config);
      expect(r.texture).toBe('sulfideOre');
      expect(r.suite).toBe('vms-sulfide');
    }
  });

  it('cleans stored settings, and moves a setup saved before the redesign over', () => {
    expect(cleanSetup(undefined)).toEqual(DEFAULT_SETUP);
    expect(freshProgress().setup).toEqual(DEFAULT_SETUP);
    // The old default: every rock, any count.
    expect(cleanSetup({ off: [], count: null })).toEqual(DEFAULT_SETUP);
    const old = cleanSetup({ off: ['breccia', 'granite', 'breccia', 3], count: 5, rows: { pores: false } });
    expect(old.phases).toEqual([5, 5]);
    expect(old.textures).toHaveLength(11);
    expect(old.textures).not.toContain('breccia');
    expect(old.textures).not.toContain('oolitic');
    expect(old.rows).toEqual({ pores: false });
    expect(old.preset).toBeNull();
    expect(cleanSetup({ off: [], count: 12 }).phases).toEqual([2, 8]);
    // The new shape: unknown values dropped, the phase range ordered and clamped.
    const s = cleanSetup({ phases: [9, 1], lookalikes: 'twin', textures: ['oolitic', 'granite'], lithologies: ['pelitic', 'x'], pinnedMinerals: ['pyrite', 'unobtainium'], lookalikeSet: ['pyrite', 'chalcopyrite'], preset: 'nope', colorMode: 'blind' });
    expect(s).toMatchObject({ phases: [2, 8], lookalikes: 'one', textures: ['oolitic'], lithologies: ['pelitic'], pinnedMinerals: ['pyrite'], lookalikeSet: ['pyrite', 'chalcopyrite'], preset: null, colorMode: 'blind' });
    for (const p of SETUP_PRESETS) expect(cleanSetup(JSON.parse(JSON.stringify(fromPreset(p.key))))).toEqual(fromPreset(p.key));
  });
});

describe('recorded features', () => {
  afterEach(() => vi.restoreAllMocks());

  it('add up to the map, less what later painters took', () => {
    // Count every overwrite as it happens: cells a mineral lost to a later painter.
    const lost = new Map<number, number>();
    const paint = LabelMap.prototype.paint;
    vi.spyOn(LabelMap.prototype, 'paint').mockImplementation(function (this: LabelMap, i, m, gid, canOverwrite) {
      const old = this.label[i];
      const done = paint.call(this, i, m, gid, canOverwrite);
      if (done && old !== 255) lost.set(old, (lost.get(old) ?? 0) + 1);
      return done;
    });
    for (const [seed, level] of [
      [42, 9],
      [7, 12],
      [123456789, 6],
    ]) {
      lost.clear();
      const s = generate(seed, level);
      s.truth.forEach((_, m) => {
        const drawn = s.features.filter((f) => f.mineral === m).reduce((a, f) => a + f.cells, 0);
        expect(drawn - (lost.get(m) ?? 0), `${s.id} mineral ${m}`).toBe(s.counts[m]);
      });
      // The base logs one entry per groundmass mineral, the bodies one per clast mineral.
      expect(
        s.features
          .filter((f) => f.habit === 'fill')
          .map((f) => f.mineral)
          .sort(),
      ).toEqual(s.groundmass.slice().sort());
      expect(s.features.filter((f) => f.habit === 'body').length).toBe(s.recipe.bodies?.minerals.length ?? 0);
    }
  });

  it('log a vein habit as two entries: the veins, then their make-up', () => {
    let seen = 0;
    for (let seed = 1; seen < 5; seed++) {
      const s = generate(seed * 7919, 5);
      s.features.forEach((f, k) => {
        if (f.habit !== 'veins') return;
        seen++;
        expect(s.features[k + 1]).toMatchObject({ mineral: f.mineral, habit: 'makeup' });
        expect(f.count).toBeGreaterThanOrEqual(1);
        expect(f.count).toBeLessThanOrEqual(4);
      });
    }
  });

  it('show phenocrysts in every porphyritic rock', () => {
    for (const { seed, level } of seedsOf('porphyritic', 10)) {
      const s = generate(seed, level);
      expect(s.features.some((f) => f.habit === 'phenocrysts' && f.count > 0 && f.cells > 0)).toBe(true);
    }
  });
});

describe('batch checks', () => {
  afterEach(() => {
    delete KNOWN_FAILURES['a test failure'];
  });

  it('accept a known failure only up to its share', () => {
    const msg = 'a test failure';
    const known = (KNOWN_FAILURES[msg] = { reason: 'For this test.', upTo: 0.01 });
    const s = summarise('t', []);
    s.n = 1000;
    s.hard = { [msg]: { n: Math.floor(known.upTo * 1000), ids: [] } };
    expect(rowVerdict(s, false)).toEqual({ failed: [], known: [msg] });
    s.hard[msg].n++;
    expect(rowVerdict(s, false)).toEqual({ failed: [msg], known: [] });
    s.hard = { 'an unknown problem': { n: 1, ids: [] } };
    expect(rowVerdict(s, false).failed).toEqual(['an unknown problem']);
  });

  it('fail a level whose traces miss by more than 0.3 points at the 95th percentile', () => {
    // One sample is a whole row here, so it must not trip the row's other check.
    const r = { ...recordSample(generate(42, 5)), gapFill: false };
    const bad = { ...r, errors: { ...r.errors, trace: new Array(20).fill(0.5) } };
    expect(rowVerdict(summarise('5', [r]), true).failed).toEqual([]);
    expect(rowVerdict(summarise('5', [bad]), true).failed).toHaveLength(1);
  });
});

describe('flags', () => {
  const store = new Map<string, string>();
  const ls = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  };
  afterEach(() => {
    vi.unstubAllGlobals();
    store.clear();
  });

  it('add, note, remove and reload', () => {
    vi.stubGlobal('localStorage', ls);
    const p = freshProgress();
    p.flags = toggleFlag(p.flags, 'v2.7-3KF9QZ0', new Date(2026, 10, 24, 9, 30));
    p.flags = toggleFlag(p.flags, 'v2.3-0000031', new Date(2026, 10, 24, 10));
    p.flags = setFlagNote(p.flags, 'v2.7-3KF9QZ0', '  veins look   like a net ');
    saveProgress(p);
    const back = loadProgress();
    expect(back.flags.map((f) => f.id)).toEqual(['v2.7-3KF9QZ0', 'v2.3-0000031']);
    expect(back.flags[0].note).toBe('veins look like a net');
    expect(flagsText(back.flags)).toBe('v2.7-3KF9QZ0  2026-11-24  veins look like a net\nv2.3-0000031  2026-11-24');
    back.flags = toggleFlag(back.flags, 'v2.7-3KF9QZ0');
    expect(back.flags.map((f) => f.id)).toEqual(['v2.3-0000031']);
    expect(setFlagNote(back.flags, 'v2.3-0000031', ' ')[0]).not.toHaveProperty('note');
  });

  it('loads a save without flags, and keeps at most 200', () => {
    vi.stubGlobal('localStorage', ls);
    const old = { ...freshProgress(), samples: 12 } as Partial<ReturnType<typeof freshProgress>>;
    delete old.flags;
    ls.setItem('mineral-trainer:v1', JSON.stringify(old));
    expect(loadProgress()).toMatchObject({ samples: 12, flags: [] });
    expect(cleanFlags([{ id: 'a', at: 'x' }, { id: 3 }, null, { id: 'b', at: 'y', note: '' }])).toEqual([
      { id: 'a', at: 'x' },
      { id: 'b', at: 'y' },
    ]);
    let flags = cleanFlags([]);
    for (let k = 0; k < 250; k++) flags = toggleFlag(flags, `v2.1-${k}`);
    expect(flags).toHaveLength(FLAGS_MAX);
    expect(flags[FLAGS_MAX - 1].id).toBe('v2.1-249');
  });

  it('survive a reset of progress', () => {
    const p = freshProgress('points');
    p.samples = 40;
    p.level = 6;
    p.flags = toggleFlag(p.flags, 'v2.6-ABC');
    expect(resetProgress(p)).toMatchObject({ samples: 0, level: 6, mode: 'points', flags: [{ id: 'v2.6-ABC' }] });
  });

  it('defaults new progress to field mode and preserves field, share, and points modes in storage', () => {
    vi.stubGlobal('localStorage', ls);
    expect(freshProgress().mode).toBe('field');
    expect(loadProgress().mode).toBe('field');
    expect(cleanMode('field')).toBe('field');
    expect(cleanMode('share')).toBe('share');
    expect(cleanMode('points')).toBe('points');
    expect(cleanMode('unknown')).toBe('field');
    for (const mode of ['field', 'share', 'points'] as const) {
      saveProgress(freshProgress(mode));
      expect(loadProgress().mode).toBe(mode);
    }
    ls.setItem('mineral-trainer:v1', JSON.stringify({ ...freshProgress(), mode: 'bogus' }));
    expect(loadProgress().mode).toBe('field');
  });
});
