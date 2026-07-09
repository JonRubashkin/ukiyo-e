import type { PipelineStage } from "./types";

/**
 * Stage 1 — edge-preserving smoothing.
 *
 * A true bilateral filter is O(radius^2) per pixel, which is too slow for
 * 12MP images in the browser. We use a *separable* bilateral approximation:
 * two 1D passes (horizontal then vertical), each weighting neighbors by both
 * spatial distance (Gaussian) and color difference (range Gaussian). This is
 * the standard real-time approximation — it preserves edges while flattening
 * noise, at O(radius) per pixel per pass.
 *
 * The result feeds BOTH edge extraction (so we detect edges on clean data,
 * not speckle) and quantization (so flat regions come out clean). It is cached
 * on the stage context so downstream stages never recompute it.
 *
 * Radius scales with image size so a downscaled preview and the full-res
 * export produce a visually matching amount of smoothing. The user's
 * `smoothing.strength` (0–100) then scales that base radius and the range
 * sigma: stronger smoothing flattens regions harder and lets fewer spurious
 * micro-edges reach edge detection.
 */

const MAX_RADIUS = 8;

/**
 * Base (dimension-driven) radius, then scaled by strength. ~0.5% of the smaller
 * dimension at mid strength, so preview and full-res stay visually matched.
 */
function computeRadius(width: number, height: number, strength: number): number {
  const minDim = Math.min(width, height);
  const base = minDim * 0.005;
  // strength 0 -> 0.5x base, 100 -> 2x base.
  const scaled = base * (0.5 + (strength / 100) * 1.5);
  return Math.max(1, Math.min(MAX_RADIUS, Math.round(scaled)));
}

/** Color-difference sigma (0–255 units) as a function of strength. */
function computeRangeSigma(strength: number): number {
  return 10 + (strength / 100) * 42; // strength 0: 10 .. 100: 52
}

/** Precompute exp(-d^2 / (2 sigma^2)) for spatial offsets 0..radius. */
function spatialWeights(radius: number): Float32Array {
  const sigma = Math.max(1, radius / 2);
  const w = new Float32Array(radius + 1);
  for (let d = 0; d <= radius; d++) {
    w[d] = Math.exp(-(d * d) / (2 * sigma * sigma));
  }
  return w;
}

/** Precompute the range kernel for color differences 0..255. */
function rangeKernel(rangeSigma: number): Float32Array {
  const k = new Float32Array(256);
  for (let d = 0; d < 256; d++) {
    k[d] = Math.exp(-(d * d) / (2 * rangeSigma * rangeSigma));
  }
  return k;
}

/**
 * One separable bilateral pass. `horizontal` picks the axis. Reads `src`,
 * writes `dst` (both RGBA). Alpha is copied through untouched.
 */
function bilateralPass(
  src: Uint8ClampedArray,
  dst: Uint8ClampedArray,
  width: number,
  height: number,
  radius: number,
  spatial: Float32Array,
  range: Float32Array,
  horizontal: boolean
): void {
  const stride = horizontal ? 4 : width * 4;
  const lineLen = horizontal ? width : height;
  const lineCount = horizontal ? height : width;

  for (let line = 0; line < lineCount; line++) {
    for (let pos = 0; pos < lineLen; pos++) {
      const idx = horizontal
        ? (line * width + pos) * 4
        : (pos * width + line) * 4;

      const cr = src[idx];
      const cg = src[idx + 1];
      const cb = src[idx + 2];

      let wSum = 0;
      let rSum = 0;
      let gSum = 0;
      let bSum = 0;

      for (let d = -radius; d <= radius; d++) {
        const p = pos + d;
        if (p < 0 || p >= lineLen) continue;
        const nIdx = idx + d * stride;

        const nr = src[nIdx];
        const ng = src[nIdx + 1];
        const nb = src[nIdx + 2];

        // Range distance: max channel difference approximates color distance
        // cheaply and keeps edges crisp.
        const diff = Math.max(
          Math.abs(nr - cr),
          Math.abs(ng - cg),
          Math.abs(nb - cb)
        );

        const w = spatial[Math.abs(d)] * range[diff];
        wSum += w;
        rSum += w * nr;
        gSum += w * ng;
        bSum += w * nb;
      }

      dst[idx] = rSum / wSum;
      dst[idx + 1] = gSum / wSum;
      dst[idx + 2] = bSum / wSum;
      dst[idx + 3] = src[idx + 3];
    }
  }
}

export const smoothingStage: PipelineStage = (input, settings, ctx) => {
  const { width, height } = input;
  const strength = Math.max(0, Math.min(100, settings.smoothing.strength));
  const radius = computeRadius(width, height, strength);
  const spatial = spatialWeights(radius);
  const range = rangeKernel(computeRangeSigma(strength));

  const bufA = new Uint8ClampedArray(input.data); // copy of source
  const bufB = new Uint8ClampedArray(bufA.length);

  bilateralPass(bufA, bufB, width, height, radius, spatial, range, true);
  ctx.onProgress?.(0.5);
  bilateralPass(bufB, bufA, width, height, radius, spatial, range, false);

  const out = new ImageData(bufA, width, height);
  ctx.smoothed = out; // share with edge + quantize stages
  return out;
};
