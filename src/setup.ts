import { defaultCatalogue, GEN_VERSION, hash32, idToSeed, makeRecipe, seedToId, type GenOptions, type Recipe, type Suite, type TrainerMineral } from 'petrobiblos';

// Sample setup: which rocks a fresh sample may be, and how hard it is to read. There are no
// levels: the visual-challenge dials (lookalikes, phases, abundance, features, mineral colours)
// are set one by one, for any texture or lithology. The choices that shape the rock are
// written into the sample ID (`gameId`), so an ID still opens the same rock for anyone.

export type RockType =
  | 'equigranular'
  | 'seriate'
  | 'porphyritic'
  | 'pegmatite'
  | 'fineGrained'
  | 'vesicular'
  | 'granoblastic'
  | 'foliated'
  | 'banded'
  | 'folded'
  | 'porphyroblastic'
  | 'sandstone'
  | 'conglomerate'
  | 'breccia'
  | 'oolitic'
  | 'bioclastic'
  | 'komatiite'
  | 'variolitic'
  | 'ophitic'
  | 'pyroclastic'
  | 'sulfideOre'
  | 'laminated'
  | 'mylonite';

export type RockClass = 'Igneous' | 'Metamorphic' | 'Sedimentary';

/**
 * `phases`: the fewest and most rows the preset draws, whatever the setup asks (vesicular,
 * sandstone and porphyroblastic rock need four phases; oolitic and bioclastic have at most
 * five and four), measured over the petrobiblos presets with the dials at 2..8.
 */
export const ROCK_TYPES: Record<RockType, { name: string; desc: string; cls: RockClass; phases: [number, number] }> = {
  equigranular: { name: 'Even-grained', desc: 'One crystal size', cls: 'Igneous', phases: [2, 8] },
  seriate: { name: 'Seriate', desc: 'Mixed sizes', cls: 'Igneous', phases: [2, 8] },
  porphyritic: { name: 'Porphyritic', desc: 'Large crystals in a finer groundmass', cls: 'Igneous', phases: [2, 8] },
  pegmatite: { name: 'Pegmatite', desc: 'Giant crystals', cls: 'Igneous', phases: [2, 8] },
  fineGrained: { name: 'Fine-grained', desc: 'Groundmass row', cls: 'Igneous', phases: [2, 8] },
  vesicular: { name: 'Vesicular', desc: 'Gas bubbles', cls: 'Igneous', phases: [4, 8] },
  granoblastic: { name: 'Granoblastic', desc: 'Sugary mosaic', cls: 'Metamorphic', phases: [2, 8] },
  foliated: { name: 'Foliated', desc: 'Aligned grains', cls: 'Metamorphic', phases: [2, 8] },
  banded: { name: 'Banded', desc: 'Mineral layers', cls: 'Metamorphic', phases: [2, 8] },
  folded: { name: 'Folded', desc: 'Folded layers', cls: 'Metamorphic', phases: [2, 8] },
  porphyroblastic: { name: 'Porphyroblastic', desc: 'Grown crystals, wrapped fabric', cls: 'Metamorphic', phases: [4, 6] },
  sandstone: { name: 'Sandstone', desc: 'Sand and pores', cls: 'Sedimentary', phases: [4, 8] },
  conglomerate: { name: 'Conglomerate', desc: 'Round pebbles', cls: 'Sedimentary', phases: [2, 8] },
  breccia: { name: 'Breccia', desc: 'Sharp fragments', cls: 'Sedimentary', phases: [2, 8] },
  oolitic: { name: 'Oolitic', desc: 'Ooids in cement', cls: 'Sedimentary', phases: [2, 5] },
  bioclastic: { name: 'Bioclastic', desc: 'Shell fragments', cls: 'Sedimentary', phases: [3, 4] },
  komatiite: { name: 'Komatiite', desc: 'Olivine spinifex sheaves', cls: 'Igneous', phases: [2, 8] },
  variolitic: { name: 'Variolitic', desc: 'Radial varioles in basalt', cls: 'Igneous', phases: [2, 8] },
  ophitic: { name: 'Ophitic', desc: 'Plagioclase laths in pyroxene', cls: 'Igneous', phases: [2, 8] },
  pyroclastic: { name: 'Pyroclastic', desc: 'Welded fiamme and shards', cls: 'Igneous', phases: [2, 8] },
  sulfideOre: { name: 'VMS sulfide ore', desc: 'Massive, banded & durchbewegung sulfides', cls: 'Metamorphic', phases: [2, 8] },
  laminated: { name: 'Laminated', desc: 'Planar BIF, wavy & lenticular laminae', cls: 'Sedimentary', phases: [2, 8] },
  mylonite: { name: 'Mylonite', desc: 'S–C shear bands, ribbons & σ/δ clasts', cls: 'Metamorphic', phases: [2, 8] },
};

export const CLASSES: RockClass[] = ['Igneous', 'Metamorphic', 'Sedimentary'];

/** Every texture, in panel order. Append only: the index is part of a sample ID. */
export const ALL_TYPES: RockType[] = [
  'equigranular',
  'seriate',
  'porphyritic',
  'pegmatite',
  'fineGrained',
  'vesicular',
  'granoblastic',
  'foliated',
  'banded',
  'folded',
  'porphyroblastic',
  'sandstone',
  'conglomerate',
  'breccia',
  'oolitic',
  'bioclastic',
  'komatiite',
  'variolitic',
  'ophitic',
  'pyroclastic',
  'sulfideOre',
  'laminated',
  'mylonite',
];

export const ROCK_GROUPS: { title: RockClass; types: RockType[] }[] = CLASSES.map((title) => ({ title, types: ALL_TYPES.filter((t) => ROCK_TYPES[t].cls === title) }));

// ---- Catalogue: lithologies, overprints and minerals -------------------------------------

/** Lithologies (catalogue suites) by class, in panel order. Append only: the index is part of a sample ID. */
export const LITHOLOGY_IDS = [
  'granitoid',
  'gabbro-basalt',
  'ultramafic',
  'felsic-volcanic',
  'pelitic',
  'amphibolite',
  'marble-calc-silicate',
  'quartzite',
  'sandstone',
  'clastic',
  'carbonate',
  'vms-sulfide',
  'blueschist-eclogite',
  'high-sulfidation-ore',
  'greisen-skarn',
] as const;
const LITHOLOGY_CLASS: Record<string, RockClass> = {
  granitoid: 'Igneous',
  'gabbro-basalt': 'Igneous',
  ultramafic: 'Igneous',
  'felsic-volcanic': 'Igneous',
  pelitic: 'Metamorphic',
  amphibolite: 'Metamorphic',
  'marble-calc-silicate': 'Metamorphic',
  quartzite: 'Metamorphic',
  sandstone: 'Sedimentary',
  clastic: 'Sedimentary',
  carbonate: 'Sedimentary',
  'vms-sulfide': 'Metamorphic',
  'blueschist-eclogite': 'Metamorphic',
  'high-sulfidation-ore': 'Metamorphic',
  'greisen-skarn': 'Metamorphic',
};

export type Lithology = { id: string; label: string; cls: RockClass; textures: RockType[]; minerals: string[]; suite: Suite };
export const LITHOLOGIES: Lithology[] = LITHOLOGY_IDS.flatMap((id) => {
  const suite = defaultCatalogue.suiteById(id);
  if (!suite) return [];
  const minerals = Object.entries(suite.minerals)
    .sort((a, b) => b[1] - a[1])
    .map(([m]) => m);
  return [{ id, label: suite.label, cls: LITHOLOGY_CLASS[id], textures: suite.textures.filter((t): t is RockType => t in ROCK_TYPES), minerals, suite }];
});

/** Vein and alteration overprints. Append only: the index is part of a sample ID. */
export const OVERPRINTS: { id: string; name: string; desc: string }[] = [
  { id: 'quartz-sulfide-vein', name: 'Quartz–sulfide', desc: 'Quartz and sulfide veins, chlorite or sericite alteration' },
  { id: 'carbonate-hematite-vein', name: 'Carbonate–hematite', desc: 'Carbonate veins with hematite' },
];

export type MineralClass = 'Silicates' | 'Sulfides' | 'Oxides' | 'Carbonates' | 'Native' | 'Clasts';
export const MINERAL_CLASSES: MineralClass[] = ['Silicates', 'Sulfides', 'Oxides', 'Carbonates', 'Native', 'Clasts'];

const GROUP_CLASS: Record<string, MineralClass> = {
  sulfide: 'Sulfides',
  sulfosalt: 'Sulfides',
  oxide: 'Oxides',
  hydroxide: 'Oxides',
  carbonate: 'Carbonates',
  halide: 'Carbonates',
  'native element': 'Native',
  native: 'Native',
  rock: 'Clasts',
};

/** Mineral symbols (Whitney and Evans 2010), and a short name for the rock clasts. */
export const ABBR: Record<string, string> = {
  quartz: 'Qtz',
  plagioclase: 'Pl',
  'k-feldspar': 'Kfs',
  calcite: 'Cal',
  dolomite: 'Dol',
  serpentine: 'Srp',
  pyrite: 'Py',
  chalcopyrite: 'Ccp',
  limonite: 'Lm',
  garnet: 'Grt',
  hematite: 'Hem',
  galena: 'Gn',
  chlorite: 'Chl',
  bornite: 'Bn',
  sphalerite: 'Sp',
  hornblende: 'Hbl',
  biotite: 'Bt',
  magnetite: 'Mag',
  tourmaline: 'Tur',
  olivine: 'Ol',
  muscovite: 'Ms',
  pyroxene: 'Px',
  epidote: 'Ep',
  sericite: 'Ser',
  zeolite: 'Zeo',
  graphite: 'Gr',
  chert: 'Chert',
  quartzite: 'Qzite',
  granite: 'Granite',
  basalt: 'Basalt',
  limestone: 'Lmst',
  rhyolite: 'Rhyolite',
  slate: 'Slate',
  fuchsite: 'Fuc',
  ankerite: 'Ank',
  albite: 'Ab',
  talc: 'Tlc',
  magnesite: 'Mgs',
  pyrrhotite: 'Po',
  arsenopyrite: 'Apy',
  gold: 'Au',
  lamprophyre: 'Lampr',
  glaucophane: 'Gln',
  actinolite: 'Act',
  omphacite: 'Omp',
  jadeite: 'Jd',
  lawsonite: 'Lws',
  chloritoid: 'Cld',
  titanite: 'Ttn',
  leucite: 'Lct',
  phlogopite: 'Phl',
  covellite: 'Cv',
  chalcocite: 'Cc',
  enargite: 'En',
  molybdenite: 'Mol',
  cassiterite: 'Cst',
  fluorite: 'Fl',
  siderite: 'Sd',
  glauconite: 'Glt',
};

/** Catalogue minerals and clasts, in catalogue order. Append only: the index is part of a sample ID. */
export const MINERAL_IDS = [
  'quartz',
  'plagioclase',
  'k-feldspar',
  'calcite',
  'dolomite',
  'serpentine',
  'pyrite',
  'chalcopyrite',
  'limonite',
  'garnet',
  'hematite',
  'galena',
  'chlorite',
  'bornite',
  'sphalerite',
  'hornblende',
  'biotite',
  'magnetite',
  'tourmaline',
  'olivine',
  'muscovite',
  'pyroxene',
  'epidote',
  'sericite',
  'zeolite',
  'graphite',
  'chert',
  'quartzite',
  'granite',
  'basalt',
  'limestone',
  'rhyolite',
  'slate',
  'fuchsite',
  'ankerite',
  'albite',
  'talc',
  'magnesite',
  'pyrrhotite',
  'arsenopyrite',
  'gold',
  'lamprophyre',
  'glaucophane',
  'actinolite',
  'omphacite',
  'jadeite',
  'lawsonite',
  'chloritoid',
  'titanite',
  'leucite',
  'phlogopite',
  'covellite',
  'chalcocite',
  'enargite',
  'molybdenite',
  'cassiterite',
  'fluorite',
  'siderite',
  'glauconite',
] as const;

export type MineralInfo = { id: string; name: string; abbr: string; cls: MineralClass; glint: boolean; color: string; m: TrainerMineral };
export const MINERALS: MineralInfo[] = MINERAL_IDS.flatMap((id) => {
  const m = defaultCatalogue.trainerById(id);
  if (!m) return [];
  const c = m.trainer.colors[0];
  return [{ id, name: m.name, abbr: ABBR[id] ?? m.name.slice(0, 3), cls: GROUP_CLASS[m.group] ?? 'Silicates', glint: m.trainer.glint, color: `oklch(${c.L} ${c.C} ${c.h})`, m }];
});
export const mineralInfo = (id: string) => MINERALS.find((m) => m.id === id);

/** Quick lookalike sets, minerals that are easily mistaken for one another in hand sample. Append only. */
export const LOOKALIKE_SETS: { key: string; name: string; minerals: string[] }[] = [
  { key: 'py-cpy', name: 'Py/Cpy', minerals: ['pyrite', 'chalcopyrite'] },
  { key: 'qtz-pl', name: 'Qtz/Pl', minerals: ['quartz', 'plagioclase'] },
  { key: 'hbl-bt-px', name: 'Hbl/Bt/Px', minerals: ['hornblende', 'biotite', 'pyroxene'] },
  { key: 'cal-dol', name: 'Cal/Dol', minerals: ['calcite', 'dolomite'] },
];
const lookalikeSetIndex = (set: string[] | null) => (set ? LOOKALIKE_SETS.findIndex((s) => s.minerals.join() === set.join()) : -1);

// ---- Rows ---------------------------------------------------------------------------------

/**
 * Rows that are not minerals, each of which the player can switch off (note 01, section
 * 3.10). A switch never changes the rock: with Pores or Vesicles off the holes are still drawn
 * but left out of the 100; with Groundmass off, rocks with a fine groundmass are not served.
 */
export type RowOptions = { pores: boolean; vesicles: boolean; groundmass: boolean };
export const ALL_ROWS: RowOptions = { pores: true, vesicles: true, groundmass: true };
/** The switches in panel order, with the rock type that has the row. */
export const ROW_SWITCHES: { key: keyof RowOptions; name: string; where: string; rock: RockType }[] = [
  { key: 'pores', name: 'Pores', where: 'in sandstone', rock: 'sandstone' },
  { key: 'groundmass', name: 'Groundmass', where: 'in fine-grained rock', rock: 'fineGrained' },
  { key: 'vesicles', name: 'Vesicles', where: 'in vesicular rock', rock: 'vesicular' },
];

// ---- The setup ----------------------------------------------------------------------------

export type LookalikeMode = 'none' | 'one' | 'tight';
export type AbundanceMode = 'balanced' | 'traceHeavy';
export type ColorMode = 'blind' | 'realistic' | 'varied';
export type PinMode = 'include' | 'only';
export type Features = { veinsAndHalos: boolean; glints: boolean; patchy: boolean };

export const MIN_PHASES = 2;
export const MAX_PHASES = 8;

export type Setup = {
  // Challenge dials (left pane).
  lookalikes: LookalikeMode;
  /** Inclusive range within 2..8: [2, 8] any, [3, 3] exactly three. */
  phases: [number, number];
  abundance: AbundanceMode;
  features: Features;
  colorMode: ColorMode;
  // Geology filters (right pane). An empty list means all.
  textures: RockType[];
  lithologies: string[];
  overprints: string[];
  pinnedMinerals: string[];
  mineralPinMode: PinMode;
  /** A quick lookalike set, e.g. ['pyrite', 'chalcopyrite'], or null. */
  lookalikeSet: string[] | null;
  /** Only the rows switched off: missing means on. */
  rows?: Partial<RowOptions>;
  /** The curated preset the setup came from, or null once edited (Custom). */
  preset: string | null;
};

export const rowsOf = (setup: Pick<Setup, 'rows'>): RowOptions => ({ ...ALL_ROWS, ...setup.rows });

const BASE: Setup = {
  lookalikes: 'one',
  phases: [2, 8],
  abundance: 'balanced',
  features: { veinsAndHalos: true, glints: true, patchy: false },
  colorMode: 'realistic',
  textures: [],
  lithologies: [],
  overprints: [],
  pinnedMinerals: [],
  mineralPinMode: 'include',
  lookalikeSet: null,
  preset: null,
};

/** Curated presets for the header of the setup panel. */
export const PRESETS: { key: string; name: string; short: string; setup: Omit<Setup, 'preset' | 'rows'> }[] = [
  { key: 'general', name: 'General field mix', short: 'Field mix', setup: { ...BASE } },
  {
    key: 'porphyry',
    name: 'Porphyry Cu core logging',
    short: 'Porphyry Cu',
    setup: {
      ...BASE,
      phases: [3, 6],
      abundance: 'traceHeavy',
      features: { veinsAndHalos: true, glints: true, patchy: false },
      textures: ['porphyritic', 'fineGrained', 'seriate', 'breccia'],
      // Breccia fragments come from the clastic suite (hydrothermal breccias are common in porphyry systems).
      lithologies: ['granitoid', 'felsic-volcanic', 'clastic'],
      overprints: ['quartz-sulfide-vein'],
    },
  },
  {
    key: 'vms',
    name: 'VMS massive sulfide ore',
    short: 'VMS sulfide',
    setup: {
      ...BASE,
      phases: [3, 7],
      features: { veinsAndHalos: true, glints: true, patchy: false },
      textures: ['sulfideOre'],
      lithologies: ['vms-sulfide'],
    },
  },
  {
    key: 'orogenic',
    name: 'Orogenic & metamorphic',
    short: 'Orogenic',
    setup: {
      ...BASE,
      phases: [3, 7],
      features: { veinsAndHalos: true, glints: false, patchy: false },
      textures: ['foliated', 'banded', 'folded', 'porphyroblastic'],
      lithologies: ['pelitic', 'amphibolite'],
    },
  },
  {
    key: 'sedimentary',
    name: 'Sedimentary & reservoir',
    short: 'Sedimentary',
    setup: {
      ...BASE,
      phases: [3, 6],
      features: { veinsAndHalos: false, glints: false, patchy: false },
      textures: ['sandstone', 'conglomerate', 'breccia', 'oolitic', 'bioclastic'],
    },
  },
  {
    key: 'trace',
    name: 'Trace sulfides (<5%)',
    short: 'Trace sulfides',
    setup: {
      ...BASE,
      phases: [2, 4],
      abundance: 'traceHeavy',
      features: { veinsAndHalos: false, glints: true, patchy: false },
      pinnedMinerals: ['pyrite', 'chalcopyrite'],
      mineralPinMode: 'only',
    },
  },
  {
    key: 'blind',
    name: 'Blind free-for-all',
    short: 'Blind',
    setup: { ...BASE, lookalikes: 'tight', phases: [4, 8], features: { veinsAndHalos: true, glints: true, patchy: true }, colorMode: 'blind' },
  },
];
export const presetByKey = (key: string | null) => PRESETS.find((p) => p.key === key) ?? null;

/** A preset's setup, keeping the player's row switches. */
export function fromPreset(key: string, rows?: Partial<RowOptions>): Setup {
  const p = presetByKey(key) ?? PRESETS[0];
  return { ...structuredClone(p.setup), preset: p.key, ...(rows && Object.keys(rows).length ? { rows: { ...rows } } : {}) };
}

export const DEFAULT_SETUP: Setup = fromPreset('general');

// ---- The pool -----------------------------------------------------------------------------

const realistic = (s: Pick<Setup, 'colorMode'>) => s.colorMode !== 'blind';

/** The lithologies the setup allows (all of them when none is ticked, or in blind palette). */
export function lithologiesOf(setup: Setup): Lithology[] {
  return realistic(setup) && setup.lithologies.length ? LITHOLOGIES.filter((l) => setup.lithologies.includes(l.id)) : LITHOLOGIES;
}

/** The phase range a texture can draw within the setup's range, or null when they do not meet. */
export function phasesFor(t: RockType, [lo, hi]: [number, number]): [number, number] | null {
  const [a, b] = ROCK_TYPES[t].phases;
  const l = Math.max(lo, a);
  const h = Math.min(hi, b);
  return l <= h ? [l, h] : null;
}

/** Why a ticked texture is left out of the pool, or null when it is in. */
export function excludedBecause(t: RockType, setup: Setup): string | null {
  if (!rowsOf(setup).groundmass && t === 'fineGrained') return 'Groundmass row off';
  if (!phasesFor(t, setup.phases)) {
    const [a, b] = ROCK_TYPES[t].phases;
    return `Draws ${a}–${b} phases`;
  }
  if (realistic(setup) && setup.lithologies.length && !lithologiesOf(setup).some((l) => l.textures.includes(t))) return 'No ticked lithology';
  return null;
}

/** The textures a fresh sample may be, in panel order. Empty means the setup can serve nothing. */
export function poolOf(setup: Setup): RockType[] {
  const ticked = setup.textures.length ? ALL_TYPES.filter((t) => setup.textures.includes(t)) : ALL_TYPES;
  return ticked.filter((t) => excludedBecause(t, setup) === null);
}

// ---- One sample: what shapes the rock ----------------------------------------------------

/**
 * Everything that shapes one rock besides its seed, written into its ID. `suite` and
 * `overprint` are resolved when the sample is made, so the ID does not depend on the setup
 * of whoever opens it. `overprint` undefined leaves the overprint to the generator.
 */
export type SampleConfig = {
  texture: RockType;
  suite: string | null;
  overprint: string | null | undefined;
  phases: [number, number];
  lookalikes: LookalikeMode;
  abundance: AbundanceMode;
  features: Features;
  colorMode: ColorMode;
  pins: string[];
  pinMode: PinMode;
  lookalikeSet: string[] | null;
};

/** Every sample is generated at this level; the dials replace what the level would set. */
export const GAME_LEVEL = 5;

/** What the dials ask of the generator. */
export function genOptions(c: SampleConfig): GenOptions {
  const real = c.colorMode !== 'blind';
  return {
    catalogue: real,
    ...(real && c.suite ? { suite: c.suite } : {}),
    ...(real && c.overprint !== undefined ? { overprint: c.overprint } : {}),
    minPhases: c.phases[0],
    maxPhases: c.phases[1],
    // Levels 4 to 6 have one pair at ΔE 0.10..0.07; levels 10 to 12 two or three at 0.035..0.02.
    lookalikePairs: c.lookalikes === 'none' ? [0, 0] : c.lookalikes === 'one' ? [1, 1] : [2, 3],
    lookalikeGap: c.lookalikes === 'none' ? 0 : c.lookalikes === 'one' ? 0.08 : 0.035,
    // Balanced keeps level 1's chance of a trace-heavy rock (0.4); trace-heavy always has one or two phases under 5%.
    traceHeavyChance: c.abundance === 'traceHeavy' ? 1 : 0.4,
    halos: c.features.veinsAndHalos,
    veinBlebs: c.features.veinsAndHalos,
    complexVeins: c.features.veinsAndHalos,
    glints: c.features.glints,
    uneven: c.features.patchy,
    ...(real && c.pins.length ? { includeMinerals: c.pins, onlyIncluded: c.pinMode === 'only' } : {}),
    ...(real && c.lookalikeSet && c.lookalikes !== 'none' ? { lookalikeSet: c.lookalikeSet } : {}),
  };
}

export const recipeOf = (seed: number, c: SampleConfig): Recipe => makeRecipe(seed, GAME_LEVEL, genOptions(c), { texture: c.texture });

/** A small seeded stream for the picks, from the sample's seed (mulberry32). */
function picker(seed: number) {
  let a = hash32(`setup:${seed}`) >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pick = <T>(list: readonly T[], weight: (x: T) => number = () => 1): T => {
    const total = list.reduce((s, x) => s + weight(x), 0);
    let r = next() * total;
    for (const x of list) if ((r -= weight(x)) < 0) return x;
    return list[list.length - 1];
  };
  return { next, pick };
}

/** Texture, lithology and overprint for one seed, picked from the pool; null when the pool is empty. */
export function configFor(setup: Setup, seed: number): SampleConfig | null {
  const pool = poolOf(setup);
  if (!pool.length) return null;
  const rng = picker(seed);
  const texture = rng.pick(pool);
  const real = realistic(setup);
  let suite: Suite | null = null;
  let overprint: string | null | undefined;
  if (real) {
    const fits = lithologiesOf(setup).filter((l) => l.textures.includes(texture));
    // A texture no lithology lists (none today) is left to the generator's own pick.
    suite = fits.length ? rng.pick(fits, (l) => l.suite.weight).suite : null;
    if (!setup.features.veinsAndHalos) overprint = null;
    else if (setup.overprints.length) {
      const allowed = setup.overprints.filter((o) => !suite || suite.overprint.includes(o));
      overprint = allowed.length ? rng.pick(allowed) : null;
    }
  }
  return {
    texture,
    suite: suite?.id ?? null,
    overprint,
    phases: phasesFor(texture, setup.phases)!,
    lookalikes: setup.lookalikes,
    abundance: setup.abundance,
    features: { ...setup.features },
    colorMode: setup.colorMode,
    pins: real ? setup.pinnedMinerals.slice() : [],
    pinMode: setup.mineralPinMode,
    lookalikeSet: real && setup.lookalikes !== 'none' ? setup.lookalikeSet : null,
  };
}

/** How far a recipe falls short of what was asked: 0 when it is all there. */
export function shortfall(r: Recipe, c: SampleConfig, rows: RowOptions): number {
  let miss = 0;
  const n = r.minerals.length;
  if (n < c.phases[0] || n > c.phases[1]) miss += 10;
  // Groundmass off: no rock with a fine groundmass. Leaving it out of the 100 instead would
  // turn a 5% phenocryst into "25% of the visible crystals", which nobody logs.
  if (!rows.groundmass && r.minerals.some((m) => m.kind === 'aphanitic')) miss += 100;
  if (c.colorMode !== 'blind' && c.pins.length) {
    const has = new Set(r.minerals.map((m) => m.mineral));
    // Must include: all of them. Only these: at least one.
    const missing = c.pins.filter((id) => !has.has(id)).length;
    miss += c.pinMode === 'only' ? (missing === c.pins.length ? 1 : 0) : missing;
  }
  return miss;
}

/**
 * A fresh sample the setup allows. Each try derives a seed and its picks from `nextSeed`,
 * makes the recipe (cheap, no painting) and keeps the first one with nothing missing, or the
 * closest after `tries`, so the game never stalls on a setup it cannot fully meet.
 */
export function pickSample(setup: Setup, nextSeed: () => number, tries = 40): { seed: number; config: SampleConfig } | null {
  const rows = rowsOf(setup);
  let best: { seed: number; config: SampleConfig; miss: number } | null = null;
  for (let k = 0; k < tries; k++) {
    const seed = nextSeed();
    const config = configFor(setup, seed);
    if (!config) return null;
    const miss = shortfall(recipeOf(seed, config), config, rows);
    if (miss === 0) return { seed, config };
    if (!best || miss < best.miss) best = { seed, config, miss };
  }
  return best && { seed: best.seed, config: best.config };
}

/** A fixed sequence of seeds, so thumbnails show the same rock every time. */
export function seedSequence(start = 1): () => number {
  let k = start;
  return () => Math.imul(k++, 0x9e3779b1) >>> 0;
}

// ---- Sample IDs ---------------------------------------------------------------------------

const B32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const enc = (v: number) => B32[v];
const dec = (ch: string) => B32.indexOf(ch.toUpperCase().replace('O', '0').replace(/[IL]/, '1'));

/**
 * Sample ID of a rock made from a setup: "v<version>s-<seed>-<config>", e.g.
 * "v9s-3KF9QZ0-74A1220". The older form "v9.5-3KF9QZ0" (seed and level) still opens.
 * Config characters, in base 32: texture, lithology (0 the generator's), overprint (0 the
 * generator's, 1 none, then OVERPRINTS), fewest and most phases, lookalikes × abundance ×
 * colours, features, pin mode × lookalike set, then two characters per pinned mineral.
 */
export function gameId(seed: number, c: SampleConfig, version = GEN_VERSION): string {
  const lith = c.suite ? LITHOLOGY_IDS.indexOf(c.suite as (typeof LITHOLOGY_IDS)[number]) + 1 : 0;
  const over = c.overprint === undefined ? 0 : c.overprint === null ? 1 : OVERPRINTS.findIndex((o) => o.id === c.overprint) + 2;
  const look = ['none', 'one', 'tight'].indexOf(c.lookalikes);
  const dial =
    look * 4 +
    (c.abundance === 'traceHeavy' ? 2 : 0) +
    (c.colorMode === 'realistic' ? 1 : 0) +
    (c.colorMode === 'varied' ? 16 : 0);
  const feat = (c.features.veinsAndHalos ? 1 : 0) + (c.features.glints ? 2 : 0) + (c.features.patchy ? 4 : 0);
  const pin = (c.pinMode === 'only' ? 1 : 0) + (lookalikeSetIndex(c.lookalikeSet) + 1) * 2;
  const pins = c.pins.map((id) => MINERAL_IDS.indexOf(id as (typeof MINERAL_IDS)[number])).filter((i) => i >= 0);
  const code = [ALL_TYPES.indexOf(c.texture), lith, over, c.phases[0], c.phases[1], dial, feat, pin].map(enc).join('') + pins.map((i) => enc(i >> 5) + enc(i & 31)).join('');
  return `v${version}s-${seedToId(seed)}-${code}`;
}

/** Reads a setup sample ID in any letter case; null for anything else (including the older form). */
export function parseGameId(id: string): { version: number; seed: number; config: SampleConfig } | null {
  const m = /^\s*v(\d{1,4})s-([0-9A-Za-z]{1,7})-([0-9A-Za-z]{8,40})\s*$/i.exec(id);
  if (!m) return null;
  const seed = idToSeed(m[2]);
  const v = [...m[3]].map(dec);
  if (seed === null || v.some((x) => x < 0) || (v.length - 8) % 2) return null;
  const [tex, lith, over, lo, hi, dial, feat, pin] = v;
  const texture = ALL_TYPES[tex];
  const varied = !!(dial & 16);
  const dialBase = dial & 15;
  const look = (['none', 'one', 'tight'] as const)[dialBase >> 2];
  const set = (pin >> 1) - 1;
  if (!texture || lith > LITHOLOGY_IDS.length || over > OVERPRINTS.length + 1 || !look || (varied && (dialBase & 1)) || feat > 7 || set >= LOOKALIKE_SETS.length) return null;
  if (lo < MIN_PHASES || hi > MAX_PHASES || lo > hi) return null;
  const pins: string[] = [];
  for (let k = 8; k < v.length; k += 2) {
    const id = MINERAL_IDS[v[k] * 32 + v[k + 1]];
    if (!id) return null;
    pins.push(id);
  }
  return {
    version: Number(m[1]),
    seed,
    config: {
      texture,
      suite: lith ? LITHOLOGY_IDS[lith - 1] : null,
      overprint: over === 0 ? undefined : over === 1 ? null : OVERPRINTS[over - 2].id,
      phases: [lo, hi],
      lookalikes: look,
      abundance: dialBase & 2 ? 'traceHeavy' : 'balanced',
      colorMode: varied ? 'varied' : dialBase & 1 ? 'realistic' : 'blind',
      features: { veinsAndHalos: !!(feat & 1), glints: !!(feat & 2), patchy: !!(feat & 4) },
      pins,
      pinMode: pin & 1 ? 'only' : 'include',
      lookalikeSet: set >= 0 ? LOOKALIKE_SETS[set].minerals.slice() : null,
    },
  };
}

// ---- Words --------------------------------------------------------------------------------

export const phasesText = ([lo, hi]: [number, number]) => (lo === hi ? `${lo} exact` : lo === MIN_PHASES && hi === MAX_PHASES ? `${lo}–${hi} · any` : `${lo}–${hi}`);

export const LOOKALIKE_LABEL: Record<LookalikeMode, string> = { none: 'No lookalikes', one: '1 lookalike pair', tight: '2+ tight lookalikes' };

/** Header summary, e.g. "Porphyry Cu · 4 textures · 3–6 phases" or "Custom · 16 textures · realistic". */
export function setupSummary(setup: Setup): string {
  const p = presetByKey(setup.preset);
  const n = poolOf(setup).length;
  const [lo, hi] = setup.phases;
  const phases = lo === hi ? `${lo} phases` : lo === MIN_PHASES && hi === MAX_PHASES ? 'any phases' : `${lo}–${hi} phases`;
  return `${p ? p.short : 'Custom'} · ${n} texture${n === 1 ? '' : 's'} · ${phases}${setup.colorMode === 'blind' ? ' · blind' : setup.colorMode === 'varied' ? ' · natural range' : ''}`;
}

/** One line under the sheet title, without giving the rock type away: "1 lookalike pair · Veins & glints · Realistic rocks". */
export function challengeLine(c: Pick<SampleConfig, 'lookalikes' | 'abundance' | 'features' | 'colorMode'>): string {
  const f = c.features;
  const feats = [f.veinsAndHalos && 'Veins', f.glints && 'glints', f.patchy && 'patchy'].filter(Boolean) as string[];
  const featText = feats.length ? feats.map((w, i) => (i ? w : w[0].toUpperCase() + w.slice(1))).join(feats.length === 2 ? ' & ' : ', ') : 'No overprints';
  const colorText = c.colorMode === 'blind' ? 'Blind palette' : c.colorMode === 'varied' ? 'Natural colour range' : 'Realistic rocks';
  return [LOOKALIKE_LABEL[c.lookalikes], c.abundance === 'traceHeavy' ? 'Trace-heavy' : null, featText, colorText].filter(Boolean).join(' · ');
}

// ---- Storage ------------------------------------------------------------------------------

const pickList = <T extends string>(raw: unknown, ok: readonly string[]): T[] => (Array.isArray(raw) ? [...new Set(raw.filter((x): x is T => typeof x === 'string' && ok.includes(x)))] : []);
const oneOf = <T extends string>(raw: unknown, ok: readonly T[], fallback: T): T => (ok.includes(raw as T) ? (raw as T) : fallback);
const phaseNum = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? Math.min(MAX_PHASES, Math.max(MIN_PHASES, Math.round(x))) : null);

function cleanRows(raw: unknown): Partial<RowOptions> {
  const rows: Partial<RowOptions> = {};
  const r = (raw ?? {}) as Partial<Record<keyof RowOptions, unknown>>;
  for (const { key } of ROW_SWITCHES) if (r[key] === false) rows[key] = false;
  return rows;
}

/**
 * Storage is additive: anything unknown is dropped, missing means the default. A setup saved
 * before the redesign, `{ off, count, rows }`, keeps its rock types, count and rows.
 */
export function cleanSetup(raw: unknown): Setup {
  if (raw === null || typeof raw !== 'object' || !Object.keys(raw).length) return structuredClone(DEFAULT_SETUP);
  const s = raw as Record<string, unknown>;
  const rows = cleanRows(s.rows);
  const withRows = (x: Setup): Setup => {
    const out = { ...x };
    delete out.rows;
    return Object.keys(rows).length ? { ...out, rows } : out;
  };
  const legacy = !('phases' in s) && ('off' in s || 'count' in s);
  if (legacy) {
    const off = pickList<RockType>(s.off, ALL_TYPES);
    const count = typeof s.count === 'number' && s.count >= 4 && s.count <= 8 ? Math.round(s.count) : null;
    // The old list named the rocks left out, among the twelve it served; the four it never
    // served stay out of a custom list, so the player gets the rocks they picked.
    const old = ALL_TYPES.filter((t) => !['folded', 'porphyroblastic', 'oolitic', 'bioclastic', 'komatiite', 'variolitic', 'ophitic', 'pyroclastic', 'sulfideOre', 'laminated', 'mylonite'].includes(t));
    const textures = off.length ? old.filter((t) => !off.includes(t)) : [];
    const custom = off.length > 0 || count !== null;
    return withRows({ ...DEFAULT_SETUP, textures, phases: count === null ? [MIN_PHASES, MAX_PHASES] : [count, count], preset: custom ? null : 'general' });
  }
  const lo = phaseNum(Array.isArray(s.phases) ? s.phases[0] : null) ?? MIN_PHASES;
  const hi = phaseNum(Array.isArray(s.phases) ? s.phases[1] : null) ?? MAX_PHASES;
  const f = (s.features ?? {}) as Partial<Record<keyof Features, unknown>>;
  const set = Array.isArray(s.lookalikeSet) ? LOOKALIKE_SETS.find((x) => x.minerals.join() === (s.lookalikeSet as unknown[]).join()) : undefined;
  const preset = typeof s.preset === 'string' && presetByKey(s.preset) ? s.preset : null;
  return withRows({
    lookalikes: oneOf(s.lookalikes, ['none', 'one', 'tight'] as const, BASE.lookalikes),
    phases: [Math.min(lo, hi), Math.max(lo, hi)],
    abundance: oneOf(s.abundance, ['balanced', 'traceHeavy'] as const, BASE.abundance),
    features: {
      veinsAndHalos: typeof f.veinsAndHalos === 'boolean' ? f.veinsAndHalos : BASE.features.veinsAndHalos,
      glints: typeof f.glints === 'boolean' ? f.glints : BASE.features.glints,
      patchy: typeof f.patchy === 'boolean' ? f.patchy : BASE.features.patchy,
    },
    colorMode: oneOf(s.colorMode, ['blind', 'realistic', 'varied'] as const, BASE.colorMode),
    textures: pickList<RockType>(s.textures, ALL_TYPES),
    lithologies: pickList<string>(s.lithologies, LITHOLOGY_IDS),
    overprints: pickList<string>(s.overprints, OVERPRINTS.map((o) => o.id)),
    pinnedMinerals: pickList<string>(s.pinnedMinerals, MINERAL_IDS),
    mineralPinMode: oneOf(s.mineralPinMode, ['include', 'only'] as const, 'include'),
    lookalikeSet: set ? set.minerals.slice() : null,
    preset,
  });
}
