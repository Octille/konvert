import { Downloader } from "@/components/downloader";
import { Info } from "lucide-react";

export default function DownloadPage() {
  return (
    <div className="max-w-3xl mx-auto px-4 py-12">
      <div className="mb-8">
        <h1 className="text-3xl font-bold mb-2">Media Downloader</h1>
        <p className="text-[var(--text-secondary)]">
          Paste a URL to extract download links. The download happens directly
          in your browser.
        </p>
      </div>

      <Downloader />

      <div className="mt-8 flex items-start gap-3 p-4 rounded-lg bg-[var(--bg-secondary)]/50 border border-[var(--border)]">
        <Info className="w-4 h-4 text-[var(--accent)] mt-0.5 shrink-0" />
        <p className="text-xs text-[var(--text-secondary)]">
          The API route only extracts publicly available download URLs — no video
          data passes through the server. Your browser downloads the file
          directly from the source. Please respect content creators&apos; rights
          and only download content you have permission to use.
        </p>
      </div>
    </div>
  );
}
