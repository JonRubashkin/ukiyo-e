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

## The four stages (in order)

1. **Smoothing** (`smoothing.ts`) — edge-preserving smoothing via a *separable
   bilateral approximation* (two 1D passes weighting by spatial distance and
   color difference). Runs first so edges aren't detected on photographic
   speckle, and feeds quantization so flat regions come out clean. Cached on
   `ctx.smoothed`.
2. **Edge extraction** (`edges.ts`) — Sobel gradient magnitude on the smoothed
   luminance → **double-threshold hysteresis** (drops hairline noise) →
   **minimum-region filter** (removes stray specks) → **dilation** for bold
   strokes. The single `line.weight` setting controls both sensitivity
   (threshold) and stroke thickness (dilation radius). Writes `ctx.edgeMask`.
3. **Color quantization** (`quantize.ts`) — reduces the smoothed image to N flat
   colors using **k-means++ in Oklab** (a perceptual space — avoids the muddy
   colors and banding of RGB quantization). Trained on a stratified pixel sample
   for speed, then every pixel is assigned to its nearest centroid. The
   `quantize.flatness` setting blends each pixel between its original and its
   cluster color. **No dithering by default** — ukiyo-e wants flat regions.
4. **Composite** (`composite.ts`) — lays the ink mask over the flat color
   regions (warm sumi-black) to produce the final woodblock-print look.

Color-space math lives in `lib/pipeline/color.ts` (sRGB ↔ linear ↔ Oklab).

## Settings object

All user-adjustable parameters live in one typed object (`Settings` in
`types.ts`), **grouped by concern** so the panel renders sections and new groups
slot in cleanly:

```ts
interface Settings {
  colors:   { count: number };     // 4–16 flat colors
  line:     { weight: number };    // 0–100 edge sensitivity + stroke thickness
  quantize: { flatness: number };  // 0–100 region flattening strength
}
```

The settings **panel is data-driven**: `SETTING_GROUPS` in `settings.ts`
declares the sections and sliders, and `SettingsPanel.tsx` renders from it.
**Add a Phase 2 control by appending to `SETTING_GROUPS`** and extending the
`Settings` shape — no new JSX. `getSetting`/`setSetting` read and immutably
update by dotted path.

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

## Phase 2 roadmap

Planned features (not yet built). The architecture above is designed so these
slot in without rewrites:

- **Historical palette presets** — curated period palettes (e.g. Edo-era
  pigments). Adds a `palette` settings group and either constrains quantization
  centroids or maps clusters to preset colors.
- **Washi paper texture** — subtle paper grain overlay. New stage after
  composite; texture controls as a settings group.
- **Misregistration effects** — slight per-color-plate offset mimicking hand
  printing. New stage operating on the quantized color planes.
- **Bokashi gradients** — the characteristic graded color washes. Likely a stage
  that softens selected region boundaries.
- **Decorative elements** — seals (hanko), cartouches, and borders. Composited
  as later stages / overlays with their own settings group.
- **Processing-mode switch** — a top-level mode selector in `Settings` choosing
  between pipeline variants; the grouped settings shape already anticipates this.

When adding a stage: write it as a `PipelineStage` in `lib/pipeline/`, insert it
into `STAGES` at the correct position, add any new settings to the `Settings`
shape and `SETTING_GROUPS`, and update this document.
