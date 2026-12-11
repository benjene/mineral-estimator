// Generates a compact 12-specimen (4 x 3) contact sheet showcasing the petrobiblos
// rock-physics and microstructure synthesis engine behind Mineral Estimator.
//
//   npm run sheet:mini
//
// Requires Chromium and ImageMagick (`magick`).
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chooseScaleBar, GEN_VERSION, linearToSrgb8, renderSample, synthesize } from 'petrobiblos';
import { encodePngRgba } from 'petrobiblos/node';
import { PRESETS } from 'petrobiblos/presets';

const SRGB_TO_LIN = Float32Array.from({ length: 256 }, (_, i) => {
  const s = i / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
});
const LANCZOS_A = 3;
const sinc = (x) => (Math.abs(x) < 1e-8 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x));
const lanczos3 = (x) => (Math.abs(x) >= LANCZOS_A ? 0 : sinc(x) * sinc(x / LANCZOS_A));

function buildWeights(srcLen, dstLen) {
  const scale = srcLen / dstLen;
  const support = LANCZOS_A * Math.max(1, scale);
  const maxTaps = Math.ceil(support * 2) + 2;
  const offsets = new Int32Array(dstLen);
  const counts = new Int32Array(dstLen);
  const weights = new Float32Array(dstLen * maxTaps);
  const invScale = Math.min(1, dstLen / srcLen);
  for (let d = 0; d < dstLen; d++) {
    const center = (d + 0.5) * scale - 0.5;
    const left = Math.max(0, Math.floor(center - support));
    const right = Math.min(srcLen - 1, Math.ceil(center + support));
    offsets[d] = left;
    let sum = 0;
    let k = 0;
    const base = d * maxTaps;
    for (let s = left; s <= right; s++) {
      const w = lanczos3((s - center) * invScale);
      weights[base + k++] = w;
      sum += w;
    }
    counts[d] = k;
    const invSum = sum > 0 ? 1 / sum : 1;
    for (let j = 0; j < k; j++) weights[base + j] *= invSum;
  }
  return { offsets, counts, weights, maxTaps };
}

function lanczosDownsampleRgba(src, sw, sh, dw, dh) {
  const wx = buildWeights(sw, dw);
  const wy = buildWeights(sh, dh);
  const tmp = new Float32Array(dw * sh * 4);
  for (let y = 0; y < sh; y++) {
    const rowOff = y * sw * 4;
    const dstRow = y * dw * 4;
    for (let dx = 0; dx < dw; dx++) {
      const left = wx.offsets[dx];
      const cnt = wx.counts[dx];
      const wb = dx * wx.maxTaps;
      let anyTrans = false;
      for (let k = 0; k < cnt; k++) {
        if (src[rowOff + (left + k) * 4 + 3] < 255) {
          anyTrans = true;
          break;
        }
      }
      const out = dstRow + dx * 4;
      if (!anyTrans) {
        let r = 0, g = 0, b = 0;
        for (let k = 0; k < cnt; k++) {
          const w = wx.weights[wb + k];
          const o = rowOff + (left + k) * 4;
          r += SRGB_TO_LIN[src[o]] * w;
          g += SRGB_TO_LIN[src[o + 1]] * w;
          b += SRGB_TO_LIN[src[o + 2]] * w;
        }
        tmp[out] = r;
        tmp[out + 1] = g;
        tmp[out + 2] = b;
        tmp[out + 3] = 1;
      } else {
        let r = 0, g = 0, b = 0, aSum = 0, wPosSum = 0;
        for (let k = 0; k < cnt; k++) {
          const w = wx.weights[wb + k];
          if (w <= 0) continue;
          const o = rowOff + (left + k) * 4;
          const sa = src[o + 3] / 255;
          const wa = w * sa;
          wPosSum += w;
          aSum += wa;
          if (wa > 0) {
            r += SRGB_TO_LIN[src[o]] * wa;
            g += SRGB_TO_LIN[src[o + 1]] * wa;
            b += SRGB_TO_LIN[src[o + 2]] * wa;
          }
        }
        const aOut = wPosSum > 0 ? aSum / wPosSum : 0;
        if (aSum > 1e-6) {
          const s = aOut / aSum;
          tmp[out] = r * s;
          tmp[out + 1] = g * s;
          tmp[out + 2] = b * s;
          tmp[out + 3] = aOut;
        } else {
          tmp[out] = tmp[out + 1] = tmp[out + 2] = tmp[out + 3] = 0;
        }
      }
    }
  }
  const dst = new Uint8ClampedArray(dw * dh * 4);
  for (let dy = 0; dy < dh; dy++) {
    const top = wy.offsets[dy];
    const cnt = wy.counts[dy];
    const wb = dy * wy.maxTaps;
    const dstRow = dy * dw * 4;
    for (let x = 0; x < dw; x++) {
      let anyTrans = false;
      for (let k = 0; k < cnt; k++) {
        if (tmp[((top + k) * dw + x) * 4 + 3] < 0.9999) {
          anyTrans = true;
          break;
        }
      }
      const out = dstRow + x * 4;
      if (!anyTrans) {
        let r = 0, g = 0, b = 0;
        for (let k = 0; k < cnt; k++) {
          const w = wy.weights[wb + k];
          const o = ((top + k) * dw + x) * 4;
          r += tmp[o] * w;
          g += tmp[o + 1] * w;
          b += tmp[o + 2] * w;
        }
        dst[out] = linearToSrgb8(r);
        dst[out + 1] = linearToSrgb8(g);
        dst[out + 2] = linearToSrgb8(b);
        dst[out + 3] = 255;
      } else {
        let r = 0, g = 0, b = 0, aSum = 0, wPosSum = 0;
        for (let k = 0; k < cnt; k++) {
          const w = wy.weights[wb + k];
          if (w <= 0) continue;
          const o = ((top + k) * dw + x) * 4;
          const a = tmp[o + 3];
          wPosSum += w;
          aSum += w * a;
          if (a > 0) {
            r += tmp[o] * w;
            g += tmp[o + 1] * w;
            b += tmp[o + 2] * w;
          }
        }
        const aOut = wPosSum > 0 ? Math.min(1, Math.max(0, aSum / wPosSum)) : 0;
        if (aOut > 1e-6 && aSum > 1e-6) {
          const invA = 1 / aSum;
          dst[out] = linearToSrgb8(r * invA);
          dst[out + 1] = linearToSrgb8(g * invA);
          dst[out + 2] = linearToSrgb8(b * invA);
          dst[out + 3] = Math.round(aOut * 255);
        } else {
          dst[out] = dst[out + 1] = dst[out + 2] = dst[out + 3] = 0;
        }
      }
    }
  }
  return dst;
}

const MICRO_FOV = new Set(['porphyritic', 'sandstone', 'oolitic', 'bioclastic']);

// 12 representative specimens spanning igneous, economic/metamorphic, and sedimentary physics models.
const DEMOS = [
  // Row 1: Igneous & Volcanic Crystallization
  { id: 'seriate', seed: 227, level: 4, title: 'Seriate Quartz Syenite', cls: 'igneous', physics: 'Laguerre tessellation · log-linear CSD (Marsh 1988)' },
  { id: 'porphyritic', seed: 492, level: 8, title: 'Quartz Porphyry', cls: 'igneous', physics: '3D crystal sections & glomerocrysts (Morgan 2006)' },
  { id: 'vesicular', seed: 13722, level: 10, title: 'Lined Vesicular Basalt', cls: 'igneous', physics: 'Power-law vesicles, coalescence & rim lining' },
  { id: 'komatiite', seed: 3201, level: 6, title: 'Spinifex Komatiite', cls: 'igneous', physics: 'Directional skeletal olivine plate-spinifex books' },

  // Row 2: Economic Geology & Metamorphic Fabrics
  { id: 'sulfideOre', seed: 4019, level: 7, title: 'Massive Sulfide Ore', cls: 'metamorphic', physics: 'Durchbewegung ductile Po–Py–Ccp ore fabric' },
  { id: 'porphyroblastic', seed: 3001, level: 4, title: 'Garnet Amphibolite', cls: 'metamorphic', physics: 'Porphyroblasts, deflected foliation & strain shadows' },
  { id: 'banded', seed: 1427, level: 4, title: 'Banded Hornblende Gneiss', cls: 'metamorphic', physics: 'Metamorphic compositional banding & foliation' },
  { id: 'mylonite', seed: 4401, level: 6, title: 'S–C Mylonite', cls: 'metamorphic', physics: 'Quartz ribbons, mica fish & sheared sigma clasts' },

  // Row 3: Sedimentary & Hydrothermal Microstructures
  { id: 'sandstone', seed: 1640, level: 5, title: 'Porous Quartz Arenite', cls: 'sedimentary', physics: 'Detrital packing, syntaxial quartz cement & pores' },
  { id: 'breccia', seed: 2040, level: 5, title: 'Hydrothermal Breccia', cls: 'fault', physics: 'Angular clast fragmentation & cross-cutting matrix' },
  { id: 'oolitic', seed: 2401, level: 4, title: 'Ooid Grainstone', cls: 'sedimentary', physics: 'Concentric tangential ooids, sparry calcite & pores' },
  { id: 'bioclastic', seed: 2656, level: 5, title: 'Bioclastic Packstone', cls: 'sedimentary', physics: 'Bedding-parallel shell valves, crinoids & spar' },
];

const TILE = 264;
const CARD_W = 278;
const WIDTH = 1220;
const RENDER_SCALE = 2;

const root = fileURLToPath(new URL('..', import.meta.url));
const out = resolve(join(root, 'docs', 'screenshots', 'mini-contact-sheet.png'));
mkdirSync(join(root, 'docs', 'screenshots'), { recursive: true });
const work = mkdtempSync(join(tmpdir(), 'mineral-est-mini-sheet-'));
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

const t0 = performance.now();
const cards = DEMOS.map((d, idx) => {
  const isMicro = MICRO_FOV.has(d.id);
  const s = synthesize({ seed: d.seed, level: d.level, texture: d.id, ...(isMicro ? { outline: 'circle' } : {}) });
  const raw = renderSample(s, { scale: RENDER_SCALE, ...(isMicro ? { domeLighting: false } : { studioShadow: true }) });
  const small = lanczosDownsampleRgba(raw, s.width * RENDER_SCALE, s.height * RENDER_SCALE, TILE, TILE);
  const filename = `tile-${idx}.png`;
  writeFileSync(join(work, filename), encodePngRgba(small, TILE, TILE));
  const bar = s.mmPerCell != null ? chooseScaleBar(TILE, (s.width * s.mmPerCell) / TILE) : null;
  const fov = PRESETS[d.id]?.fovMm;
  const scaleHtml = bar ? `<div class="scale"><span>${esc(bar.label)}</span><i style="width:${bar.lengthPx}px"></i></div>` : '';
  const tileCls = isMicro ? 'tile micro' : 'tile macro';
  const merged = new Map();
  s.recipe.minerals.forEach((m, i) => {
    const name = m.name ?? `Phase ${i + 1}`;
    merged.set(name, (merged.get(name) ?? 0) + s.truth[i]);
  });
  const topMinerals = [...merged.entries()]
    .filter(([, pct]) => pct >= 1)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([name, pct]) => `${name} ${pct.toFixed(0)}%`)
    .join(' · ');

  return `<figure>
    <div class="${tileCls}">
      <img src="${filename}" width="${TILE}" height="${TILE}">
      ${fov != null ? `<span class="fov-chip">FOV ${fov} mm</span>` : ''}
      ${scaleHtml}
    </div>
    <figcaption>
      <div class="cap-top"><span class="title">${esc(d.title)}</span><span class="cat ${d.cls}">${d.cls}</span></div>
      <div class="physics">${esc(d.physics)}</div>
      <div class="truth">${esc(topMinerals)}</div>
    </figcaption>
  </figure>`;
});

const HEIGHT = 1236;
const html = `<!doctype html><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0;padding:0}
html,body{background:#f5f3ee}
body{width:${WIDTH}px;padding:0 30px;font-family:"Noto Sans",system-ui,sans-serif;color:#18191b}
header{height:106px;border-bottom:1.5px solid #d8d3c8;position:relative;padding-top:24px}
h1{font-size:28px;line-height:34px;font-weight:800;letter-spacing:-0.4px;color:#151618}
header p{font-size:13.6px;line-height:20px;color:#5c5b55;margin-top:4px;max-width:860px}
.pill{position:absolute;right:0;top:28px;font:600 11.5px/24px "Noto Sans Mono",monospace;background:#23262c;color:#ece9e0;border-radius:6px;padding:2px 12px;letter-spacing:0.1px}
.grid{display:grid;grid-template-columns:repeat(4,${CARD_W}px);gap:22px 16px;padding:22px 0 20px}
figure{width:${CARD_W}px}
.tile{position:relative;width:${CARD_W}px;height:${CARD_W}px;border:1px solid #484c54;border-radius:10px;padding:6px;overflow:hidden}
.tile.macro{background:radial-gradient(circle at 50% 44%,#7b7f86 0%,#63676e 62%,#4c5058 100%);box-shadow:inset 0 1px 0 rgba(255,255,255,.15),inset 0 0 22px rgba(10,12,16,.24)}
.tile.macro img{display:block;border-radius:4px}
.tile.micro{background:radial-gradient(circle at 50% 50%,#3e4249 0%,#2b2f36 70%,#202329 100%);box-shadow:inset 0 1px 0 rgba(255,255,255,.1),inset 0 0 18px rgba(0,0,0,.35)}
.tile.micro img{display:block;border-radius:50%;box-shadow:0 0 0 1.5px rgba(255,255,255,.18),0 4px 12px rgba(0,0,0,.45)}
.fov-chip{position:absolute;left:10px;top:10px;font:600 9.5px/14px "Noto Sans Mono",monospace;color:#f5f3ee;background:rgba(16,18,22,.68);border:1px solid rgba(255,255,255,.14);border-radius:4px;padding:1.5px 6px}
.scale{position:absolute;right:10px;bottom:10px;display:flex;flex-direction:column;align-items:flex-end;gap:2.5px;padding:3px 6px 4px;border-radius:4px;background:rgba(16,18,22,.72);border:1px solid rgba(255,255,255,.14)}
.scale span{font:600 9.5px/10px "Noto Sans Mono",monospace;color:#f5f3ee;letter-spacing:-0.15px}
.scale i{position:relative;display:block;height:2px;background:#f5f3ee}
.scale i::before,.scale i::after{content:"";position:absolute;top:-1.5px;width:1px;height:5px;background:#f5f3ee}
.scale i::before{left:0}.scale i::after{right:0}
figcaption{padding:7px 2px 0;display:flex;flex-direction:column;gap:2px}
.cap-top{display:flex;justify-content:space-between;align-items:center;gap:6px}
.title{font-size:13.5px;font-weight:750;letter-spacing:-0.15px;color:#18191b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cat{font-size:9px;line-height:15px;font-weight:700;letter-spacing:0.45px;text-transform:uppercase;border-radius:4px;padding:0 6px;flex-shrink:0}
.igneous{background:#f3dfd7;color:#99321b}.metamorphic{background:#dae3f2;color:#274684}.sedimentary{background:#f3e6c9;color:#805208}.fault{background:#e4ded7;color:#4f463d}
.physics{font-size:10.6px;line-height:14.5px;color:#52514b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.truth{font:500 9.4px/14px "Noto Sans Mono",monospace;color:#78766e;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
footer{border-top:1.5px solid #d8d3c8;height:52px;padding-top:14px;font-size:12px;line-height:18px;color:#76756e;display:flex;justify-content:space-between}
</style>
<header>
  <h1>Petrobiblos Engine — 12 Rock Microstructure Demos</h1>
  <p>Representative specimens synthesized deterministically by the underlying rock-physics engine powering Mineral Estimator (23 textures, 15 geological suites, exact pixel-counted truth).</p>
  <div class="pill">gen-v${GEN_VERSION}  ·  12 / 23 textures  ·  94-mineral catalogue</div>
</header>
<div class="grid">${cards.join('')}</div>
<footer>
  <span>Zero external textures or raster assets — every crystal, pore, vein, and foliation is synthesized procedurally from seed</span>
  <span>github.com/benjene/mineral-estimator</span>
</footer>`;

const htmlPath = join(work, 'mini-sheet.html');
const shot = join(work, 'mini-sheet.png');
writeFileSync(htmlPath, html);

execFileSync(
  process.env.CHROMIUM || '/usr/bin/chromium',
  [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    '--hide-scrollbars',
    '--force-device-scale-factor=1',
    `--window-size=${WIDTH},${HEIGHT}`,
    `--screenshot=${shot}`,
    pathToFileURL(htmlPath).href,
  ],
  { stdio: 'ignore' },
);
execFileSync('magick', [shot, '-strip', '-define', 'png:compression-level=9', '-define', 'png:compression-filter=5', out]);
rmSync(work, { recursive: true, force: true });
console.log(`Wrote ${out} in ${((performance.now() - t0) / 1000).toFixed(2)}s`);
