import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Format, MediaInfo, MediaItem } from "./media-types";

const MAX_ITEMS = 10;

/** On Vercel, requests don't share a disk and space is tight. */
export const ON_VERCEL = !!process.env.VERCEL;
const BUNDLED = path.join(process.cwd(), "bin");

export const FFMPEG = ON_VERCEL ? path.join(BUNDLED, "ffmpeg") : "ffmpeg";

function ytdlpPath(): string {
  if (process.env.YTDLP_PATH) return process.env.YTDLP_PATH;
  if (ON_VERCEL) return path.join(BUNDLED, "yt-dlp");
  const local = path.join(process.cwd(), ".venv", "bin", "yt-dlp");
  return existsSync(local) ? local : "yt-dlp";
}

/** Runs a program without a shell and resolves with its output, whatever the exit code. */
export function run(
  command: string,
  args: string[],
  { signal, onLine }: { signal?: AbortSignal; onLine?: (line: string) => void } = {}
): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      signal,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    let pending = "";
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
      if (!onLine) {
        stdout += chunk;
        return;
      }
      const lines = (pending + chunk).split("\n");
      pending = lines.pop() ?? "";
      lines.forEach(onLine);
    });
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
      stderr += chunk;
    });
    child.on("error", (err: NodeJS.ErrnoException) =>
      reject(
        err.code === "ENOENT"
          ? new Error(
              `${path.basename(command)} is not installed. See "Getting Started" in the README.`
            )
          : err
      )
    );
    child.on("close", (code) => resolve({ code, stdout, stderr }));
  });
}

export function ytdlp(args: string[], url: string, options?: Parameters<typeof run>[2]) {
  const browser = process.env.YTDLP_COOKIES_FROM_BROWSER;
  return run(
    ytdlpPath(),
    [
      "--ignore-config",
      "--no-warnings",
      // Don't follow links or redirects out to arbitrary sites
      "--use-extractors", "default,-generic",
      "--socket-timeout", "15",
      // YouTube needs a JavaScript runtime; reuse the one running this server
      "--js-runtimes", `node:${process.execPath}`,
      ...(ON_VERCEL ? ["--ffmpeg-location", BUNDLED, "--cache-dir", path.join(os.tmpdir(), "yt-dlp")] : []),
      ...(browser ? ["--cookies-from-browser", browser] : []),
      ...args,
      "--",
      url,
    ],
    options
  );
}

export function friendlyError(stderr: string): string {
  const message =
    stderr
      .split("\n")
      .find((l) => l.startsWith("ERROR:"))
      ?.replace(/^ERROR:\s*(?:WARNING:\s*)?(\[[^\]]+\]\s*)?([\w-]+:\s)?/, "") ?? "";

  if (/no video could be found|no video formats|there is no video/i.test(message))
    return "There's no video in that post.";
  if (/unable to obtain file audio codec/i.test(message))
    return "That video has no sound.";
  if (ON_VERCEL && /not a bot/i.test(message))
    return "YouTube is refusing this server right now. Try again in a few minutes, or use Konvert on your own computer.";
  if (ON_VERCEL && /empty media response|log ?in|sign in|cookies|rate-limit/i.test(message))
    return "This site wants a login for that post, which the hosted version can't do. Try Konvert on your own computer.";
  if (/empty media response|log ?in|sign in|cookies|rate-limit/i.test(message))
    return "This site wants a login for that post, or is rate-limiting you. If you can see it in your browser, set YTDLP_COOKIES_FROM_BROWSER (see the README).";
  if (/private|unavailable|not available|removed|suspended|404/i.test(message))
    return "That post is private, removed or unavailable.";
  return message || "Couldn't read that link.";
}

interface RawFormat {
  width?: number | null;
  height?: number | null;
  vcodec?: string | null;
  acodec?: string | null;
  filesize?: number | null;
  filesize_approx?: number | null;
  tbr?: number | null;
}

interface RawInfo {
  _type?: string;
  title?: string;
  uploader?: string;
  channel?: string;
  thumbnail?: string;
  duration?: number;
  webpage_url?: string;
  playlist_index?: number;
  playlist_count?: number;
  formats?: RawFormat[];
  entries?: (RawInfo | null)[];
}

export async function getInfo(platform: string, url: string): Promise<MediaInfo> {
  const { stdout, stderr } = await ytdlp(
    // One unavailable video shouldn't hide the others in the same post
    ["-J", "--no-playlist", "--ignore-errors", "-I", `1:${MAX_ITEMS}`],
    url,
    { signal: AbortSignal.timeout(90_000) }
  );

  const info: RawInfo | null = stdout.trim() ? JSON.parse(stdout) : null;
  if (!info) throw new Error(friendlyError(stderr));

  if (!info.entries) {
    if (!info.formats?.length) throw new Error(friendlyError(stderr));
    return { platform, items: [toItem(info, url)] };
  }

  const items = info.entries
    .filter((e): e is RawInfo => !!e?.formats?.length)
    .map((e) => ({ ...toItem(e, url), index: e.playlist_index }));
  if (!items.length) throw new Error(friendlyError(stderr));

  return {
    platform,
    title: info.title,
    note:
      (info.playlist_count ?? 0) > MAX_ITEMS
        ? `Showing the first ${MAX_ITEMS} of ${info.playlist_count}.`
        : undefined,
    items,
  };
}

function toItem(info: RawInfo, url: string): MediaItem {
  return {
    url,
    title: info.title || "Untitled",
    author: info.uploader || info.channel || "",
    thumbnail: info.thumbnail?.replace(/^http:/, "https:") || "",
    duration: formatDuration(info.duration),
    formats: listFormats(info.formats ?? []),
  };
}

const bytes = (f?: RawFormat) => f?.filesize ?? f?.filesize_approx ?? 0;
const isH264 = (f: RawFormat) => !f.vcodec || /^(avc|h264)/.test(f.vcodec);

function listFormats(raw: RawFormat[]): Format[] {
  const audio = raw
    .filter((f) => f.vcodec === "none" && f.acodec !== "none")
    .sort((a, b) => (b.tbr ?? 0) - (a.tbr ?? 0))[0];
  const videos = raw.filter((f) => f.vcodec !== "none");

  // Name resolutions by the short side, so a vertical 1080x1920 clip is "1080p"
  const byResolution = new Map<number, RawFormat[]>();
  for (const f of videos) {
    if (!f.width || !f.height) continue;
    const res = Math.min(f.width, f.height);
    byResolution.set(res, [...(byResolution.get(res) ?? []), f]);
  }

  const formats: Format[] = [...byResolution]
    .sort(([a], [b]) => b - a)
    .slice(0, 6)
    .map(([res, options]) => {
      const h264 = options.filter(isH264);
      const pick = (h264.length ? h264 : options).sort((a, b) => bytes(b) - bytes(a))[0];
      const size = bytes(pick);
      return {
        id: String(res),
        type: "video",
        quality: `${res}p`,
        container: h264.length ? "mp4" : `mp4 · ${codecName(pick.vcodec)}`,
        size: formatBytes(size && pick.acodec === "none" ? size + bytes(audio) : size),
      };
    });

  if (!formats.length && videos.length)
    formats.push({ id: "best", type: "video", quality: "Best", container: "mp4", size: "" });

  if (raw.some((f) => f.acodec !== "none")) formats.push(...AUDIO_FORMATS);
  return formats;
}

export const AUDIO_FORMATS: Format[] = [
  { id: "mp3", type: "audio", quality: "MP3", container: "mp3", size: "" },
  { id: "m4a", type: "audio", quality: "M4A", container: "m4a", size: "" },
];

/** yt-dlp options for a format id from listFormats, or null if it isn't a valid id. */
export function formatArgs(id: string): string[] | null {
  if (id === "mp3")
    return ["-f", "ba/b", "-x", "--audio-format", "mp3", "--audio-quality", "0"];
  if (id === "m4a") return ["-f", "ba[ext=m4a]/ba/b", "-x", "--audio-format", "m4a"];
  if (id !== "best" && !/^\d{2,4}$/.test(id)) return null;
  return [
    "-f", "bv*+ba/b/bv*",
    // At the chosen resolution, prefer the codecs that play everywhere
    "-S", `${id === "best" ? "res" : `res:${id}`},vcodec:h264,acodec:m4a`,
    "--merge-output-format", "mp4",
    "--remux-video", "mp4",
  ];
}

function codecName(vcodec?: string | null): string {
  if (/^(hev|hvc|h265|bytevc1)/.test(vcodec ?? "")) return "HEVC";
  if (/^av01/.test(vcodec ?? "")) return "AV1";
  if (/^vp0?9/.test(vcodec ?? "")) return "VP9";
  return vcodec ?? "";
}

function formatBytes(n: number): string {
  if (!n) return "";
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(2)} GB`;
}

export function formatDuration(seconds?: number): string {
  if (!seconds) return "";
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}
