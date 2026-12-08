import { FileConverter } from "@/components/file-converter";
import { Shield } from "lucide-react";

export default function ConvertPage() {
  return (
    <div className="max-w-3xl mx-auto px-4 py-12">
      <div className="mb-8">
        <h1 className="text-3xl font-bold mb-2">File Converter</h1>
        <p className="text-[var(--text-secondary)]">
          Convert between video and audio formats. Runs entirely in your browser
          using WebAssembly.
        </p>
      </div>

      <FileConverter />

      <div className="mt-8 flex items-start gap-3 p-4 rounded-lg bg-[var(--bg-secondary)]/50 border border-[var(--border)]">
        <Shield className="w-4 h-4 text-[var(--accent)] mt-0.5 shrink-0" />
        <p className="text-xs text-[var(--text-secondary)]">
          Your files never leave your device. All conversion happens locally in
          your browser using FFmpeg compiled to WebAssembly. No data is uploaded
          to any server.
        </p>
      </div>
    </div>
  );
}
