import type { PipelineStage, Settings, StageContext } from "./types";
import { smoothingStage } from "./smoothing";
import { edgeStage } from "./edges";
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
 *   3. quantize    -> flat color regions (reads smoothed)
 *   4. composite   -> ink mask over flat color
 *
 * Resolution-agnostic: identical for preview (downscaled) and export (full-res).
 */
export const STAGES: PipelineStage[] = [
  smoothingStage,
  edgeStage,
  quantizeStage,
  compositeStage,
];

/**
 * Run every stage in order and return the finished frame. `onProgress` (0–1)
 * is threaded through the context for long full-res export runs.
 */
export function runPipeline(
  input: ImageData,
  settings: Settings,
  onProgress?: (fraction: number) => void
): ImageData {
  const ctx: StageContext = { onProgress };
  let current = input;
  const n = STAGES.length;
  for (let i = 0; i < n; i++) {
    current = STAGES[i](current, settings, ctx);
    onProgress?.((i + 1) / n);
  }
  return current;
}
