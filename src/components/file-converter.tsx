"use client";

import { useState, useCallback } from "react";
import {
  Upload,
  ArrowRight,
  Download,
  Loader2,
  CheckCircle2,
  X,
} from "lucide-react";
import { convertFile, SUPPORTED_CONVERSIONS } from "@/lib/ffmpeg";

type Status = "idle" | "loading-ffmpeg" | "converting" | "done" | "error";

export function FileConverter() {
  const [file, setFile] = useState<File | null>(null);
  const [outputFormat, setOutputFormat] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<{ blob: Blob; filename: string } | null>(
    null
  );
  const [error, setError] = useState("");
  const [dragOver, setDragOver] = useState(false);

  const availableFormats = file
    ? SUPPORTED_CONVERSIONS[
        file.name.split(".").pop()?.toLowerCase() || ""
      ] || []
    : [];

  const handleFile = useCallback((f: File) => {
    setFile(f);
    setResult(null);
    setError("");
    setStatus("idle");
    setOutputFormat("");
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragOver(false);
      const f = e.dataTransfer.files[0];
      if (f) handleFile(f);
    },
    [handleFile]
  );

  const handleConvert = async () => {
    if (!file || !outputFormat) return;

    try {
      setStatus("loading-ffmpeg");
      setProgress(0);
      setError("");

      const output = await convertFile({
        inputFile: file,
        outputFormat,
        onProgress: (p) => {
          setStatus("converting");
          setProgress(p);
        },
      });

      setResult(output);
      setStatus("done");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Conversion failed");
      setStatus("error");
    }
  };

  const handleDownload = () => {
    if (!result) return;
    const url = URL.createObjectURL(result.blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = result.filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const reset = () => {
    setFile(null);
    setOutputFormat("");
    setStatus("idle");
    setProgress(0);
    setResult(null);
    setError("");
  };

  const formatSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <div className="space-y-6">
      {/* Drop zone */}
      {!file ? (
        <label
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
          className={`flex flex-col items-center justify-center border-2 border-dashed rounded-xl p-12 cursor-pointer transition-colors ${
            dragOver
              ? "border-[var(--accent)] bg-[var(--accent)]/5"
              : "border-[var(--border)] hover:border-[var(--text-secondary)]"
          }`}
        >
          <Upload className="w-10 h-10 text-[var(--text-secondary)] mb-3" />
          <p className="text-[var(--text-secondary)] mb-1">
            Drop a file here or click to browse
          </p>
          <p className="text-xs text-[var(--text-secondary)]/60">
            Supports MP4, WebM, AVI, MOV, MKV, MP3, WAV, AAC, OGG, FLAC
          </p>
          <input
            type="file"
            className="hidden"
            accept=".mp4,.webm,.avi,.mov,.mkv,.mp3,.wav,.aac,.ogg,.flac"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleFile(f);
            }}
          />
        </label>
      ) : (
        <div className="border border-[var(--border)] rounded-xl p-5 bg-[var(--bg-secondary)]">
          {/* File info */}
          <div className="flex items-center justify-between mb-4">
            <div>
              <p className="font-medium truncate max-w-md">{file.name}</p>
              <p className="text-sm text-[var(--text-secondary)]">
                {formatSize(file.size)}
              </p>
            </div>
            <button
              onClick={reset}
              className="p-1.5 rounded-lg hover:bg-[var(--bg-tertiary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Format selection */}
          <div className="flex items-center gap-3 mb-4">
            <span className="text-sm text-[var(--text-secondary)] uppercase font-mono bg-[var(--bg-tertiary)] px-2 py-1 rounded">
              {file.name.split(".").pop()}
            </span>
            <ArrowRight className="w-4 h-4 text-[var(--text-secondary)]" />
            <select
              value={outputFormat}
              onChange={(e) => setOutputFormat(e.target.value)}
              className="bg-[var(--bg-tertiary)] border border-[var(--border)] rounded-lg px-3 py-1.5 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
            >
              <option value="">Select format</option>
              {availableFormats.map((fmt) => (
                <option key={fmt} value={fmt}>
                  .{fmt.toUpperCase()}
                </option>
              ))}
            </select>
          </div>

          {/* Progress bar */}
          {(status === "loading-ffmpeg" || status === "converting") && (
            <div className="mb-4">
              <div className="flex justify-between text-xs text-[var(--text-secondary)] mb-1">
                <span>
                  {status === "loading-ffmpeg"
                    ? "Loading converter engine..."
                    : "Converting..."}
                </span>
                <span>{progress}%</span>
              </div>
              <div className="w-full h-2 bg-[var(--bg-tertiary)] rounded-full overflow-hidden">
                <div
                  className="h-full bg-[var(--accent)] rounded-full transition-all duration-300"
                  style={{
                    width: `${status === "loading-ffmpeg" ? 0 : progress}%`,
                  }}
                />
              </div>
            </div>
          )}

          {/* Error */}
          {error && (
            <p className="text-sm text-[var(--error)] mb-4">{error}</p>
          )}

          {/* Actions */}
          <div className="flex gap-3">
            {status === "done" && result ? (
              <button
                onClick={handleDownload}
                className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--success)] text-white font-medium text-sm hover:opacity-90 transition-opacity"
              >
                <CheckCircle2 className="w-4 h-4" />
                Download {result.filename}
              </button>
            ) : (
              <button
                onClick={handleConvert}
                disabled={
                  !outputFormat ||
                  status === "loading-ffmpeg" ||
                  status === "converting"
                }
                className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--accent)] text-white font-medium text-sm hover:bg-[var(--accent-hover)] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {status === "loading-ffmpeg" || status === "converting" ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    {status === "loading-ffmpeg"
                      ? "Loading..."
                      : "Converting..."}
                  </>
                ) : (
                  "Convert"
                )}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
