/**
 * Historical palette presets for quantization.
 *
 * A preset is just a named list of hex swatches evoking a period of ukiyo-e
 * printing. When a preset is active, quantization still clusters the image in
 * Oklab (so region shapes follow the photo), but every resulting cluster is
 * snapped to the nearest preset swatch, so the output uses only these pigments.
 *
 * Swatches are picked to read as pigment-on-washi — slightly muted, warm
 * undertones — rather than saturated digital primaries. Adding a preset is a
 * pure data edit here; nothing else needs to change.
 */

export interface Palette {
  id: string;
  name: string;
  /** Hex swatches ("#rrggbb"). Empty for the auto (no-preset) entry. */
  colors: string[];
}

export const PALETTES: Palette[] = [
  { id: "auto", name: "None (auto)", colors: [] },
  {
    id: "hokusai",
    name: "Hokusai blue",
    // Aizuri-e: Prussian blue dominant, from deep to pale, on warm paper.
    colors: ["#1b3a57", "#2e5c7e", "#5a83a0", "#9db9cb", "#ece3cf", "#23201c"],
  },
  {
    id: "beni",
    name: "Beni-e reds",
    // Safflower red (beni) dominant with muted greens on cream.
    colors: ["#b23a34", "#cf6f63", "#d99b90", "#6e7d55", "#ece0c8", "#241f1c"],
  },
  {
    id: "sepia",
    name: "Muted sepia",
    // Aged print: sepias, faded browns, desaturated ochres, soft black.
    colors: ["#4b3a2a", "#7a5f45", "#a98b63", "#c9b48c", "#e6d8bf", "#2a2420"],
  },
  {
    id: "edo",
    name: "Edo polychrome",
    // Balanced nishiki-e set.
    colors: [
      "#2b4a63", // indigo
      "#b0463c", // beni red
      "#c99a4e", // ochre yellow
      "#6d7a4e", // moss green
      "#8a8397", // grey-lavender
      "#ece2cc", // cream
      "#241f1b", // black
    ],
  },
];

/** Look up a palette by id. Returns undefined for an unknown id. */
export function getPalette(id: string): Palette | undefined {
  return PALETTES.find((p) => p.id === id);
}

/** Parse "#rrggbb" (or "rrggbb") into an [r, g, b] tuple of 0–255 channels. */
export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace(/^#/, "");
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
