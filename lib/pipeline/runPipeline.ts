import type { PipelineStage, Settings, StageContext } from "./types";
import { smoothingStage } from "./smoothing";
import { edgeStage } from "./edges";
import { preadjustStage } from "./preadjust";
import { quantizeStage } from "./quantize";
import { compositeStage } from "./composite";

/**
 * The ordered pipeline. Composition is a plain array reduce, so Phase 2 inserts
 * a stage (texture, misregistration, bokashi gradient, decorative overlay) by
 * adding it to this list at the right position — no other code changes.
 *
 * Order matters:
 *   1. smoothing   -> clean input; shared by edges + quantize via ctx
 *   2. edges       -> writes ink mask to ctx (reads smoothed)
 *   3. preadjust   -> saturation/brightness on smoothed, BEFORE quantize so it
 *                     changes which colors k-means finds (after edges, so the
 *                     linework is unaffected)
 *   4. quantize    -> flat color regions (reads smoothed)
 *   5. composite   -> ink mask over flat color
 *
 * Resolution-agnostic: identical for preview (downscaled) and export (full-res).
 */
export const STAGES: PipelineStage[] = [
  smoothingStage,
  edgeStage,
  preadjustStage,
  quantizeStage,
  compositeStage,
];

/** How the pipeline should present its output. */
export type OutputMode = "result" | "mask";

export interface RunOptions {
  /** Progress reporter (0–1), threaded through the context for full-res export. */
  onProgress?: (fraction: number) => void;
  /**
   * "result" (default) returns the finished frame; "mask" returns a black-on-
   * white rendering of the post-cleanup ink mask (a line-tuning diagnostic).
   */
  outputMode?: OutputMode;
}

/** Render ctx.edgeMask as a standalone black-on-white ImageData. */
function renderMask(mask: Uint8ClampedArray, width: number, height: number): ImageData {
  const out = new Uint8ClampedArray(width * height * 4);
  for (let i = 0, p = 0; i < mask.length; i++, p += 4) {
    const v = 255 - mask[i];
    out[p] = v;
    out[p + 1] = v;
    out[p + 2] = v;
    out[p + 3] = 255;
  }
  return new ImageData(out, width, height);
}

/**
 * Run every stage in order and return the finished frame (or, in "mask" mode,
 * the ink mask for line tuning). `onProgress` (0–1) is threaded through the
 * context for long full-res export runs.
 */
export function runPipeline(
  input: ImageData,
  settings: Settings,
  opts?: RunOptions
): ImageData {
  const onProgress = opts?.onProgress;
  const ctx: StageContext = { onProgress };
  let current = input;
  const n = STAGES.length;
  for (let i = 0; i < n; i++) {
    current = STAGES[i](current, settings, ctx);
    onProgress?.((i + 1) / n);
  }
  if (opts?.outputMode === "mask" && ctx.edgeMask) {
    return renderMask(ctx.edgeMask, input.width, input.height);
  }
  return current;
}
