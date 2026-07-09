"use client";

import { useCallback, useRef, useState } from "react";

const ACCEPTED = ["image/jpeg", "image/png", "image/webp"];

interface DropzoneProps {
  onFile: (file: File) => void;
  disabled?: boolean;
}

/** File-picker + drag-and-drop upload area. Accepts JPEG, PNG, WebP. */
export default function Dropzone({ onFile, disabled }: DropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFile = useCallback(
    (file: File | undefined) => {
      if (!file) return;
      if (!ACCEPTED.includes(file.type)) {
        setError("Please choose a JPEG, PNG, or WebP image.");
        return;
      }
      setError(null);
      onFile(file);
    },
    [onFile]
  );

  return (
    <div>
      <div
        className={`dropzone${dragging ? " dropzone--active" : ""}`}
        onClick={() => !disabled && inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (disabled) return;
          handleFile(e.dataTransfer.files?.[0]);
        }}
        role="button"
        tabIndex={0}
        aria-disabled={disabled}
      >
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPTED.join(",")}
          hidden
          onChange={(e) => handleFile(e.target.files?.[0])}
        />
        <div className="dropzone__inner">
          <strong>Drop a photo here</strong>
          <span>or click to browse — JPEG, PNG, or WebP</span>
        </div>
      </div>
      {error && <p className="dropzone__error">{error}</p>}
    </div>
  );
}
