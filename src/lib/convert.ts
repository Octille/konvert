import { convertFile, MEDIA_CONVERSIONS, type ConversionOptions } from "./ffmpeg";
import { convertImage, IMAGE_CONVERSIONS } from "./images";

const ALIASES: Record<string, string> = { jpeg: "jpg", jfif: "jpg", tif: "tiff", heif: "heic" };

const CONVERSIONS: Record<string, string[]> = {
  ...IMAGE_CONVERSIONS,
  ...MEDIA_CONVERSIONS,
  gif: [...IMAGE_CONVERSIONS.gif, "mp4", "webm"],
};

const VIDEO = ["mp4", "webm", "avi", "mov", "mkv"];
const AUDIO = ["mp3", "wav", "aac", "ogg", "flac"];

export const HINTS: Record<string, string> = {
  jpg: "opens anywhere",
  png: "keeps transparency",
  webp: "small, for websites",
  avif: "smallest files",
  gif: "short loops",
  tiff: "printing and scans",
  bmp: "old Windows apps",
  ico: "website and app icons",
  pdf: "documents",
  mp4: "plays anywhere",
  webm: "for websites",
  avi: "old Windows players",
  mov: "Apple video editors",
  mkv: "desktop video players",
  mp3: "plays anywhere",
  wav: "for editing",
  aac: "small, good sound",
  ogg: "games",
  flac: "full quality",
};

export const ACCEPT = [...Object.keys(CONVERSIONS), ...Object.keys(ALIASES)]
  .map((ext) => `.${ext}`)
  .join(",");

export function formatOf(file: File): string {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  return ALIASES[ext] ?? ext;
}

export function kindOf(format: string): "image" | "video" | "audio" {
  if (VIDEO.includes(format)) return "video";
  if (AUDIO.includes(format)) return "audio";
  return "image";
}

export function isSupported(file: File): boolean {
  return formatOf(file) in CONVERSIONS;
}

/** Formats every file can become. One already in that format counts, and gets skipped. */
export function outputsForAll(files: File[]): string[] {
  const all = new Set(files.flatMap((f) => CONVERSIONS[formatOf(f)] ?? []));
  const kind = files[0] && kindOf(formatOf(files[0]));
  return [...all]
    .filter((to) =>
      files.every((f) => formatOf(f) === to || CONVERSIONS[formatOf(f)]?.includes(to))
    )
    // A video's other video formats come before its sound-only ones
    .sort((a, b) => Number(kindOf(b) === kind) - Number(kindOf(a) === kind));
}

export function suggestedOutput(files: File[], outputs: string[]): string {
  const formats = new Set(files.map(formatOf));
  const only = formats.size === 1 ? [...formats][0] : "";
  if (only === "svg" && outputs.includes("png")) return "png";
  return ["mp4", "jpg", "mp3"].find((to) => outputs.includes(to)) ?? outputs[0];
}

// Conversions take turns: the engines hold whole files in memory
let queue: Promise<unknown> = Promise.resolve();

export function convert(
  options: ConversionOptions & { onStart?: (engine: "ffmpeg" | "image") => void }
): Promise<{ blob: Blob; filename: string }> {
  const { inputFile, outputFormat, signal, onStart } = options;
  const result = queue.then(async () => {
    signal?.throwIfAborted();
    const from = formatOf(inputFile);
    if (!IMAGE_CONVERSIONS[from]?.includes(outputFormat)) {
      onStart?.("ffmpeg");
      return convertFile(options);
    }
    onStart?.("image");
    const blob = await convertImage(inputFile, from, outputFormat, signal);
    const name = inputFile.name.replace(/\.[^/.]+$/, "");
    return { blob, filename: `${name}.${outputFormat}` };
  });
  queue = result.catch(() => {});
  return result;
}
