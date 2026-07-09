"use client";

import { useEffect, useRef } from "react";
import { drawImageData } from "@/lib/image";

interface PreviewPaneProps {
  original: ImageData | null;
  result: ImageData | null;
  processing: boolean;
}

/**
 * Side-by-side original vs. result. Both canvases render the downscaled
 * preview data at matching CSS sizes so they line up regardless of aspect.
 */
export default function PreviewPane({ original, result, processing }: PreviewPaneProps) {
  const originalRef = useRef<HTMLCanvasElement>(null);
  const resultRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (original && originalRef.current) drawImageData(originalRef.current, original);
  }, [original]);

  useEffect(() => {
    if (result && resultRef.current) drawImageData(resultRef.current, result);
  }, [result]);

  return (
    <div className="preview">
      <figure className="preview__pane">
        <figcaption>Original</figcaption>
        <div className="preview__frame">
          <canvas ref={originalRef} />
        </div>
      </figure>
      <figure className="preview__pane">
        <figcaption>
          Ukiyo-e{processing && <span className="preview__spinner"> · rendering…</span>}
        </figcaption>
        <div className="preview__frame">
          <canvas ref={resultRef} />
        </div>
      </figure>
    </div>
  );
}
