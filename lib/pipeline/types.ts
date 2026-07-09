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
  preadjust: {
    /** Saturation shift (−100…+100) applied before quantization. */
    saturation: number;
    /** Brightness shift (−100…+100) applied before quantization. */
    brightness: number;
  };
  smoothing: {
    /**
     * Smoothing strength (0–100). Drives the bilateral radius and range sigma:
     * higher = flatter regions and fewer spurious micro-edges reach detection.
     */
    strength: number;
  };
  colors: {
    /** Number of flat colors in the quantized output (4–16, integer). */
    count: number;
  };
  palette: {
    /**
     * Palette preset id (see lib/pipeline/palettes.ts). "auto" = clusters keep
     * their own colors; any other id snaps clusters to that preset's swatches.
     */
    preset: string;
  };
  line: {
    /**
     * Edge sensitivity (0–100). Drives the hysteresis thresholds only. Low =
     * only strong contours survive (classic ukiyo-e); high = fine texture edges.
     */
    detail: number;
    /**
     * Stroke boldness (0–100). Drives the dilation radius only, so thick lines
     * can be combined with low detail without fusing dense edges into blobs.
     */
    thickness: number;
    /**
     * Speckle cleanup (0–100). Minimum size an isolated edge fragment must
     * reach to survive; higher drops larger stray specks.
     */
    speckle: number;
  };
  ink: {
    /** Line ink darkness (0–100). Higher renders the linework darker. */
    darkness: number;
    /** Line ink warmth (0–100). 0 = cool neutral black; 100 = warm sumi brown. */
    warmth: number;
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

/** Value type for a single setting: sliders are numbers, selects are strings. */
export type SettingValue = number | string;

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

/** One selectable option for a `select` control. */
export interface SettingOption {
  value: string;
  label: string;
}

/**
 * Metadata describing one control, used to render the settings panel. A control
 * is either a numeric `slider` (default) or a `select` dropdown — the panel is
 * generic over `kind`, so the future processing-mode switch is just another
 * select with no new JSX.
 */
export interface SettingControl {
  /** Dotted path into Settings, e.g. "colors.count" or "palette.preset". */
  path: string;
  label: string;
  /** Control kind. Defaults to "slider" when omitted. */
  kind?: "slider" | "select";
  /** Slider bounds (required for kind "slider"). */
  min?: number;
  max?: number;
  step?: number;
  /** Options (required for kind "select"). */
  options?: SettingOption[];
  /** Optional helper text shown under the control. */
  hint?: string;
}

/** A titled section of the settings panel containing related controls. */
export interface SettingGroup {
  id: string;
  title: string;
  controls: SettingControl[];
}
