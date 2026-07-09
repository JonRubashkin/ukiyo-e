/// <reference lib="webworker" />
import { runPipeline, type OutputMode } from "../pipeline/runPipeline";
import type { Settings } from "../pipeline/types";

/**
 * Web Worker that runs the pipeline off the main thread so slider drags and the
 * full-res export never block the UI. ImageData is moved in and out by
 * transferring the underlying ArrayBuffer (zero-copy), so we never hold
 * redundant full-res copies across the thread boundary.
 */

interface RequestMessage {
  jobId: number;
  width: number;
  height: number;
  buffer: ArrayBuffer;
  settings: Settings;
  reportProgress: boolean;
  outputMode?: OutputMode;
}

self.onmessage = (e: MessageEvent<RequestMessage>) => {
  const { jobId, width, height, buffer, settings, reportProgress, outputMode } = e.data;

  const input = new ImageData(new Uint8ClampedArray(buffer), width, height);

  const onProgress = reportProgress
    ? (fraction: number) =>
        (self as unknown as Worker).postMessage({ type: "progress", jobId, fraction })
    : undefined;

  const result = runPipeline(input, settings, { onProgress, outputMode });

  (self as unknown as Worker).postMessage(
    {
      type: "result",
      jobId,
      width: result.width,
      height: result.height,
      buffer: result.data.buffer,
    },
    { transfer: [result.data.buffer] }
  );
};
