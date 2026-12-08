import type { VideoPlan } from "./plan.ts";

const even = "scale=trunc(iw/2)*2:trunc(ih/2)*2";

export function convertArgs(input: string, output: string, format: string): string[] {
  const base = ["-i", input];

  // GIFs can have odd dimensions and full-range colour, which most players reject
  if (input.endsWith(".gif")) base.push("-vf", even, "-pix_fmt", "yuv420p");

  switch (format) {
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
    case "mp4":
      return [...base, "-c:v", "libx264", "-c:a", "aac", "-preset", "fast", output];
    case "webm":
      return [...base, "-c:v", "libvpx", "-c:a", "libvorbis", "-b:v", "1M", output];
    case "avi":
      return [...base, "-c:v", "mpeg4", "-c:a", "mp3", output];
    case "gif":
      return [...base, "-vf", "fps=15,scale=480:-1:flags=lanczos", "-loop", "0", output];
    default: // mov and mkv
      return [...base, "-c:v", "libx264", "-c:a", "aac", output];
  }
}

export function compressAudioArgs(input: string, output: string, kbps: number): string[] {
  // One channel sounds better than two starved ones at low bitrates
  const mono = kbps <= 64 ? ["-ac", "1"] : [];
  return ["-i", input, "-vn", "-c:a", "libmp3lame", "-b:a", `${kbps}k`, "-ar", "44100", ...mono, output];
}

export function compressVideoArgs(input: string, output: string, plan: VideoPlan): string[] {
  const { video, audio, shortSide: s } = plan;
  return [
    "-i", input,
    "-vf", `scale='if(gt(iw,ih),-2,${s})':'if(gt(iw,ih),${s},-2)'`,
    "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p",
    "-b:v", String(video), "-maxrate", String(Math.round(video * 1.2)), "-bufsize", String(video * 2),
    ...(audio ? ["-c:a", "aac", "-b:a", String(audio)] : ["-an"]),
    output,
  ];
}

export interface Cut {
  start: number;
  end: number;
  mute: boolean;
}

export function trimAudioArgs(input: string, output: string, { start, end }: Cut): string[] {
  // Compressed sound can be cut without re-encoding, so nothing is lost
  const codec = /\.(wav|flac)$/.test(input) ? [] : ["-c", "copy"];
  return ["-ss", String(start), "-i", input, "-t", String(end - start), "-vn", ...codec, output];
}

export function trimVideoArgs(input: string, output: string, { start, end, mute }: Cut): string[] {
  return [
    "-ss", String(start), "-i", input, "-t", String(end - start),
    "-vf", even, "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
    ...(mute ? ["-an"] : ["-c:a", "aac", "-b:a", "160k"]),
    output,
  ];
}
