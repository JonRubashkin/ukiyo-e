import type { Settings, SettingGroup, SettingValue } from "./types";
import { PALETTES } from "./palettes";

/**
 * Default settings. Chosen to give an obvious ukiyo-e look out of the box:
 * a modest palette, bold-ish but clean outlines, and strongly flattened regions.
 */
export const DEFAULT_SETTINGS: Settings = {
  preadjust: { saturation: 0, brightness: 0 },
  smoothing: { strength: 50 },
  colors: { count: 8 },
  palette: { preset: "auto" },
  line: { detail: 45, thickness: 55, speckle: 40 },
  ink: { darkness: 82, warmth: 45 },
  quantize: { flatness: 80 },
};

/**
 * Declarative description of the settings panel. The panel renders itself from
 * this array, so Phase 2 adds a section by appending a group here — no new JSX.
 * Controls default to sliders; a `kind: "select"` control renders a dropdown
 * (the structural precedent for the future processing-mode switch).
 *
 * Grouped in pipeline-ish order: Pre-adjust -> Smoothing -> Colors -> Lines ->
 * Ink -> Flattening.
 */
export const SETTING_GROUPS: SettingGroup[] = [
  {
    id: "preadjust",
    title: "Pre-adjust",
    controls: [
      {
        path: "preadjust.saturation",
        label: "Saturation",
        min: -100,
        max: 100,
        step: 1,
        hint: "Shifts color vividness before the palette is chosen.",
      },
      {
        path: "preadjust.brightness",
        label: "Brightness",
        min: -100,
        max: 100,
        step: 1,
        hint: "Lightens or darkens before the palette is chosen.",
      },
    ],
  },
  {
    id: "smoothing",
    title: "Smoothing",
    controls: [
      {
        path: "smoothing.strength",
        label: "Strength",
        min: 0,
        max: 100,
        step: 1,
        hint: "More smoothing = cleaner flat regions and fewer stray line specks.",
      },
    ],
  },
  {
    id: "colors",
    title: "Colors",
    controls: [
      {
        path: "palette.preset",
        label: "Palette",
        kind: "select",
        options: PALETTES.map((p) => ({ value: p.id, label: p.name })),
        hint: "A historical preset snaps regions to its pigments (caps the color count).",
      },
      {
        path: "colors.count",
        label: "Number of colors",
        min: 4,
        max: 16,
        step: 1,
        hint: "Flat colors in the final print (4–16). Capped by an active palette.",
      },
    ],
  },
  {
    id: "linework",
    title: "Lines",
    controls: [
      {
        path: "line.detail",
        label: "Detail",
        min: 0,
        max: 100,
        step: 1,
        hint: "Low keeps only strong contours; high admits fine texture edges.",
      },
      {
        path: "line.thickness",
        label: "Thickness",
        min: 0,
        max: 100,
        step: 1,
        hint: "Stroke boldness. Independent of detail, so thick lines stay clean.",
      },
      {
        path: "line.speckle",
        label: "Speckle cleanup",
        min: 0,
        max: 100,
        step: 1,
        hint: "Drops isolated edge fragments up to this size.",
      },
    ],
  },
  {
    id: "ink",
    title: "Ink",
    controls: [
      {
        path: "ink.darkness",
        label: "Darkness",
        min: 0,
        max: 100,
        step: 1,
        hint: "How dark the line ink renders.",
      },
      {
        path: "ink.warmth",
        label: "Warmth",
        min: 0,
        max: 100,
        step: 1,
        hint: "Cool neutral black to warm brownish sumi.",
      },
    ],
  },
  {
    id: "flattening",
    title: "Flattening",
    controls: [
      {
        path: "quantize.flatness",
        label: "Flatness",
        min: 0,
        max: 100,
        step: 1,
        hint: "How strongly regions collapse to a single flat color.",
      },
    ],
  },
];

/** Read a value out of Settings by dotted path (e.g. "colors.count"). */
export function getSetting(settings: Settings, path: string): SettingValue {
  return path.split(".").reduce<any>((acc, key) => acc[key], settings);
}

/** Return a new Settings object with the value at `path` replaced. */
export function setSetting(
  settings: Settings,
  path: string,
  value: SettingValue
): Settings {
  const keys = path.split(".");
  const next: any = structuredClone(settings);
  let cursor = next;
  for (let i = 0; i < keys.length - 1; i++) cursor = cursor[keys[i]];
  cursor[keys[keys.length - 1]] = value;
  return next;
}
