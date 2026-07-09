import type { PipelineStage } from "./types";

/**
 * Stage 2 — edge extraction, rendered as bold dark outlines.
 *
 * Runs on the SMOOTHED image (from ctx) so we detect real contours instead of
 * photographic speckle. Steps:
 *   1. luminance -> Sobel gradient (magnitude + direction)
 *   2. non-maximum suppression: thin the multi-pixel gradient ridges to
 *      single-pixel edges along the gradient direction, so final thickness is a
 *      controlled dilation choice rather than an accident of gradient width
 *   3. double-threshold hysteresis (strong seeds grow into connected weak
 *      pixels) to keep coherent contours and drop hairline noise
 *   4. minimum-region filter: discard connected edge fragments below a size,
 *      removing leftover stray specks
 *   5. dilation by a thickness-driven radius to make the surviving strokes bold
 *
 * Three settings drive this stage independently:
 *   - `line.detail`     -> hysteresis thresholds (sensitivity)
 *   - `line.thickness`  -> dilation radius (stroke boldness)
 *   - `line.speckle`    -> minimum-region size (cleanup)
 * Decoupling thresholds from dilation is what lets thick lines coexist with low
 * detail without dense features (eyes) fusing into solid blobs.
 *
 * The raw ink mask is stored on ctx for the composite stage; the returned
 * ImageData is a standalone black-on-white view.
 */

function toGray(data: Uint8ClampedArray, width: number, height: number): Float32Array {
  const gray = new Float32Array(width * height);
  for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
    // Rec. 601 luma
    gray[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
  }
  return gray;
}

interface Gradient {
  mag: Float32Array;
  gx: Float32Array;
  gy: Float32Array;
}

function sobel(gray: Float32Array, width: number, height: number): Gradient {
  const mag = new Float32Array(width * height);
  const gxA = new Float32Array(width * height);
  const gyA = new Float32Array(width * height);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const tl = gray[i - width - 1];
      const tc = gray[i - width];
      const tr = gray[i - width + 1];
      const ml = gray[i - 1];
      const mr = gray[i + 1];
      const bl = gray[i + width - 1];
      const bc = gray[i + width];
      const br = gray[i + width + 1];

      const gx = tl + 2 * ml + bl - (tr + 2 * mr + br);
      const gy = tl + 2 * tc + tr - (bl + 2 * bc + br);
      gxA[i] = gx;
      gyA[i] = gy;
      // Scale so a full 0->255 step saturates near 255.
      mag[i] = Math.min(255, Math.sqrt(gx * gx + gy * gy) / 4);
    }
  }
  return { mag, gx: gxA, gy: gyA };
}

/**
 * Non-maximum suppression. Keeps a gradient magnitude only where it is a local
 * maximum along the gradient direction (quantized to the nearest of 4 axes),
 * thinning ridges to single-pixel-wide edges. Returns a new magnitude buffer.
 */
function nonMaxSuppress(grad: Gradient, width: number, height: number): Float32Array {
  const { mag, gx, gy } = grad;
  const out = new Float32Array(width * height);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const m = mag[i];
      if (m === 0) continue;

      // Gradient angle folded into [0,180); pick the two neighbors that
      // straddle the pixel along the gradient direction.
      let deg = (Math.atan2(gy[i], gx[i]) * 180) / Math.PI;
      if (deg < 0) deg += 180;

      let n1: number;
      let n2: number;
      if (deg < 22.5 || deg >= 157.5) {
        n1 = mag[i - 1]; // E–W
        n2 = mag[i + 1];
      } else if (deg < 67.5) {
        n1 = mag[i - width + 1]; // NE–SW
        n2 = mag[i + width - 1];
      } else if (deg < 112.5) {
        n1 = mag[i - width]; // N–S
        n2 = mag[i + width];
      } else {
        n1 = mag[i - width - 1]; // NW–SE
        n2 = mag[i + width + 1];
      }

      out[i] = m >= n1 && m >= n2 ? m : 0;
    }
  }
  return out;
}

/** Hysteresis threshold: strong seeds flood-fill into connected weak pixels. */
function hysteresis(
  mag: Float32Array,
  width: number,
  height: number,
  low: number,
  high: number
): Uint8Array {
  const edge = new Uint8Array(width * height);
  const stack: number[] = [];

  for (let i = 0; i < mag.length; i++) {
    if (mag[i] >= high && edge[i] === 0) {
      edge[i] = 1;
      stack.push(i);
      while (stack.length) {
        const j = stack.pop()!;
        const x = j % width;
        const y = (j - x) / width;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
            const nj = ny * width + nx;
            if (edge[nj] === 0 && mag[nj] >= low) {
              edge[nj] = 1;
              stack.push(nj);
            }
          }
        }
      }
    }
  }
  return edge;
}

/** Remove connected edge components smaller than `minSize` pixels. */
function removeSpecks(
  edge: Uint8Array,
  width: number,
  height: number,
  minSize: number
): void {
  const seen = new Uint8Array(edge.length);
  const stack: number[] = [];
  for (let start = 0; start < edge.length; start++) {
    if (edge[start] === 0 || seen[start]) continue;
    const component: number[] = [];
    seen[start] = 1;
    stack.push(start);
    while (stack.length) {
      const j = stack.pop()!;
      component.push(j);
      const x = j % width;
      const y = (j - x) / width;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const nj = ny * width + nx;
          if (edge[nj] === 1 && !seen[nj]) {
            seen[nj] = 1;
            stack.push(nj);
          }
        }
      }
    }
    if (component.length < minSize) {
      for (const j of component) edge[j] = 0;
    }
  }
}

/** Dilate the binary edge mask by `radius` (Chebyshev) into an ink mask. */
function dilate(
  edge: Uint8Array,
  width: number,
  height: number,
  radius: number
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(width * height);
  if (radius <= 0) {
    for (let i = 0; i < edge.length; i++) out[i] = edge[i] ? 255 : 0;
    return out;
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!edge[y * width + x]) continue;
      for (let dy = -radius; dy <= radius; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= height) continue;
        for (let dx = -radius; dx <= radius; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= width) continue;
          out[ny * width + nx] = 255;
        }
      }
    }
  }
  return out;
}

export const edgeStage: PipelineStage = (input, settings, ctx) => {
  const source = ctx.smoothed ?? input;
  const { width, height } = source;

  const detail = Math.max(0, Math.min(1, settings.line.detail / 100));
  const thickness = Math.max(0, Math.min(1, settings.line.thickness / 100));
  const speckle = Math.max(0, Math.min(1, settings.line.speckle / 100));

  const gray = toGray(source.data, width, height);
  const grad = sobel(gray, width, height);
  // Thin ridges to 1px BEFORE thresholding, so dilation is the only source of
  // stroke width and dense features don't merge.
  const thin = nonMaxSuppress(grad, width, height);

  // Detail lowers the thresholds (admits finer edges). Operates on thinned
  // ridges, whose peak magnitudes are unchanged, so these map like the old
  // single-slider thresholds. `low` stays generous to keep contours connected
  // now that fewer neighbors survive NMS.
  const high = 52 - detail * 38; // detail 0: 52 .. detail 100: 14
  const low = high * 0.4;

  // Thickness -> dilation radius, scaled with resolution so preview and export
  // strokes look the same. Preview (~900px min dim) tops out at ~3px; larger
  // exports get proportionally bolder.
  const minDim = Math.min(width, height);
  const thickScale = Math.max(1, minDim / 900);
  const dilateRadius = Math.round(thickness * 3 * thickScale);

  const edge = hysteresis(thin, width, height, low, high);

  // Speckle threshold, also scaled with resolution. Thinned lines have far
  // fewer pixels than the old fat ridges, so the base size is small.
  const minSize = Math.max(1, Math.round(thickScale * (2 + speckle * 26)));
  removeSpecks(edge, width, height, minSize);

  const ink = dilate(edge, width, height, dilateRadius);
  ctx.edgeMask = ink;

  // Standalone black-on-white rendering of the line layer.
  const out = new Uint8ClampedArray(width * height * 4);
  for (let i = 0, p = 0; i < ink.length; i++, p += 4) {
    const v = 255 - ink[i];
    out[p] = v;
    out[p + 1] = v;
    out[p + 2] = v;
    out[p + 3] = 255;
  }
  return new ImageData(out, width, height);
};
