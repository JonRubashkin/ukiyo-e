import type { PipelineStage } from "./types";
import { rgbToOklab, oklabToRgb, type Oklab } from "./color";
import { getPalette, hexToRgb } from "./palettes";

/**
 * Stage 3 — color quantization to N flat colors.
 *
 * Clustering runs in Oklab (perceptual) so distances match perceived color
 * difference — this is what avoids the muddy colors and banding that raw-RGB
 * k-means produces in skies and skin. We seed with k-means++ for stable,
 * well-spread clusters, and we train on a stratified sample of pixels (not all
 * 12M) so full-resolution export stays fast; every pixel is then assigned to
 * its nearest trained centroid.
 *
 * The `flatness` setting blends each pixel between its original (smoothed)
 * color and its cluster color: 100 = perfectly flat regions, lower keeps some
 * of the original variation. No dithering — ukiyo-e wants flat areas.
 *
 * Palette presets (`palette.preset`): when a preset is active we still cluster
 * the image in Oklab as usual, but each cluster's display color is snapped to
 * the nearest preset swatch (also in Oklab), so region shapes follow the photo
 * while the output uses only the preset's pigments. The effective color count
 * is capped at the palette size — we never invent colors the palette lacks.
 */

const MAX_SAMPLES = 15000;
const MAX_ITERS = 12;

function dist2(
  L1: number,
  a1: number,
  b1: number,
  L2: number,
  a2: number,
  b2: number
): number {
  const dL = L1 - L2;
  const da = a1 - a2;
  const db = b1 - b2;
  return dL * dL + da * da + db * db;
}

/** Collect up to MAX_SAMPLES pixels as a flat [L,a,b,...] Oklab array. */
function sampleOklab(data: Uint8ClampedArray): Float32Array {
  const pixels = data.length / 4;
  const step = Math.max(1, Math.floor(pixels / MAX_SAMPLES));
  const count = Math.ceil(pixels / step);
  const out = new Float32Array(count * 3);
  const tmp: Oklab = { L: 0, a: 0, b: 0 };
  let w = 0;
  for (let i = 0; i < pixels; i += step) {
    const p = i * 4;
    rgbToOklab(data[p], data[p + 1], data[p + 2], tmp);
    out[w++] = tmp.L;
    out[w++] = tmp.a;
    out[w++] = tmp.b;
  }
  return out.subarray(0, w);
}

/** k-means++ seeding over the sample. Returns k centroids as [L,a,b,...]. */
function seedPlusPlus(samples: Float32Array, k: number): Float32Array {
  const n = samples.length / 3;
  const centroids = new Float32Array(k * 3);
  const d2 = new Float32Array(n).fill(Infinity);

  // First centroid: random sample.
  let idx = Math.floor(Math.random() * n) * 3;
  centroids[0] = samples[idx];
  centroids[1] = samples[idx + 1];
  centroids[2] = samples[idx + 2];

  for (let c = 1; c < k; c++) {
    const cL = centroids[(c - 1) * 3];
    const ca = centroids[(c - 1) * 3 + 1];
    const cb = centroids[(c - 1) * 3 + 2];
    let total = 0;
    for (let i = 0; i < n; i++) {
      const s = i * 3;
      const d = dist2(samples[s], samples[s + 1], samples[s + 2], cL, ca, cb);
      if (d < d2[i]) d2[i] = d;
      total += d2[i];
    }
    // Choose next centroid with probability proportional to D^2.
    let r = Math.random() * total;
    let chosen = 0;
    for (let i = 0; i < n; i++) {
      r -= d2[i];
      if (r <= 0) {
        chosen = i;
        break;
      }
    }
    const cs = chosen * 3;
    centroids[c * 3] = samples[cs];
    centroids[c * 3 + 1] = samples[cs + 1];
    centroids[c * 3 + 2] = samples[cs + 2];
  }
  return centroids;
}

/** Lloyd iterations on the sample to refine centroids. */
function refine(samples: Float32Array, centroids: Float32Array, k: number): void {
  const n = samples.length / 3;
  const sumL = new Float64Array(k);
  const sumA = new Float64Array(k);
  const sumB = new Float64Array(k);
  const counts = new Uint32Array(k);

  for (let iter = 0; iter < MAX_ITERS; iter++) {
    sumL.fill(0);
    sumA.fill(0);
    sumB.fill(0);
    counts.fill(0);

    for (let i = 0; i < n; i++) {
      const s = i * 3;
      const L = samples[s];
      const a = samples[s + 1];
      const b = samples[s + 2];
      let best = 0;
      let bestD = Infinity;
      for (let c = 0; c < k; c++) {
        const cc = c * 3;
        const d = dist2(L, a, b, centroids[cc], centroids[cc + 1], centroids[cc + 2]);
        if (d < bestD) {
          bestD = d;
          best = c;
        }
      }
      sumL[best] += L;
      sumA[best] += a;
      sumB[best] += b;
      counts[best]++;
    }

    let moved = 0;
    for (let c = 0; c < k; c++) {
      const cc = c * 3;
      if (counts[c] === 0) {
        // Empty cluster: reseed to a random sample to stay useful.
        const rs = Math.floor(Math.random() * n) * 3;
        centroids[cc] = samples[rs];
        centroids[cc + 1] = samples[rs + 1];
        centroids[cc + 2] = samples[rs + 2];
        continue;
      }
      const nL = sumL[c] / counts[c];
      const nA = sumA[c] / counts[c];
      const nB = sumB[c] / counts[c];
      moved += Math.abs(nL - centroids[cc]) + Math.abs(nA - centroids[cc + 1]) + Math.abs(nB - centroids[cc + 2]);
      centroids[cc] = nL;
      centroids[cc + 1] = nA;
      centroids[cc + 2] = nB;
    }
    if (moved < 1e-4) break; // converged
  }
}

export const quantizeStage: PipelineStage = (input, settings, ctx) => {
  const source = ctx.smoothed ?? input;
  const { width, height, data } = source;
  const flat = Math.max(0, Math.min(1, settings.quantize.flatness / 100));

  // With a preset active, the effective color count is capped at the palette
  // size — we never cluster to more colors than the palette can honor.
  const preset = getPalette(settings.palette.preset);
  const presetColors = preset && preset.colors.length > 0 ? preset.colors : null;
  let k = Math.max(2, Math.round(settings.colors.count));
  if (presetColors) k = Math.min(k, presetColors.length);

  const samples = sampleOklab(data);
  const centroids = seedPlusPlus(samples, k);
  refine(samples, centroids, k);

  // Build each cluster's display sRGB. Auto mode uses the centroid color; with
  // a preset, snap the centroid to its nearest swatch in Oklab (two clusters
  // may snap to the same swatch — that is fine, they simply share a color).
  const palette: [number, number, number][] = [];
  if (presetColors) {
    const swatchLab = presetColors.map((hex) => {
      const [r, g, b] = hexToRgb(hex);
      const lab: Oklab = { L: 0, a: 0, b: 0 };
      rgbToOklab(r, g, b, lab);
      return lab;
    });
    const swatchRgb = presetColors.map((hex) => hexToRgb(hex));
    for (let c = 0; c < k; c++) {
      const cc = c * 3;
      let best = 0;
      let bestD = Infinity;
      for (let s = 0; s < swatchLab.length; s++) {
        const sw = swatchLab[s];
        const d = dist2(centroids[cc], centroids[cc + 1], centroids[cc + 2], sw.L, sw.a, sw.b);
        if (d < bestD) {
          bestD = d;
          best = s;
        }
      }
      palette.push(swatchRgb[best]);
    }
  } else {
    for (let c = 0; c < k; c++) {
      const cc = c * 3;
      palette.push(oklabToRgb(centroids[cc], centroids[cc + 1], centroids[cc + 2]));
    }
  }

  const out = new Uint8ClampedArray(data.length);
  const tmp: Oklab = { L: 0, a: 0, b: 0 };
  const pixels = width * height;
  const progressStep = Math.max(1, Math.floor(pixels / 8));

  for (let i = 0, p = 0; i < pixels; i++, p += 4) {
    rgbToOklab(data[p], data[p + 1], data[p + 2], tmp);
    let best = 0;
    let bestD = Infinity;
    for (let c = 0; c < k; c++) {
      const cc = c * 3;
      const d = dist2(tmp.L, tmp.a, tmp.b, centroids[cc], centroids[cc + 1], centroids[cc + 2]);
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    const [cr, cg, cb] = palette[best];
    // Blend original toward cluster color by flatness.
    out[p] = data[p] + (cr - data[p]) * flat;
    out[p + 1] = data[p + 1] + (cg - data[p + 1]) * flat;
    out[p + 2] = data[p + 2] + (cb - data[p + 2]) * flat;
    out[p + 3] = data[p + 3];

    if (ctx.onProgress && i % progressStep === 0) {
      ctx.onProgress(i / pixels);
    }
  }

  return new ImageData(out, width, height);
};
