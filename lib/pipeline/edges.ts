import type { PipelineStage } from "./types";

/**
 * Stage 2 — edge extraction, rendered as bold dark outlines.
 *
 * Runs on the SMOOTHED image (from ctx) so we detect real contours instead of
 * photographic speckle. Steps:
 *   1. luminance -> Sobel gradient magnitude
 *   2. double-threshold hysteresis (strong seeds grow into connected weak
 *      pixels) to keep coherent contours and drop hairline noise
 *   3. minimum-region filter: discard connected edge fragments below a few
 *      pixels, removing leftover stray specks
 *   4. dilation by a weight-driven radius to make the surviving strokes bold
 *
 * The single `line.weight` setting drives both sensitivity (threshold) and
 * stroke thickness (dilation radius). The raw ink mask is stored on ctx for the
 * composite stage; the returned ImageData is a standalone black-on-white view.
 */

function toGray(data: Uint8ClampedArray, width: number, height: number): Float32Array {
  const gray = new Float32Array(width * height);
  for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
    // Rec. 601 luma
    gray[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
  }
  return gray;
}

function sobelMagnitude(gray: Float32Array, width: number, height: number): Float32Array {
  const mag = new Float32Array(width * height);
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
      // Scale so a full 0->255 step saturates near 255.
      mag[i] = Math.min(255, Math.sqrt(gx * gx + gy * gy) / 4);
    }
  }
  return mag;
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
  const t = settings.line.weight / 100; // 0..1

  const gray = toGray(source.data, width, height);
  const mag = sobelMagnitude(gray, width, height);

  // Higher weight -> lower threshold (more sensitive) AND thicker strokes.
  const high = 70 - t * 45; // 70 (weight 0) .. 25 (weight 100)
  const low = high * 0.4;
  const dilateRadius = Math.round(t * 2); // 0..2 px on the processed image

  const edge = hysteresis(mag, width, height, low, high);
  // Scale the speck threshold with resolution so it means the same thing on
  // preview and full-res.
  const minSize = Math.max(4, Math.round((Math.min(width, height) / 900) * 6));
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
