import type { Settings, SettingGroup } from "./types";

/**
 * Default settings. Chosen to give an obvious ukiyo-e look out of the box:
 * a modest palette, bold-ish outlines, and strongly flattened regions.
 */
export const DEFAULT_SETTINGS: Settings = {
  colors: { count: 8 },
  line: { weight: 55 },
  quantize: { flatness: 80 },
};

/**
 * Declarative description of the settings panel. The panel renders itself from
 * this array, so Phase 2 adds a section by appending a group here — no new JSX.
 */
export const SETTING_GROUPS: SettingGroup[] = [
  {
    id: "palette",
    title: "Palette",
    controls: [
      {
        path: "colors.count",
        label: "Number of colors",
        min: 4,
        max: 16,
        step: 1,
        hint: "Flat colors in the final print (4–16).",
      },
    ],
  },
  {
    id: "linework",
    title: "Linework",
    controls: [
      {
        path: "line.weight",
        label: "Line weight",
        min: 0,
        max: 100,
        step: 1,
        hint: "Higher keeps only strong edges, drawn as bolder strokes.",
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
export function getSetting(settings: Settings, path: string): number {
  return path.split(".").reduce<any>((acc, key) => acc[key], settings);
}

/** Return a new Settings object with the value at `path` replaced. */
export function setSetting(
  settings: Settings,
  path: string,
  value: number
): Settings {
  const keys = path.split(".");
  const next: any = structuredClone(settings);
  let cursor = next;
  for (let i = 0; i < keys.length - 1; i++) cursor = cursor[keys[i]];
  cursor[keys[keys.length - 1]] = value;
  return next;
}
