import { useEffect, useRef } from 'react';
import { SCALE } from 'petrobiblos';

type Props = {
  pixels: Uint8ClampedArray;
  label: Uint8Array;
  size: number;
  /** A point inside one of the mineral's grains, as fractions of the sample square. */
  at: { x: number; y: number };
  /** CSS size in px. */
  px: number;
};

const N = 26;

/** A small square of the mineral's real texture, cut from the rendered sample. */
export default function MineralChip({ pixels, label, size, at, px }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (!ctx) return;
    const W = size * SCALE;
    const x0 = Math.min(W - N, Math.max(0, Math.round(at.x * W) - N / 2));
    const y0 = Math.min(W - N, Math.max(0, Math.round(at.y * W) - N / 2));
    const img = ctx.createImageData(N, N);
    const d = img.data;
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const o = (y * N + x) * 4;
        const i = ((y0 + y) * W + x0 + x) * 4;
        // Outside the rock: the stage grey.
        const out = label[(((y0 + y) / SCALE) | 0) * size + (((x0 + x) / SCALE) | 0)] === 255;
        d[o] = out ? 123 : pixels[i];
        d[o + 1] = out ? 127 : pixels[i + 1];
        d[o + 2] = out ? 125 : pixels[i + 2];
        d[o + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }, [pixels, label, size, at.x, at.y]);
  return (
    <canvas
      ref={ref}
      width={N}
      height={N}
      className="mt-chip"
      style={{ width: px, borderRadius: px <= 28 ? 6 : 8 }}
      aria-hidden="true"
    />
  );
}
