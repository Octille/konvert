import { FFmpeg } from "@ffmpeg/ffmpeg";
import { fetchFile, toBlobURL } from "@ffmpeg/util";

let loaded: FFmpeg | null = null;
let reportProgress: ((progress: number) => void) | undefined;

async function getFFmpeg(): Promise<FFmpeg> {
  if (loaded) return loaded;

  const ffmpeg = new FFmpeg();
  ffmpeg.on("progress", ({ progress }) => {
    reportProgress?.(Math.min(100, Math.max(0, Math.round(progress * 100))));
  });

  // Next bundles the FFmpeg worker as a classic script, which can only load the UMD build
  const baseURL = "https://unpkg.com/@ffmpeg/core@0.12.6/dist/umd";

  await ffmpeg.load({
    coreURL: await toBlobURL(`${baseURL}/ffmpeg-core.js`, "text/javascript"),
    wasmURL: await toBlobURL(`${baseURL}/ffmpeg-core.wasm`, "application/wasm"),
  });

  // Only remember it once it has loaded, so a failed load can be retried
  loaded = ffmpeg;
  return ffmpeg;
}

export interface ConversionOptions {
  inputFile: File;
  outputFormat: string;
  onProgress?: (progress: number) => void;
  signal?: AbortSignal;
}

export async function convertFile({
  inputFile,
  outputFormat,
  onProgress,
  signal,
}: ConversionOptions): Promise<{ blob: Blob; filename: string }> {
  reportProgress = onProgress;
  const ff = await getFFmpeg();

  const stop = () => {
    ff.terminate();
    loaded = null; // A stopped engine can't be reused
  };
  signal?.throwIfAborted();
  signal?.addEventListener("abort", stop, { once: true });

  // Fixed names, since ffmpeg would read a file called "-x.mp4" as an option
  const input = `input.${getExtension(inputFile.name)}`;
  const output = `output.${outputFormat}`;

  try {
    onProgress?.(0);
    await ff.writeFile(input, await fetchFile(inputFile));
    if ((await ff.exec(buildArgs(input, output, outputFormat))) !== 0)
      throw new Error("Couldn't convert this file. It may be damaged, or have no sound.");
    const data = await ff.readFile(output);

    const name = inputFile.name.replace(/\.[^/.]+$/, "");
    return {
      blob: new Blob([new Uint8Array(data as Uint8Array)], { type: getMimeType(outputFormat) }),
      filename: `${name}.${outputFormat}`,
    };
  } finally {
    signal?.removeEventListener("abort", stop);
    if (!signal?.aborted) {
      await ff.deleteFile(input).catch(() => {});
      await ff.deleteFile(output).catch(() => {});
    }
  }
}

function getExtension(filename: string): string {
  return filename.split(".").pop()?.toLowerCase() || "";
}

function buildArgs(input: string, output: string, format: string): string[] {
  const base = ["-i", input];

  // GIFs can have odd dimensions and full-range colour, which most players reject
  if (input.endsWith(".gif"))
    base.push("-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2", "-pix_fmt", "yuv420p");

  switch (format) {
    // Audio extraction / conversion
    case "mp3":
      return [...base, "-vn", "-ab", "192k", "-ar", "44100", output];
    case "wav":
      return [...base, "-vn", output];
    case "aac":
      return [...base, "-vn", "-c:a", "aac", "-b:a", "192k", output];
    case "ogg":
      return [...base, "-vn", "-c:a", "libvorbis", "-q:a", "5", output];
    case "flac":
      return [...base, "-vn", "-c:a", "flac", output];

    // Video conversion
    case "mp4":
      return [...base, "-c:v", "libx264", "-c:a", "aac", "-preset", "fast", output];
    case "webm":
      return [...base, "-c:v", "libvpx", "-c:a", "libvorbis", "-b:v", "1M", output];
    case "avi":
      return [...base, "-c:v", "mpeg4", "-c:a", "mp3", output];
    case "mov":
      return [...base, "-c:v", "libx264", "-c:a", "aac", output];
    case "mkv":
      return [...base, "-c:v", "libx264", "-c:a", "aac", output];
    case "gif":
      return [...base, "-vf", "fps=15,scale=480:-1:flags=lanczos", "-loop", "0", output];

    default:
      return [...base, output];
  }
}

function getMimeType(format: string): string {
  const types: Record<string, string> = {
    mp3: "audio/mpeg",
    wav: "audio/wav",
    aac: "audio/aac",
    ogg: "audio/ogg",
    flac: "audio/flac",
    mp4: "video/mp4",
    webm: "video/webm",
    avi: "video/x-msvideo",
    mov: "video/quicktime",
    mkv: "video/x-matroska",
    gif: "image/gif",
  };
  return types[format] || "application/octet-stream";
}

export const MEDIA_CONVERSIONS: Record<string, string[]> = {
  // Video inputs
  mp4: ["mp3", "wav", "aac", "ogg", "flac", "webm", "avi", "mov", "mkv", "gif"],
  webm: ["mp3", "wav", "aac", "ogg", "flac", "mp4", "avi", "mov", "mkv", "gif"],
  avi: ["mp3", "wav", "aac", "ogg", "flac", "mp4", "webm", "mov", "mkv", "gif"],
  mov: ["mp3", "wav", "aac", "ogg", "flac", "mp4", "webm", "avi", "mkv", "gif"],
  mkv: ["mp3", "wav", "aac", "ogg", "flac", "mp4", "webm", "avi", "mov", "gif"],
  // Audio inputs
  mp3: ["wav", "aac", "ogg", "flac"],
  wav: ["mp3", "aac", "ogg", "flac"],
  aac: ["mp3", "wav", "ogg", "flac"],
  ogg: ["mp3", "wav", "aac", "flac"],
  flac: ["mp3", "wav", "aac", "ogg"],
};
