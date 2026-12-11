import { deltaE, DISTINCT, hash32, inGamut, oklch, type Lab, type Oklch, type Sample } from 'petrobiblos';

/**
 * Extended natural hand-sample colour varieties in OKLCH for rock-forming & ore minerals,
 * matching `petrobiblos` `trainer.naturalColors`.
 *
 * Provenance:
 * - Hue families grounded in Deer, Howie & Zussman (2013, `Deer_2013_RockForming-Minerals.pdf`)
 *   and USGS Spectral Library v7 / ECOSTRESS v1.0 VIS spectra (`[LIT-DERIVED]`).
 * - Intact-crystal macroscopic OKLCH lightness/chroma calibrated from powdered reflectance
 *   anchors as `[HEURISTIC-UNTUNED]` pending practicing-geologist sign-off.
 */
export const NATURAL_COLOR_VARIETIES: Readonly<Record<string, readonly Oklch[]>> = {
  quartz: [
    { L: 0.44, C: 0.028, h: 68 },  // smoky brown
    { L: 0.78, C: 0.058, h: 12 },  // rose pink
    { L: 0.68, C: 0.068, h: 145 }, // green prasiolite / aventurine
    { L: 0.62, C: 0.072, h: 302 }, // pale amethyst
    { L: 0.76, C: 0.088, h: 82 },  // citrine
  ],
  garnet: [
    { L: 0.42, C: 0.105, h: 342 }, // purple rhodolite
    { L: 0.56, C: 0.125, h: 52 },  // orange spessartine
    { L: 0.52, C: 0.082, h: 140 }, // olive-green grossular / uvarovite
  ],
  plagioclase: [
    { L: 0.76, C: 0.062, h: 38 },  // salmon-pink oligoclase / peristerite
    { L: 0.72, C: 0.045, h: 48 },  // warm pinkish-buff andesine
  ],
  'k-feldspar': [
    { L: 0.91, C: 0.009, h: 92 },  // white orthoclase / adularia
    { L: 0.68, C: 0.074, h: 174 }, // blue-green amazonite
    { L: 0.58, C: 0.102, h: 32 },  // brick-red microcline
  ],
  calcite: [
    { L: 0.80, C: 0.055, h: 16 },  // pink Mn-calcite
    { L: 0.75, C: 0.085, h: 80 },  // honey-amber calcite
  ],
  dolomite: [
    { L: 0.76, C: 0.052, h: 36 },  // pinkish-tan saddle dolomite
  ],
  sphalerite: [
    { L: 0.66, C: 0.105, h: 86 },  // honey-yellow cleiophane
    { L: 0.22, C: 0.022, h: 55 },  // black marmatite
  ],
  epidote: [
    { L: 0.48, C: 0.075, h: 112 }, // dark olive-green
    { L: 0.74, C: 0.095, h: 108 }, // yellowish-green
  ],
  chlorite: [
    { L: 0.40, C: 0.048, h: 106 }, // brownish-green Fe-chlorite
    { L: 0.68, C: 0.036, h: 135 }, // pale grey-green clinochlore
  ],
  olivine: [
    { L: 0.48, C: 0.062, h: 92 },  // brownish-green fayalitic
    { L: 0.78, C: 0.065, h: 112 }, // pale yellow-green forsterite
  ],
  pyroxene: [
    { L: 0.64, C: 0.064, h: 132 }, // pale apple-green diopside
    { L: 0.36, C: 0.045, h: 66 },  // dark bronze-brown augite
  ],
  hornblende: [
    { L: 0.28, C: 0.036, h: 62 },  // brownish-black basaltic hornblende
    { L: 0.38, C: 0.042, h: 136 }, // dark olive-green hornblende
  ],
  muscovite: [
    { L: 0.76, C: 0.048, h: 138 }, // pale green phengite
    { L: 0.74, C: 0.055, h: 86 },  // warm golden-tan muscovite
  ],
  biotite: [
    { L: 0.56, C: 0.062, h: 68 },  // coppery-tan phlogopite
    { L: 0.28, C: 0.028, h: 130 }, // greenish-black biotite
  ],
  staurolite: [
    { L: 0.52, C: 0.072, h: 72 },  // yellowish-brown
  ],
  kyanite: [
    { L: 0.80, C: 0.012, h: 240 }, // grey-white
    { L: 0.62, C: 0.065, h: 196 }, // greenish-blue
  ],
  andalusite: [
    { L: 0.50, C: 0.032, h: 112 }, // olive-grey
    { L: 0.46, C: 0.074, h: 34 },  // reddish-brown
  ],
  tourmaline: [
    { L: 0.30, C: 0.045, h: 62 },  // dark brown dravite
    { L: 0.34, C: 0.056, h: 152 }, // dark green verdelite
  ],
  pyrite: [
    { L: 0.66, C: 0.078, h: 78 },  // slightly tarnished bronze-brass
  ],
  chalcopyrite: [
    { L: 0.58, C: 0.112, h: 70 },  // tarnished deep copper-gold
  ],
};

function makeRng(seed: number) {
  let a = hash32(`natural-colors:${seed}`) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function jitterOklch(base: Oklch, rand: () => number): Lab {
  const L = Math.min(0.95, Math.max(0.14, base.L + (rand() * 2 - 1) * 0.032));
  const C = Math.max(0, base.C + (rand() * 2 - 1) * 0.012);
  const h = (base.h + (rand() * 2 - 1) * 7 + 360) % 360;
  const candidate = oklch(L, C, h);
  return inGamut(candidate) ? candidate : oklch(base.L, base.C, base.h);
}

function jitterLab(base: Lab, rand: () => number): Lab {
  const C = Math.hypot(base[1], base[2]);
  const h = C < 1e-4 ? 0 : ((Math.atan2(base[2], base[1]) * 180) / Math.PI + 360) % 360;
  return jitterOklch({ L: base[0], C, h }, rand);
}

/**
 * Deterministically diversifies mineral hand-sample colours across their natural DHZ (2013) / USGS v7
 * variety ranges + subtle specimen-to-specimen OKLCH drift so trainees cannot memorize a single fixed
 * game colour per mineral, while preserving `DISTINCT` separation and lookalike-pair ΔE gaps.
 */
export function applyNaturalColorRange(sample: Sample, seed: number): void {
  const ms = sample.recipe.minerals;
  const rand = makeRng(seed);
  const origLabs: Lab[] = ms.map((m) => [m.color.lab[0], m.color.lab[1], m.color.lab[2]]);
  const assigned: (Lab | null)[] = new Array(ms.length).fill(null);

  // First pass: non-void, non-follower phases
  for (let i = 0; i < ms.length; i++) {
    const m = ms[i];
    if (m.kind === 'void' || m.color.lookalikeOf !== null) continue;
    const otherLabs = ms.flatMap((o, j) => {
      if (j === i || o.kind === 'void' || o.color.lookalikeOf === i) return [];
      return [assigned[j] ?? origLabs[j]];
    });

    const extra = m.mineral ? NATURAL_COLOR_VARIETIES[m.mineral] : undefined;
    let nextLab: Lab | null = null;

    if (extra && extra.length && rand() < 0.68) {
      // Shuffle candidate natural varieties and pick first that stays DISTINCT from non-lookalike peers
      const order = extra.map((c, idx) => ({ c, k: rand() + idx * 1e-6 })).sort((a, b) => a.k - b.k);
      for (const { c } of order) {
        const trial = jitterOklch(c, rand);
        if (otherLabs.every((q) => deltaE(trial, q) >= DISTINCT * 0.92)) {
          nextLab = trial;
          break;
        }
      }
    }

    if (!nextLab) {
      const trial = jitterLab(origLabs[i], rand);
      nextLab = otherLabs.every((q) => deltaE(trial, q) >= DISTINCT * 0.85) ? trial : origLabs[i];
    }

    assigned[i] = nextLab;
    m.color = { ...m.color, lab: nextLab };
  }

  // Second pass: lookalike followers track their leader at the original ΔE gap
  for (let i = 0; i < ms.length; i++) {
    const m = ms[i];
    if (m.kind === 'void' || m.color.lookalikeOf === null) continue;
    const leaderIdx = m.color.lookalikeOf;
    const oldLeader = origLabs[leaderIdx];
    const newLeader = ms[leaderIdx].color.lab;
    const dL = origLabs[i][0] - oldLeader[0];
    const da = origLabs[i][1] - oldLeader[1];
    const db = origLabs[i][2] - oldLeader[2];
    const shifted: Lab = [
      Math.min(0.96, Math.max(0.12, newLeader[0] + dL)),
      newLeader[1] + da,
      newLeader[2] + db,
    ];
    if (inGamut(shifted)) {
      m.color = { ...m.color, lab: shifted };
    }
  }
}
