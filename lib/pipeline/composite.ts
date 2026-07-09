import type { PipelineStage } from "./types";

/**
 * Stage 4 — composite.
 *
 * Lays the extracted ink mask (from ctx.edgeMask) over the flat quantized
 * color regions to produce the final woodblock-print look. Ink is a dark, warm
 * sumi tone rather than pure black, which reads more like printed line work.
 *
 * Input is the quantized ImageData; output is the finished frame.
 */

const INK_R = 28;
const INK_G = 24;
const INK_B = 22;

export const compositeStage: PipelineStage = (input, _settings, ctx) => {
  const { width, height, data } = input;
  const mask = ctx.edgeMask;
  const out = new Uint8ClampedArray(data); // start from quantized colors

  if (mask) {
    for (let i = 0, p = 0; i < mask.length; i++, p += 4) {
      const a = mask[i] / 255;
      if (a === 0) continue;
      out[p] = out[p] + (INK_R - out[p]) * a;
      out[p + 1] = out[p + 1] + (INK_G - out[p + 1]) * a;
      out[p + 2] = out[p + 2] + (INK_B - out[p + 2]) * a;
    }
  }

  return new ImageData(out, width, height);
};
