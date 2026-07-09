import type { PipelineStage } from "./types";

/**
 * Stage 4 — composite.
 *
 * Lays the extracted ink mask (from ctx.edgeMask) over the flat quantized
 * color regions to produce the final woodblock-print look. The ink color is
 * user-controlled via `ink.darkness` (how dark) and `ink.warmth` (cool neutral
 * black ↔ warm brownish sumi), rather than a hardcoded tone.
 *
 * Input is the quantized ImageData; output is the finished frame.
 */

/**
 * Resolve the ink RGB from darkness/warmth (each 0–100). Darkness sets a base
 * grey level; warmth pushes red up and blue down around it into a sumi brown.
 */
function inkColor(darkness: number, warmth: number): [number, number, number] {
  const d = Math.max(0, Math.min(100, darkness)) / 100;
  const w = Math.max(0, Math.min(100, warmth)) / 100;
  const base = 96 - d * 80; // darkness 0: 96 (mid grey) .. 100: 16 (near black)
  const r = base + w * 22;
  const g = base + w * 6;
  const b = base - w * 14;
  return [
    Math.max(0, Math.min(255, r)),
    Math.max(0, Math.min(255, g)),
    Math.max(0, Math.min(255, b)),
  ];
}

export const compositeStage: PipelineStage = (input, settings, ctx) => {
  const { width, height, data } = input;
  const mask = ctx.edgeMask;
  const out = new Uint8ClampedArray(data); // start from quantized colors

  const [inkR, inkG, inkB] = inkColor(settings.ink.darkness, settings.ink.warmth);

  if (mask) {
    for (let i = 0, p = 0; i < mask.length; i++, p += 4) {
      const a = mask[i] / 255;
      if (a === 0) continue;
      out[p] = out[p] + (inkR - out[p]) * a;
      out[p + 1] = out[p + 1] + (inkG - out[p + 1]) * a;
      out[p + 2] = out[p + 2] + (inkB - out[p + 2]) * a;
    }
  }

  return new ImageData(out, width, height);
};
