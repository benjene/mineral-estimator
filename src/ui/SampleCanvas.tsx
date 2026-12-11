import { useEffect, useRef } from 'react';
import { SCALE } from 'petrobiblos';

type Props = {
  pixels: Uint8ClampedArray;
  label: Uint8Array;
  size: number;
  /** Mineral(s) to highlight, or null for the full view. */
  highlight: number | number[] | null;
  /** Draw the label map in these flat colors instead of the rendered pixels (debug view). */
  flat?: string[];
  ariaLabel: string;
};

// Highlight colors: hot magenta (absent from the mineral palette) on a dark ring, rest greyed.
const HI: [number, number, number] = [255, 43, 214];

function hexRgb(h: string): [number, number, number] {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function paint(ctx: CanvasRenderingContext2D, p: Props) {
  const { pixels, label, size, highlight, flat } = p;
  const W = size * SCALE;
  const img = ctx.createImageData(W, W);
  const d = img.data;
  const flatRgb = flat?.map(hexRgb);
  const on = new Uint8Array(256);
  for (const m of highlight === null ? [] : typeof highlight === 'number' ? [highlight] : highlight) on[m] = 1;
  const hi = (j: number) => j >= 0 && j < label.length && on[label[j]] === 1;
  const ring = (i: number) => {
    const x = i % size;
    return (x > 0 && hi(i - 1)) || (x < size - 1 && hi(i + 1)) || hi(i - size) || hi(i + size);
  };
  for (let py = 0; py < W; py++) {
    const y = (py / SCALE) | 0;
    for (let px = 0; px < W; px++) {
      const i = y * size + ((px / SCALE) | 0);
      const o = (py * W + px) * 4;
      const m = label[i];
      if (m === 255) continue;
      d[o + 3] = 255;
      if (flatRgb) {
        const c = flatRgb[m];
        d[o] = c[0];
        d[o + 1] = c[1];
        d[o + 2] = c[2];
        continue;
      }
      const r = pixels[o];
      const g = pixels[o + 1];
      const b = pixels[o + 2];
      if (highlight === null) {
        d[o] = r;
        d[o + 1] = g;
        d[o + 2] = b;
      } else if (on[m]) {
        const lum = (0.3 * r + 0.59 * g + 0.11 * b) / 255;
        const k = 0.85 + 0.15 * lum;
        d[o] = HI[0] * k;
        d[o + 1] = HI[1] * k;
        d[o + 2] = HI[2] * k;
      } else if (ring(i)) {
        d[o] = d[o + 1] = d[o + 2] = 10;
      } else {
        // Greyed and compressed into a light-grey band so magenta always stands out
        // and the rock outline stays visible on the mid-grey stage.
        const lum = (0.3 * r + 0.59 * g + 0.11 * b) / 255;
        d[o] = d[o + 1] = d[o + 2] = 170 + 65 * lum;
      }
    }
  }
  ctx.putImageData(img, 0, 0);
}

export default function SampleCanvas(props: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { pixels, label, size, highlight, flat } = props;
  useEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (ctx) paint(ctx, props);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pixels, label, size, highlight, flat]);
  return <canvas ref={ref} width={size * SCALE} height={size * SCALE} className="mt-canvas" role="img" aria-label={props.ariaLabel} />;
}
