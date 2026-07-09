/**
 * Small browser-image helpers shared by the UI. These deal with decoding,
 * downscaling for preview, and reading pixels — no algorithm code lives here.
 */

export const PREVIEW_MAX_DIM = 900;

/** Decode a File (JPEG/PNG/WebP) into an ImageBitmap. */
export async function decodeFile(file: File): Promise<ImageBitmap> {
  // createImageBitmap handles large photos efficiently and off the DOM.
  return await createImageBitmap(file);
}

/**
 * Draw a bitmap into an offscreen-ish canvas at up to `maxDim` on the longest
 * edge and return its ImageData. Passing no maxDim yields full resolution.
 */
export function bitmapToImageData(
  bitmap: ImageBitmap,
  maxDim?: number
): ImageData {
  let { width, height } = bitmap;
  if (maxDim && Math.max(width, height) > maxDim) {
    const scale = maxDim / Math.max(width, height);
    width = Math.round(width * scale);
    height = Math.round(height * scale);
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("2D canvas context unavailable");
  ctx.drawImage(bitmap, 0, 0, width, height);
  return ctx.getImageData(0, 0, width, height);
}

/** Render an ImageData onto a canvas element, sizing the canvas to match. */
export function drawImageData(canvas: HTMLCanvasElement, img: ImageData): void {
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D canvas context unavailable");
  ctx.putImageData(img, 0, 0);
}

/** Convert an ImageData to a PNG Blob at its native resolution. */
export async function imageDataToPngBlob(img: ImageData): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D canvas context unavailable");
  ctx.putImageData(img, 0, 0);
  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("toBlob failed"))),
      "image/png"
    );
  });
}

/** Trigger a browser download of a Blob under `filename`. */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
