"use client";

import { useEffect, useRef } from "react";
import { drawImageData } from "@/lib/image";

type ViewMode = "result" | "mask";

interface PreviewPaneProps {
  original: ImageData | null;
  result: ImageData | null;
  processing: boolean;
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
}

/**
 * Side-by-side original vs. result. Both canvases render the downscaled
 * preview data at matching CSS sizes so they line up regardless of aspect.
 *
 * A small view-mode toggle switches the result pane between the finished print
 * and the raw ink mask — a power-user diagnostic for tuning the line controls.
 */
export default function PreviewPane({
  original,
  result,
  processing,
  viewMode,
  onViewModeChange,
}: PreviewPaneProps) {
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
        <figcaption className="preview__caption">
          <span>
            {viewMode === "mask" ? "Edge mask" : "Ukiyo-e"}
            {processing && <span className="preview__spinner"> · rendering…</span>}
          </span>
          <span className="preview__viewmode" role="group" aria-label="View mode">
            <button
              type="button"
              className={viewMode === "result" ? "is-active" : ""}
              onClick={() => onViewModeChange("result")}
            >
              Result
            </button>
            <button
              type="button"
              className={viewMode === "mask" ? "is-active" : ""}
              onClick={() => onViewModeChange("mask")}
            >
              Edge mask
            </button>
          </span>
        </figcaption>
        <div className="preview__frame">
          <canvas ref={resultRef} />
        </div>
      </figure>
    </div>
  );
}
