import type { PipelineStage } from "./types";

/**
 * Pre-adjust — a cheap per-pixel saturation/brightness tweak applied to the
 * SMOOTHED image before quantization.
 *
 * It runs after edge extraction and overwrites `ctx.smoothed`, so it changes
 * which colors k-means finds (and therefore the flat regions) without moving
 * the linework, which was already detected on the un-adjusted smoothed image.
 * If both controls are neutral it is a pass-through.
 *
 * Saturation scales each channel around the pixel's luma; brightness is a
 * simple additive offset. Both are resolution-independent by construction.
 */

export const preadjustStage: PipelineStage = (input, settings, ctx) => {
  const source = ctx.smoothed ?? input;
  const { width, height, data } = source;

  const sat = Math.max(-100, Math.min(100, settings.preadjust.saturation));
  const bright = Math.max(-100, Math.min(100, settings.preadjust.brightness));

  // -100 -> 0 (grayscale), 0 -> 1 (unchanged), +100 -> 2 (double saturation).
  const satFactor = 1 + sat / 100;
  // ±100 maps to roughly ±80 levels of additive brightness.
  const brightOffset = (bright / 100) * 80;

  if (satFactor === 1 && brightOffset === 0) {
    // Nothing to do — keep the shared buffer as-is.
    return source;
  }

  const out = new Uint8ClampedArray(data.length);
  for (let p = 0; p < data.length; p += 4) {
    let r = data[p] + brightOffset;
    let g = data[p + 1] + brightOffset;
    let b = data[p + 2] + brightOffset;

    if (satFactor !== 1) {
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      r = luma + (r - luma) * satFactor;
      g = luma + (g - luma) * satFactor;
      b = luma + (b - luma) * satFactor;
    }

    out[p] = r;
    out[p + 1] = g;
    out[p + 2] = b;
    out[p + 3] = data[p + 3];
  }

  const adjusted = new ImageData(out, width, height);
  // Hand the adjusted image to quantization via the shared context.
  ctx.smoothed = adjusted;
  return adjusted;
};
