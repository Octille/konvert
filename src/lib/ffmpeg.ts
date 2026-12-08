import { FFmpeg } from "@ffmpeg/ffmpeg";
import { fetchFile, toBlobURL } from "@ffmpeg/util";

let ffmpeg: FFmpeg | null = null;

export async function getFFmpeg(
  onProgress?: (progress: number) => void
): Promise<FFmpeg> {
  if (ffmpeg) return ffmpeg;

  ffmpeg = new FFmpeg();

  if (onProgress) {
    ffmpeg.on("progress", ({ progress }) => {
      onProgress(Math.round(progress * 100));
    });
  }

  const baseURL = "https://unpkg.com/@ffmpeg/core@0.12.6/dist/esm";

  await ffmpeg.load({
    coreURL: await toBlobURL(`${baseURL}/ffmpeg-core.js`, "text/javascript"),
    wasmURL: await toBlobURL(`${baseURL}/ffmpeg-core.wasm`, "application/wasm"),
  });

  return ffmpeg;
}

export interface ConversionOptions {
  inputFile: File;
  outputFormat: string;
  onProgress?: (progress: number) => void;
}

export async function convertFile({
  inputFile,
  outputFormat,
  onProgress,
}: ConversionOptions): Promise<{ blob: Blob; filename: string }> {
  const ff = await getFFmpeg(onProgress);

  const inputName = `input_${Date.now()}.${getExtension(inputFile.name)}`;
  const baseName = inputFile.name.replace(/\.[^/.]+$/, "");
  const outputName = `${baseName}.${outputFormat}`;

  // Write input file to FFmpeg virtual filesystem
  await ff.writeFile(inputName, await fetchFile(inputFile));

  // Build FFmpeg command based on conversion type
  const args = buildArgs(inputName, outputName, outputFormat);
  await ff.exec(args);

  // Read output
  const data = await ff.readFile(outputName);

  // Cleanup
  await ff.deleteFile(inputName);
  await ff.deleteFile(outputName);

  const blob = new Blob([new Uint8Array(data as Uint8Array)], { type: getMimeType(outputFormat) });
  return { blob, filename: outputName };
}

function getExtension(filename: string): string {
  return filename.split(".").pop()?.toLowerCase() || "";
}

function buildArgs(input: string, output: string, format: string): string[] {
  const base = ["-i", input];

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

export const SUPPORTED_CONVERSIONS: Record<string, string[]> = {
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
