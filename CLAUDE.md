# Ukiyo-e Photo Converter

A fully client-side web app that converts uploaded photos into **ukiyo-e**
(Japanese woodblock print) style images using classical image processing —
no AI/generative APIs, no backend, no database. Everything runs in the browser
via the Canvas API and a Web Worker.

This document is the source of truth for architecture decisions, the pipeline
contract, and the Phase 2 roadmap. Read it before extending the app.

## Run / build

```bash
npm install
npm run dev      # local dev server at http://localhost:3000
npm run build    # production build (Vercel-deployable as-is, zero config)
npm start        # serve the production build
```

Requirements: Node 18+ (developed on Node 22). Deploys to Vercel with no
configuration.

## Architecture decisions

- **Next.js (App Router) + TypeScript**, deployable on Vercel with zero config.
- **All processing is client-side** via the Canvas 2D API. No WebGL yet, but the
  pipeline is written as pure `ImageData -> ImageData` functions so a WebGL
  fast-path can be added later without reshaping anything.
- **Strict separation of concerns**:
  - `lib/pipeline/` — all image-processing algorithms. No React, no DOM.
  - `lib/worker/` — the Web Worker and the hook that drives it.
  - `lib/image.ts` — browser image I/O helpers (decode, downscale, encode).
  - `components/` — React UI only. **No algorithm code lives in components.**
- **Web Worker**: the pipeline runs off the main thread so slider drags and
  full-resolution export never freeze the tab. `ImageData` crosses the thread
  boundary by transferring the underlying `ArrayBuffer` (zero-copy).

## Pipeline stage contract

Every stage is a pure function with a uniform signature (`lib/pipeline/types.ts`):

```ts
type PipelineStage = (
  input: ImageData,
  settings: Settings,
  ctx: StageContext
) => ImageData;
```

- **`input` / return value** — RGBA `ImageData`. Stages never mutate the input.
- **`settings`** — the single, typed, grouped settings object (below). Every
  stage reads from it; nothing else configures a stage.
- **`ctx: StageContext`** — carries cross-stage state so nothing is recomputed
  and no redundant full-res buffers are held:
  - `ctx.smoothed` — the smoothed image, produced by stage 1 and consumed by
    both edge extraction and quantization.
  - `ctx.edgeMask` — the single-channel ink mask, produced by stage 2 and
    consumed by the composite stage.
  - `ctx.onProgress(fraction)` — optional 0–1 progress reporter for long
    full-res export runs.

`runPipeline` (`lib/pipeline/runPipeline.ts`) composes the ordered `STAGES`
array with a plain reduce. **Adding a stage is a one-line array edit** — this is
the extension point for Phase 2.

### Resolution-agnostic (preview/export split)

The pipeline functions do not know or care about resolution. The **same**
functions run on:

- a **downscaled preview** (longest edge ≤ `PREVIEW_MAX_DIM`, currently 900px)
  so sliders feel responsive; and
- the **full-resolution original** at export time, with identical settings.

Never scale a preview up for export — export always re-runs on the original.
Size-dependent parameters (smoothing radius, speckle threshold, dilation)
scale with the image dimensions so preview and export look consistent.

## The five stages (in order)

1. **Smoothing** (`smoothing.ts`) — edge-preserving smoothing via a *separable
   bilateral approximation* (two 1D passes weighting by spatial distance and
   color difference). Runs first so edges aren't detected on photographic
   speckle, and feeds quantization so flat regions come out clean. Cached on
   `ctx.smoothed`. The `smoothing.strength` setting scales both the bilateral
   radius and the range sigma.
2. **Edge extraction** (`edges.ts`) — Sobel gradient (magnitude **and
   direction**) on the smoothed luminance → **non-maximum suppression** (thins
   the multi-pixel gradient ridges to single-pixel edges along the gradient
   direction) → **double-threshold hysteresis** (drops hairline noise) →
   **minimum-region filter** (removes stray specks) → **dilation** for bold
   strokes. NMS is what makes stroke width a *controlled* dilation choice
   instead of an accident of gradient width, so the three settings are fully
   decoupled: `line.detail` drives the hysteresis thresholds (sensitivity),
   `line.thickness` drives the dilation radius (boldness), and `line.speckle`
   drives the minimum-region size (cleanup). This is why thick lines + low
   detail no longer fuse dense features (eyes) into blobs. Writes `ctx.edgeMask`.
3. **Pre-adjust** (`preadjust.ts`) — a cheap per-pixel saturation/brightness
   tweak on the smoothed image. Runs *after* edges (so linework is unaffected)
   and overwrites `ctx.smoothed`, so it changes which colors k-means finds.
   Pass-through when both controls are neutral (`preadjust.saturation`,
   `preadjust.brightness`, each −100…+100).
4. **Color quantization** (`quantize.ts`) — reduces the smoothed image to N flat
   colors using **k-means++ in Oklab** (a perceptual space — avoids the muddy
   colors and banding of RGB quantization). Trained on a stratified pixel sample
   for speed, then every pixel is assigned to its nearest centroid. The
   `quantize.flatness` setting blends each pixel between its original and its
   cluster color. **No dithering by default** — ukiyo-e wants flat regions.
   **Palette presets** (`palette.preset`): when a preset is active, clustering
   still runs in Oklab, but each cluster's color is snapped to the nearest
   preset swatch (also in Oklab), so region shapes follow the photo while the
   output uses only the preset's pigments. The effective color count is capped
   at the palette size — never inventing colors the palette lacks. Presets are
   plain data in `lib/pipeline/palettes.ts`.
5. **Composite** (`composite.ts`) — lays the ink mask over the flat color
   regions to produce the final woodblock-print look. The ink color is derived
   from `ink.darkness` (base grey level) and `ink.warmth` (cool neutral black ↔
   warm sumi brown) rather than hardcoded.

Color-space math lives in `lib/pipeline/color.ts` (sRGB ↔ linear ↔ Oklab).

### Debug view (raw edge mask)

`runPipeline(input, settings, { outputMode })` accepts `outputMode: "mask"`,
which returns a black-on-white rendering of the post-cleanup `ctx.edgeMask`
(pre-composite) instead of the finished frame — a power-user diagnostic for
tuning the line controls. The worker forwards `outputMode`, `usePipeline`
threads it through `runPreview`, and `PreviewPane` exposes a small
**result / edge mask** toggle. Export always uses `"result"`.

## Settings object

All user-adjustable parameters live in one typed object (`Settings` in
`types.ts`), **grouped by concern** so the panel renders sections and new groups
slot in cleanly:

```ts
interface Settings {
  preadjust: { saturation: number; brightness: number }; // each −100…+100
  smoothing: { strength: number };                        // 0–100
  colors:    { count: number };                           // 4–16 flat colors
  palette:   { preset: string };                          // preset id ("auto" = off)
  line:      { detail: number; thickness: number; speckle: number }; // each 0–100
  ink:       { darkness: number; warmth: number };        // each 0–100
  quantize:  { flatness: number };                        // 0–100 region flattening
}
```

The settings **panel is data-driven**: `SETTING_GROUPS` in `settings.ts`
declares the sections and controls, and `SettingsPanel.tsx` renders from it.
Each control has a `kind` — `"slider"` (default) or `"select"` (a dropdown with
`options`). The select is generic (not palette-specific), so the future
processing-mode switch is just another select. **Add a control by appending to
`SETTING_GROUPS`** and extending the `Settings` shape — no new JSX.
`getSetting`/`setSetting` read and immutably update by dotted path and carry a
`SettingValue = number | string`. Panel section order: Pre-adjust · Smoothing ·
Colors (with the palette select) · Lines · Ink · Flattening.

## Data flow

```
File
  → decodeFile → ImageBitmap (held once, in a ref)
  → bitmapToImageData(≤900px)  → preview ImageData ─┐
  → bitmapToImageData(full)    → export ImageData ──┤
                                                    ▼
                        usePipeline → Web Worker → runPipeline(STAGES)
                                                    ▼
                              preview: draw to canvas (side-by-side)
                              export:  ImageData → PNG blob → download
```

Slider input is **debounced** (~150ms) and **stale results are dropped**
("latest settings win") in `usePipeline.ts`, so dragging never queues
redundant renders. Only one full-resolution buffer is materialized at a time,
and the source `ImageBitmap` is `close()`d when replaced or unmounted.

## Shipped since session 1

- **Line quality (NMS)** — non-maximum suppression in stage 2 thins gradient
  ridges so stroke width is a controlled dilation choice; `line.weight` is
  replaced by decoupled `line.detail` / `line.thickness` / `line.speckle`.
- **Historical palette presets** — `palette.preset` snaps clusters to a curated
  period palette (`lib/pipeline/palettes.ts`), capping the effective color count
  at the palette size.
- **More user controls** — `smoothing.strength`, `ink.darkness`/`ink.warmth`,
  and a `preadjust` stage (`saturation`/`brightness`).
- **Debug view** — a result / edge-mask preview toggle (`outputMode: "mask"`).

## Phase 2 roadmap

Planned features (not yet built). The architecture above is designed so these
slot in without rewrites:

- **Washi paper texture** — subtle paper grain overlay. New stage after
  composite; texture controls as a settings group.
- **Misregistration effects** — slight per-color-plate offset mimicking hand
  printing. New stage operating on the quantized color planes.
- **Bokashi gradients** — the characteristic graded color washes. Likely a stage
  that softens selected region boundaries.
- **Decorative elements** — seals (hanko), cartouches, and borders. Composited
  as later stages / overlays with their own settings group.
- **Processing-mode switch** — a top-level mode selector in `Settings` choosing
  between pipeline variants. The grouped settings shape and the generic
  `kind: "select"` control (introduced for the palette dropdown) already provide
  the precedent — this is another select plus a branch in `STAGES` selection.

When adding a stage: write it as a `PipelineStage` in `lib/pipeline/`, insert it
into `STAGES` at the correct position, add any new settings to the `Settings`
shape and `SETTING_GROUPS`, and update this document.
