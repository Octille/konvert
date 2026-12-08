export interface Output {
  blob: Blob;
  filename: string;
  /** Original size, when the point was to make it smaller */
  before?: number;
}

/** Thrown when a file needs nothing done, so it's reported calmly rather than as an error. */
export class Skip extends Error {}

export function stem(filename: string): string {
  return filename.replace(/\.[^/.]+$/, "");
}

/** Decimal, like Finder and the upload limits these sizes get compared with. */
export function formatSize(bytes: number): string {
  if (bytes < 1000) return `${bytes} B`;
  if (bytes < 1e6) return `${Math.round(bytes / 1000)} KB`;
  if (bytes < 1e9) return `${(bytes / 1e6).toFixed(1)} MB`;
  return `${(bytes / 1e9).toFixed(2)} GB`;
}

/** Reads "75", "1:15" or "1:02:03.5" as seconds, or null if it isn't a time. */
export function parseTime(text: string): number | null {
  if (!/^\d+(:\d{1,2}){0,2}(\.\d+)?$/.test(text.trim())) return null;
  return text.trim().split(":").reduce((total, part) => total * 60 + Number(part), 0);
}

export function formatTime(seconds: number): string {
  const tenths = Math.round(seconds * 10);
  const h = Math.floor(tenths / 36000);
  const m = Math.floor((tenths % 36000) / 600);
  const s = (tenths % 600) / 10;
  const tail = `${s < 10 ? "0" : ""}${Number.isInteger(s) ? s : s.toFixed(1)}`;
  return h ? `${h}:${String(m).padStart(2, "0")}:${tail}` : `${m}:${tail}`;
}
