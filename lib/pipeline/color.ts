/**
 * Color-space helpers.
 *
 * Quantization runs in Oklab (a perceptual space) rather than raw RGB so that
 * clustering distances match perceived color difference — this avoids the
 * muddy colors and visible banding that RGB k-means produces in skies/skin.
 *
 * All functions are allocation-light and operate on plain numbers so they can
 * be called in tight per-pixel loops inside the worker.
 */

/** sRGB 8-bit channel (0–255) -> linear light (0–1). */
export function srgbToLinear(c: number): number {
  const x = c / 255;
  return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
}

/** Linear light (0–1) -> sRGB 8-bit channel (0–255). */
export function linearToSrgb(x: number): number {
  const c =
    x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - 0.055;
  return Math.max(0, Math.min(255, Math.round(c * 255)));
}

export interface Oklab {
  L: number;
  a: number;
  b: number;
}

/**
 * sRGB (0–255) -> Oklab. Writes into `out` to avoid per-pixel allocation.
 * Reference: Björn Ottosson, "A perceptual color space for image processing".
 */
export function rgbToOklab(r: number, g: number, b: number, out: Oklab): Oklab {
  const lr = srgbToLinear(r);
  const lg = srgbToLinear(g);
  const lb = srgbToLinear(b);

  const l = 0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb;
  const m = 0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb;
  const s = 0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb;

  const l_ = Math.cbrt(l);
  const m_ = Math.cbrt(m);
  const s_ = Math.cbrt(s);

  out.L = 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_;
  out.a = 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_;
  out.b = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_;
  return out;
}

/** Oklab -> sRGB (0–255), returned as a packed [r, g, b] tuple. */
export function oklabToRgb(L: number, a: number, b: number): [number, number, number] {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;

  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;

  const lr = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const lg = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const lb = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;

  return [linearToSrgb(lr), linearToSrgb(lg), linearToSrgb(lb)];
}
