"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Dropzone from "./Dropzone";
import SettingsPanel from "./SettingsPanel";
import PreviewPane from "./PreviewPane";
import { usePipeline } from "@/lib/worker/usePipeline";
import { DEFAULT_SETTINGS } from "@/lib/pipeline/settings";
import type { Settings } from "@/lib/pipeline/types";
import {
  PREVIEW_MAX_DIM,
  bitmapToImageData,
  decodeFile,
  imageDataToPngBlob,
  downloadBlob,
} from "@/lib/image";

/**
 * Top-level converter: owns upload, settings state, live preview, and export.
 * All pixel work is delegated to the pipeline (in the worker); this component
 * only orchestrates state and I/O — no algorithm code here.
 */
export default function Converter() {
  const { ready, runPreview, runExport } = usePipeline();

  const bitmapRef = useRef<ImageBitmap | null>(null);
  const [previewOriginal, setPreviewOriginal] = useState<ImageData | null>(null);
  const [previewResult, setPreviewResult] = useState<ImageData | null>(null);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  // Preview view mode: the finished print, or the raw ink mask for line tuning.
  const [viewMode, setViewMode] = useState<"result" | "mask">("result");

  const [fileName, setFileName] = useState<string>("image");
  const [dimensions, setDimensions] = useState<{ w: number; h: number } | null>(null);
  const [processing, setProcessing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);

  const handleFile = useCallback(async (file: File) => {
    setLoadError(null);
    try {
      const bitmap = await decodeFile(file);
      // Release any previously held bitmap before replacing it.
      bitmapRef.current?.close();
      bitmapRef.current = bitmap;
      setDimensions({ w: bitmap.width, h: bitmap.height });
      setFileName(file.name.replace(/\.[^.]+$/, "") || "image");
      setPreviewOriginal(bitmapToImageData(bitmap, PREVIEW_MAX_DIM));
      setPreviewResult(null);
    } catch {
      setLoadError("Could not read that image. Try a different file.");
    }
  }, []);

  // Live preview: re-run whenever the source, settings, or view mode change.
  useEffect(() => {
    if (!ready || !previewOriginal) return;
    let cancelled = false;
    setProcessing(true);
    runPreview(previewOriginal, settings, viewMode)
      .then((img) => {
        if (cancelled || img === null) return; // superseded by a newer run
        setPreviewResult(img);
      })
      .finally(() => {
        if (!cancelled) setProcessing(false);
      });
    return () => {
      cancelled = true;
    };
  }, [ready, previewOriginal, settings, viewMode, runPreview]);

  const handleExport = useCallback(async () => {
    const bitmap = bitmapRef.current;
    if (!bitmap) return;
    setExporting(true);
    setExportProgress(0);
    try {
      // Build full-resolution input only now, and let it be GC'd right after.
      const fullRes = bitmapToImageData(bitmap);
      const result = await runExport(fullRes, settings, (f) =>
        setExportProgress(Math.round(f * 100))
      );
      const blob = await imageDataToPngBlob(result);
      downloadBlob(blob, `${fileName}-ukiyo-e.png`);
    } catch {
      setLoadError("Export failed. The image may be too large for this device.");
    } finally {
      setExporting(false);
    }
  }, [runExport, settings, fileName]);

  useEffect(() => {
    return () => bitmapRef.current?.close();
  }, []);

  const hasImage = !!previewOriginal;

  return (
    <div className="converter">
      <aside className="converter__sidebar">
        <Dropzone onFile={handleFile} disabled={exporting} />

        {dimensions && (
          <p className="converter__meta">
            {dimensions.w} × {dimensions.h}px source · preview at ≤{PREVIEW_MAX_DIM}px
          </p>
        )}

        <SettingsPanel
          settings={settings}
          onChange={setSettings}
          disabled={!hasImage || exporting}
        />

        <button
          className="converter__export"
          onClick={handleExport}
          disabled={!hasImage || exporting || processing}
        >
          {exporting ? `Exporting… ${exportProgress}%` : "Export PNG (full resolution)"}
        </button>

        {loadError && <p className="dropzone__error">{loadError}</p>}
      </aside>

      <main className="converter__stage">
        {hasImage ? (
          <PreviewPane
            original={previewOriginal}
            result={previewResult}
            processing={processing}
            viewMode={viewMode}
            onViewModeChange={setViewMode}
          />
        ) : (
          <div className="converter__empty">
            <p>Upload a photo to begin.</p>
          </div>
        )}
      </main>
    </div>
  );
}
