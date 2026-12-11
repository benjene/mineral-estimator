import { describe, expect, it } from 'vitest';
import {
  CATALOGUE_ON,
  checkSample,
  deltaE,
  generate,
  HABIT_ROLES,
  makeRecipe,
  MAX_LEVEL,
  MIN_CANDIDATES,
  MINERALS,
  mineralById,
  oklch,
  PALETTE,
  PRESETS,
  REALISM,
  renderSample,
  rolesAsked,
  suiteById,
  SUITES,
  unexpected,
  validateCatalogue,
  type CatalogueMineral,
  type Recipe,
  type Suite,
  type TextureId,
  type TrainerBlock,
  type ValidateContext,
} from 'petrobiblos';

// The mineral catalogue (note 08, section 6): the data checks, then what `assignMinerals`
// does with it when it is switched on. The game runs with it off.

// The catalogue is the library's: its suites may name any preset the library has, including
// those the game does not serve.
const ctx: ValidateContext = {
  textures: Object.keys(PRESETS),
  asked: Object.fromEntries((Object.keys(PRESETS) as TextureId[]).map((t) => [t, rolesAsked(t)])),
};
const copy = () => ({ minerals: structuredClone(MINERALS) as CatalogueMineral[], suites: structuredClone(SUITES) as Suite[] });
const trainerOf = (id: string): TrainerBlock => mineralById(id)!.trainer!;

describe('mineral catalogue', () => {
  it('passes every data check', () => {
    expect(validateCatalogue(MINERALS, SUITES, ctx)).toEqual([]);
  });

  it("covers every colour of today's palette near a variant of some mineral", () => {
    // Since generator v33 (USGS splib07a / ECOSTRESS hand-sample calibration), calibrated mineral
    // variants (plagioclase, serpentine, limonite, chlorite) shifted slightly from the legacy
    // blind-mode PALETTE while still spanning every region of the palette.
    const variants = MINERALS.flatMap((m) => (m.trainer?.colors ?? []).map((c) => oklch(c.L, c.C, c.h)));
    for (const p of PALETTE) {
      const target = oklch(p.L, p.C, p.h);
      const nearest = Math.min(...variants.map((v) => deltaE(target, v)));
      expect(nearest, p.key).toBeLessThan(0.08);
    }
  });

  it('is all draft, with no quiz blocks yet', () => {
    expect(MINERALS.every((m) => m.status === 'draft' && m.quiz === null)).toBe(true);
  });

  /** Breaks a copy of the catalogue and returns the validator's messages. */
  const broken = (edit: (c: ReturnType<typeof copy>) => void) => {
    const c = copy();
    edit(c);
    return validateCatalogue(c.minerals, c.suites, ctx).join('\n');
  };
  const find = (c: ReturnType<typeof copy>, id: string) => c.minerals.find((m) => m.id === id)!;

  it('names what is wrong with a mineral', () => {
    expect(broken((c) => (find(c, 'quartz').id = 'Quartz'))).toContain('mineral Quartz: the id is not kebab-case');
    expect(broken((c) => c.minerals.push(structuredClone(find(c, 'garnet'))))).toContain('mineral garnet: the id is used twice');
    expect(broken((c) => (find(c, 'pyrite').trainer!.colors[0] = { L: 0.8, C: 0.4, h: 95 }))).toContain('mineral pyrite: colour 1 is outside the sRGB gamut');
    expect(broken((c) => (find(c, 'pyrite').trainer!.colors = []))).toContain('mineral pyrite: needs 1 to 3 colours');
    expect(broken((c) => ((find(c, 'biotite').trainer!.habits as Record<string, number>).needles = 2))).toContain('mineral biotite: "needles" is not a habit');
    expect(broken((c) => delete find(c, 'tourmaline').trainer!.habits.veins)).toContain('mineral tourmaline: role vein needs one of its habits');
    expect(broken((c) => (find(c, 'biotite').trainer!.habits.veins = 1))).toContain('mineral biotite: habit veins has no role that uses it (vein)');
    expect(broken((c) => (find(c, 'garnet').trainer!.amount = [15, 0.5]))).toContain('mineral garnet: the amount range');
    expect(broken((c) => (find(c, 'pyrite').trainer!.lookalikes = []))).toContain('mineral chalcopyrite: lookalike pyrite does not list it back');
    expect(broken((c) => find(c, 'garnet').trainer!.lookalikes.push('pumpellyite'))).toContain('mineral garnet: lookalike "pumpellyite" is not a trainer mineral');
    expect(broken((c) => Object.assign(find(c, 'zeolite'), { status: 'approved', trainer: null }))).toContain('mineral zeolite: approved, but it has neither');
  });

  it('names what is wrong with a suite', () => {
    const suite = (c: ReturnType<typeof copy>, id: string) => c.suites.find((s) => s.id === id)!;
    expect(broken((c) => (suite(c, 'granitoid').minerals.pumpellyite = 0.5))).toContain('suite granitoid: "pumpellyite" is not a trainer mineral');
    expect(broken((c) => suite(c, 'granitoid').textures.push('gneissic'))).toContain('suite granitoid: "gneissic" is not a texture');
    expect(broken((c) => suite(c, 'granitoid').overprint.push('quartzite'))).toContain('suite granitoid: "quartzite" is not an overprint');
    expect(broken((c) => (suite(c, 'sandstone').textures = ['pegmatite']))).toContain('texture sandstone: no suite lists it');
    // A suite must leave a choice for every job its textures can ask for.
    expect(
      broken((c) => {
        for (const id of ['k-feldspar', 'plagioclase', 'chert']) delete suite(c, 'sandstone').minerals[id];
      }),
    ).toContain(`suite sandstone: 1 mineral for role grain in texture sandstone, needs ${MIN_CANDIDATES}`);
  });
});

/** 500 recipes per level with the catalogue on at the default realism, and the same seeds with it off. */
const N = 500;
const seedOf = (k: number, level: number) => (k * 2654435761 + level * 97) >>> 0;
let cached: { level: number; on: Recipe; off: Recipe }[] | null = null;
function recipes() {
  if (cached) return cached;
  cached = [];
  for (let level = 1; level <= MAX_LEVEL; level++) {
    for (let k = 0; k < N; k++) cached.push({ level, on: makeRecipe(seedOf(k, level), level, { catalogue: true, realism: REALISM }), off: makeRecipe(seedOf(k, level), level) });
  }
  return cached;
}
/** Phases that are minerals: a hole takes no part. */
const slots = (r: Recipe) => r.minerals.map((m, i) => ({ m, i })).filter(({ m }) => m.kind !== 'void');
const perLevel = <T>(f: (rs: { on: Recipe; off: Recipe }[]) => T) => Array.from({ length: MAX_LEVEL }, (_, k) => f(recipes().filter((r) => r.level === k + 1)));

describe('assignMinerals', () => {
  it('is switched off: no slot has a catalogue mineral, and saying so changes nothing', () => {
    expect(CATALOGUE_ON).toBe(false);
    for (const { on: _on, off, level } of recipes().filter((_, k) => k % 50 === 0)) {
      expect(off.suite).toBeNull();
      expect(off.overprint).toBeNull();
      expect(off.minerals.every((m) => m.mineral === null && m.via === null && m.habits.every((h) => h.form === undefined))).toBe(true);
      expect(makeRecipe(off.seed, level, { catalogue: false })).toEqual(off);
    }
  });

  it('leaves the structure alone: texture, targets, roles, pairs and plans are the same with it on', () => {
    for (const { on, off } of recipes()) {
      for (const key of ['texture', 'traceHeavy', 'darkOnLight', 'pairs', 'gap', 'base', 'bodies', 'bands', 'groups', 'boundaries', 'sugary'] as const) expect(on[key]).toEqual(off[key]);
      expect(on.minerals.map((m) => [m.target, m.role, m.kind, m.look, m.uneven, m.band])).toEqual(off.minerals.map((m) => [m.target, m.role, m.kind, m.look, m.uneven, m.band]));
      // A name the preset gave stays. Since generator v9 a phase the preset left unnamed may be named after the mineral
      // the catalogue put there (the porphyroblasts of a foliated rock), and after nothing else.
      on.minerals.forEach((m, i) => {
        if (off.minerals[i].name !== null) expect(m.name).toBe(off.minerals[i].name);
        else if (m.name !== null) expect(m.name).toBe(mineralById(m.mineral!)!.name);
      });
    }
  });

  it('fills at most 3% of slots from the palette', () => {
    for (const share of perLevel((rs) => {
      const all = rs.flatMap(({ on }) => slots(on));
      return all.filter(({ m }) => m.mineral === null).length / all.length;
    })) {
      expect(share).toBeLessThanOrEqual(0.03);
    }
  });

  it('keeps 80 to 90% of the slots it draws to the suite', () => {
    // Slots drawn on their own: the second mineral of a lookalike pair follows the first instead.
    const drawn = recipes().flatMap(({ on }) => slots(on).filter(({ m }) => m.via !== 'lookalike' && m.via !== 'variety'));
    const kept = drawn.filter(({ m }) => m.via === 'suite' || m.via === 'overprint').length / drawn.length;
    expect(kept).toBeGreaterThanOrEqual(0.8);
    expect(kept).toBeLessThanOrEqual(0.9);
    for (const { on } of recipes()) {
      const suite = suiteById(on.suite!)!;
      const over = on.overprint ? suiteById(on.overprint)! : null;
      expect(suite.textures).toContain(on.texture);
      if (over) expect(suite.overprint).toContain(over.id);
      for (const { m } of slots(on)) {
        if (m.via === 'suite') expect(suite.minerals[m.mineral!]).toBeGreaterThan(0);
        if (m.via === 'overprint') expect(over!.minerals[m.mineral!]).toBeGreaterThan(0);
      }
    }
  });

  it('gives no mineral a job or a habit outside its list', () => {
    for (const { on } of recipes()) {
      const metamorphic = ['granoblastic', 'foliated', 'banded'].includes(on.texture);
      for (const { m, i } of slots(on)) {
        if (!m.mineral) continue;
        const t = trainerOf(m.mineral);
        const where = `${on.level} ${on.seed} ${m.mineral}`;
        // In a vesicular rock the bodies are amygdales, and the walls of a foam are rock, not cement.
        const vesicular = on.texture === 'vesicular';
        if (m.role === 'body') expect(t.roles, where).toContain(vesicular ? 'amygdale' : 'clast');
        else if (m.role === 'groundmass' && on.base.kind === 'cells' && !vesicular) expect(t.roles, where).toContain(on.base.core.includes(i) ? 'grain' : 'cement');
        // Since generator v9 a foliated rock may carry rigid crystals that the foliation wraps: their job is porphyroblast.
        else if (m.role === 'groundmass' && on.base.kind === 'porphyroblastic' && i === on.base.porphyroblast) expect(t.roles, where).toContain('porphyroblast');
        else if (m.role === 'groundmass') {
          const allowAccessory =
            on.texture === 'pegmatite' ||
            on.texture === 'banded' ||
            on.texture === 'foliated' ||
            on.texture === 'folded' ||
            on.texture === 'mylonite';
          expect(t.roles.some((r) => r === 'rockForming' || r === 'groundmass' || (allowAccessory && r === 'accessory')), where).toBe(true);
        }
        for (const h of m.habits) {
          expect(t.habits[h.habit], `${where} ${h.habit}`).toBeGreaterThan(0);
          expect(HABIT_ROLES[h.habit].some((r) => t.roles.includes(r) && r !== (metamorphic ? 'phenocryst' : 'porphyroblast')), `${where} ${h.habit}`).toBe(true);
          expect(h.form).toBe(t.form);
        }
      }
    }
  });

  it('uses a mineral once on unconstrained presets, and honours catalogue lookalike pairs everywhere', () => {
    const narrowSlotPresets = new Set(['equigranular', 'seriate', 'pegmatite', 'porphyritic', 'conglomerate', 'foliated', 'sandstone']);
    for (const { on } of recipes()) {
      if (!narrowSlotPresets.has(on.texture)) {
        for (const { m, i } of slots(on)) {
          const same = slots(on).filter((o) => o.i !== i && o.m.mineral !== null && o.m.mineral === m.mineral);
          if (!same.length) continue;
          for (const other of same) {
            const j = other.i;
            const isPairVariety = on.pairs.some(([a, b]) => (a === i && b === j) || (a === j && b === i)) && [m.via, other.m.via].includes('variety');
            const isDeclaredOrLookalike = m.via === 'dial' || other.m.via === 'dial' || m.via === 'lookalike' || other.m.via === 'lookalike';
            expect(isPairVariety || isDeclaredOrLookalike, `${on.texture} ${on.level} ${on.seed} ${m.mineral}`).toBe(true);
          }
        }
      }
      for (const { m, i } of slots(on)) {
        if (m.via !== 'lookalike') continue;
        const pair = on.pairs.find((q) => q.includes(i))!;
        const partner = on.minerals[pair[0] === i ? pair[1] : pair[0]].mineral;
        expect(partner === m.mineral || trainerOf(m.mineral!).lookalikes.includes(partner!)).toBe(true);
      }
    }
  });

  it("puts a pair exactly the level's gap apart, whatever the minerals", () => {
    for (const { on } of recipes()) {
      for (const [lead, fol] of on.pairs) expect(deltaE(on.minerals[lead].color.lab, on.minerals[fol].color.lab)).toBeCloseTo(on.gap, 6);
    }
  });

  it('takes glints from the catalogue', () => {
    for (const { on } of recipes()) {
      for (const { m } of slots(on)) if (m.mineral) expect(m.glint).toBe(on.params.glints && trainerOf(m.mineral).glint);
    }
  });

  it('draws each colour from its mineral, and keeps unrelated minerals apart', () => {
    let close = 0;
    let pairs = 0;
    for (const { on } of recipes()) {
      const lead = slots(on).filter(({ m }) => m.color.lookalikeOf === null);
      for (const { m } of lead) {
        if (!m.mineral) continue;
        // Within the jitter of one of its variants: lightness ±0.03, chroma ×0.8 to 1.2, hue ±8°.
        const near = Math.min(...trainerOf(m.mineral).colors.map((c) => deltaE(m.color.lab, oklch(c.L, c.C, c.h))));
        expect(near, m.mineral).toBeLessThan(0.05);
      }
      for (const a of lead) for (const b of lead) if (a.i < b.i) (pairs++, deltaE(a.m.color.lab, b.m.color.lab) < 0.1 - 1e-9 && close++);
    }
    // Best effort across 42 minerals (including pale carbonates/feldspars): under 1.5% of pairs end closer.
    expect(close / pairs).toBeLessThan(0.015);
  });

  it("keeps at least 80% of today's distinct colour sets per 500 recipes", () => {
    // A look is a mineral in one of its colour variants; with the catalogue off, a palette colour.
    const look = (m: Recipe['minerals'][number]) => {
      if (!m.mineral) return m.color.key.replace("'", '');
      if (m.color.lookalikeOf !== null) return `${m.mineral}~`;
      const d = trainerOf(m.mineral).colors.map((c) => deltaE(m.color.lab, oklch(c.L, c.C, c.h)));
      return `${m.mineral}#${d.indexOf(Math.min(...d))}`;
    };
    const sets = (rs: Recipe[]) => new Set(rs.map((r) => slots(r).map(({ m }) => look(m)).sort().join())).size;
    for (const [on, off] of perLevel((rs) => [sets(rs.map((r) => r.on)), sets(rs.map((r) => r.off))])) expect(on).toBeGreaterThanOrEqual(0.8 * off);
  });

  it('uses every mineral of the catalogue somewhere', () => {
    const seen = new Set(recipes().flatMap(({ on }) => on.minerals.map((m) => m.mineral)));
    for (const m of MINERALS) expect(seen.has(m.id), m.id).toBe(true);
  });

  it('generates samples that pass the hard checks, the same on two runs', () => {
    for (let level = 1; level <= MAX_LEVEL; level++) {
      for (let k = 0; k < 8; k++) {
        const s = generate(seedOf(k, level), level, { catalogue: true });
        expect(unexpected(checkSample(s).hard), s.id).toEqual([]);
        expect(s.recipe.suite).not.toBeNull();
      }
    }
    const a = generate(424242, 9, { catalogue: true });
    const b = generate(424242, 9, { catalogue: true });
    expect(Array.from(b.label)).toEqual(Array.from(a.label));
    expect(Array.from(renderSample(b))).toEqual(Array.from(renderSample(a)));
    expect(structuredClone(a.recipe)).toEqual(a.recipe);
  });
});
