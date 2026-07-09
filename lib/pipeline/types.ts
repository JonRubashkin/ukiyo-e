/**
 * Core pipeline contract.
 *
 * Every processing stage is a pure function with a uniform signature so that
 * stages compose trivially and new ones (Phase 2: texture, misregistration,
 * gradients, decorative elements) can be inserted between or after existing
 * stages without touching the others.
 *
 * Stages are resolution-agnostic: the SAME functions run on a downscaled
 * preview and on the full-resolution export. Only the input size differs.
 */

/**
 * The single settings object that flows through the entire pipeline.
 *
 * Grouped by concern so the settings panel can render sections and so Phase 2
 * can add new groups (palette, texture, registration, decoration, and
 * eventually a processing-mode switch) without reshaping existing state.
 */
export interface Settings {
  colors: {
    /** Number of flat colors in the quantized output (4–16, integer). */
    count: number;
  };
  line: {
    /**
     * Line weight / edge threshold (0–100). Higher = only strong edges
     * survive, but the surviving strokes are drawn bolder.
     */
    weight: number;
  };
  quantize: {
    /**
     * Flatness (0–100). How strongly each pixel collapses toward its
     * cluster color. 100 = perfectly flat regions; lower keeps some of the
     * original per-pixel variation.
     */
    flatness: number;
  };
}

/**
 * Read-only context threaded through every stage. Holds intermediate buffers
 * that more than one stage needs (e.g. the smoothed image feeds both edge
 * extraction and quantization) so we never recompute or hold redundant copies.
 */
export interface StageContext {
  /** Smoothed image produced by the smoothing stage, shared downstream. */
  smoothed?: ImageData;
  /** Single-channel edge mask (0–255) produced by the edge stage. */
  edgeMask?: Uint8ClampedArray;
  /** Optional progress reporter (0–1), used during full-res export. */
  onProgress?: (fraction: number) => void;
}

/**
 * A pipeline stage: image data in, image data out. Pure with respect to the
 * pixels — any cross-stage state travels through `ctx`, never globals.
 */
export type PipelineStage = (
  input: ImageData,
  settings: Settings,
  ctx: StageContext
) => ImageData;

/** Metadata describing one slider, used to render the settings panel. */
export interface SettingControl {
  /** Dotted path into Settings, e.g. "colors.count". */
  path: string;
  label: string;
  min: number;
  max: number;
  step: number;
  /** Optional helper text shown under the control. */
  hint?: string;
}

/** A titled section of the settings panel containing related controls. */
export interface SettingGroup {
  id: string;
  title: string;
  controls: SettingControl[];
}
