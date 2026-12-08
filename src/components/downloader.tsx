"use client";

import { useState } from "react";
import {
  Search,
  Loader2,
  Download,
  Film,
  Music,
  Clock,
  User,
} from "lucide-react";

interface Format {
  itag: number;
  type: "video" | "audio";
  quality: string;
  container: string;
  size: string;
  url: string;
}

interface VideoInfo {
  platform: string;
  title: string;
  thumbnail: string;
  duration: string;
  author: string;
  formats: Format[];
}

export function Downloader() {
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [info, setInfo] = useState<VideoInfo | null>(null);
  const [error, setError] = useState("");

  const handleFetch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;

    setLoading(true);
    setError("");
    setInfo(null);

    try {
      const res = await fetch("/api/download", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: url.trim() }),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.error || "Failed to fetch video info");
        return;
      }

      setInfo(data);
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleDownload = (format: Format) => {
    const a = document.createElement("a");
    a.href = format.url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.click();
  };

  return (
    <div className="space-y-6">
      {/* URL Input */}
      <form onSubmit={handleFetch} className="flex gap-2">
        <div className="flex-1 relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-secondary)]" />
          <input
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="Paste a YouTube URL..."
            className="w-full pl-10 pr-4 py-2.5 bg-[var(--bg-secondary)] border border-[var(--border)] rounded-lg text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/50 focus:outline-none focus:border-[var(--accent)]"
          />
        </div>
        <button
          type="submit"
          disabled={loading || !url.trim()}
          className="px-5 py-2.5 rounded-lg bg-[var(--accent)] text-white font-medium text-sm hover:bg-[var(--accent-hover)] transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-2"
        >
          {loading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Fetching...
            </>
          ) : (
            "Fetch"
          )}
        </button>
      </form>

      {/* Error */}
      {error && (
        <div className="p-4 rounded-lg bg-[var(--error)]/10 border border-[var(--error)]/20">
          <p className="text-sm text-[var(--error)]">{error}</p>
        </div>
      )}

      {/* Video Info */}
      {info && (
        <div className="border border-[var(--border)] rounded-xl overflow-hidden bg-[var(--bg-secondary)]">
          {/* Header with thumbnail */}
          <div className="flex gap-4 p-4">
            {info.thumbnail && (
              <img
                src={info.thumbnail}
                alt=""
                className="w-40 h-24 object-cover rounded-lg shrink-0"
              />
            )}
            <div className="min-w-0">
              <h3 className="font-medium leading-snug mb-2 line-clamp-2">
                {info.title}
              </h3>
              <div className="flex flex-wrap gap-3 text-xs text-[var(--text-secondary)]">
                <span className="flex items-center gap-1">
                  <User className="w-3 h-3" />
                  {info.author}
                </span>
                <span className="flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  {info.duration}
                </span>
              </div>
            </div>
          </div>

          {/* Formats */}
          <div className="border-t border-[var(--border)] p-4">
            <div className="space-y-2">
              {/* Video formats */}
              {info.formats.filter((f) => f.type === "video").length > 0 && (
                <div>
                  <p className="text-xs font-medium text-[var(--text-secondary)] uppercase tracking-wider mb-2 flex items-center gap-1.5">
                    <Film className="w-3 h-3" />
                    Video
                  </p>
                  <div className="space-y-1">
                    {info.formats
                      .filter((f) => f.type === "video")
                      .map((f) => (
                        <FormatRow
                          key={f.itag}
                          format={f}
                          onDownload={handleDownload}
                        />
                      ))}
                  </div>
                </div>
              )}

              {/* Audio formats */}
              {info.formats.filter((f) => f.type === "audio").length > 0 && (
                <div className="mt-3">
                  <p className="text-xs font-medium text-[var(--text-secondary)] uppercase tracking-wider mb-2 flex items-center gap-1.5">
                    <Music className="w-3 h-3" />
                    Audio Only
                  </p>
                  <div className="space-y-1">
                    {info.formats
                      .filter((f) => f.type === "audio")
                      .map((f) => (
                        <FormatRow
                          key={f.itag}
                          format={f}
                          onDownload={handleDownload}
                        />
                      ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Supported platforms note */}
      <div className="text-center">
        <p className="text-xs text-[var(--text-secondary)]/60">
          Currently supports YouTube. More platforms coming soon.
        </p>
      </div>
    </div>
  );
}

function FormatRow({
  format,
  onDownload,
}: {
  format: Format;
  onDownload: (f: Format) => void;
}) {
  return (
    <div className="flex items-center justify-between p-2.5 rounded-lg hover:bg-[var(--bg-tertiary)] transition-colors">
      <div className="flex items-center gap-3">
        <span className="text-sm font-medium min-w-[70px]">
          {format.quality}
        </span>
        <span className="text-xs text-[var(--text-secondary)] uppercase font-mono">
          {format.container}
        </span>
        <span className="text-xs text-[var(--text-secondary)]">
          {format.size}
        </span>
      </div>
      <button
        onClick={() => onDownload(format)}
        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--accent)]/10 text-[var(--accent)] text-xs font-medium hover:bg-[var(--accent)]/20 transition-colors"
      >
        <Download className="w-3 h-3" />
        Download
      </button>
    </div>
  );
}
