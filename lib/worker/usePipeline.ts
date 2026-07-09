"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Settings } from "../pipeline/types";
import type { OutputMode } from "../pipeline/runPipeline";

/**
 * React hook that owns the pipeline Web Worker.
 *
 * - `runPreview` is debounced and drops stale results, so dragging a slider
 *   never queues up redundant renders — only the latest settings win.
 * - `runExport` runs a one-off full-resolution job with progress reporting.
 *
 * Both call the identical pipeline in the worker; only the input size differs.
 */

interface WorkerResult {
  type: "result";
  jobId: number;
  width: number;
  height: number;
  buffer: ArrayBuffer;
}
interface WorkerProgress {
  type: "progress";
  jobId: number;
  fraction: number;
}
type WorkerMessage = WorkerResult | WorkerProgress;

const DEBOUNCE_MS = 150;

export function usePipeline() {
  const workerRef = useRef<Worker | null>(null);
  const jobCounter = useRef(0);
  const pending = useRef<Map<number, (img: ImageData) => void>>(new Map());
  const progressCbs = useRef<Map<number, (f: number) => void>>(new Map());
  const latestPreviewJob = useRef(0);
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [ready, setReady] = useState(false);

  useEffect(() => {
    const worker = new Worker(
      new URL("./pipeline.worker.ts", import.meta.url),
      { type: "module" }
    );
    worker.onmessage = (e: MessageEvent<WorkerMessage>) => {
      const msg = e.data;
      if (msg.type === "progress") {
        progressCbs.current.get(msg.jobId)?.(msg.fraction);
        return;
      }
      // result
      const resolve = pending.current.get(msg.jobId);
      pending.current.delete(msg.jobId);
      progressCbs.current.delete(msg.jobId);
      if (!resolve) return; // superseded / cancelled
      resolve(new ImageData(new Uint8ClampedArray(msg.buffer), msg.width, msg.height));
    };
    workerRef.current = worker;
    setReady(true);
    return () => {
      worker.terminate();
      workerRef.current = null;
    };
  }, []);

  const dispatch = useCallback(
    (
      input: ImageData,
      settings: Settings,
      opts?: { onProgress?: (f: number) => void; outputMode?: OutputMode }
    ): Promise<ImageData> => {
      const worker = workerRef.current;
      if (!worker) return Promise.reject(new Error("worker not ready"));
      const jobId = ++jobCounter.current;
      // Copy the buffer so we can transfer without detaching the caller's data.
      const copy = new Uint8ClampedArray(input.data);
      return new Promise<ImageData>((resolve) => {
        pending.current.set(jobId, resolve);
        if (opts?.onProgress) progressCbs.current.set(jobId, opts.onProgress);
        worker.postMessage(
          {
            jobId,
            width: input.width,
            height: input.height,
            buffer: copy.buffer,
            settings,
            reportProgress: !!opts?.onProgress,
            outputMode: opts?.outputMode,
          },
          [copy.buffer]
        );
      }).then((img) => {
        // For previews, ignore any result older than the newest dispatched job.
        return img;
      });
    },
    []
  );

  /** Debounced preview run. Resolves only for the most recent invocation. */
  const runPreview = useCallback(
    (
      input: ImageData,
      settings: Settings,
      outputMode?: OutputMode
    ): Promise<ImageData | null> => {
      return new Promise((resolve) => {
        if (debounceTimer.current) clearTimeout(debounceTimer.current);
        debounceTimer.current = setTimeout(() => {
          const myJob = ++jobCounter.current;
          latestPreviewJob.current = myJob;
          // Re-register under a real job id inside dispatch; to keep the
          // "latest wins" guarantee we compare after resolution.
          dispatch(input, settings, { outputMode }).then((img) => {
            if (myJob !== latestPreviewJob.current) {
              resolve(null); // a newer preview superseded this one
            } else {
              resolve(img);
            }
          });
        }, DEBOUNCE_MS);
      });
    },
    [dispatch]
  );

  /** Full-resolution export run with progress reporting. */
  const runExport = useCallback(
    (
      input: ImageData,
      settings: Settings,
      onProgress?: (f: number) => void
    ): Promise<ImageData> => {
      return dispatch(input, settings, { onProgress });
    },
    [dispatch]
  );

  return { ready, runPreview, runExport };
}
