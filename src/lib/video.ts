import {
  ALL_FORMATS,
  BlobSource,
  BufferTarget,
  canEncodeAudio,
  Conversion,
  Input,
  MkvOutputFormat,
  MovOutputFormat,
  Mp4OutputFormat,
  Output,
  Quality,
  WebMOutputFormat,
  type ConversionOptions,
} from "mediabunny";
import type { Cut } from "./ffmpeg-args";
import type { MediaDetails, VideoPlan } from "./plan";

// Uses the graphics hardware through the browser, which is many times faster than
// ffmpeg here. Functions return null when the browser can't handle a file, so the
// caller can fall back to ffmpeg.

const open = (file: File) => new Input({ source: new BlobSource(file), formats: ALL_FORMATS });

export async function probe(file: File): Promise<MediaDetails | null> {
  const input = open(file);
  try {
    const video = await input.getPrimaryVideoTrack();
    const audio = await input.getPrimaryAudioTrack();
    return {
      size: file.size,
      duration: await input.computeDuration(),
      width: video ? await video.getDisplayWidth() : 0,
      height: video ? await video.getDisplayHeight() : 0,
      fps: video ? (await video.computePacketStats(100)).averagePacketRate : 0,
      hasVideo: !!video,
      hasAudio: !!audio,
    };
  } catch {
    return null;
  } finally {
    input.dispose();
  }
}

export function compressVideo(
  file: File,
  media: MediaDetails,
  plan: VideoPlan,
  signal: AbortSignal,
  onProgress: (percent: number) => void
): Promise<Blob | null> {
  const side = media.width > media.height ? "height" : "width";
  return run(file, "mp4", signal, onProgress, {
    video: {
      codec: "avc",
      forceTranscode: true,
      quality: new Quality({ bitrate: plan.video }),
      [side]: Math.floor(plan.shortSide / 2) * 2,
    },
    audio: plan.audio
      ? { codec: "aac", forceTranscode: true, quality: new Quality({ bitrate: plan.audio }) }
      : { discard: true },
  });
}

export function trimVideo(
  file: File,
  media: MediaDetails,
  to: string,
  { start, end, mute }: Cut,
  signal: AbortSignal,
  onProgress: (percent: number) => void
): Promise<Blob | null> {
  const whole = start <= 0 && end >= media.duration - 0.05;
  // An exact cut means re-encoding, so stay close to the original's quality
  const bitrate = Math.round(Math.max(1_000_000, ((media.size * 8) / media.duration) * 1.1));
  return run(file, to, signal, onProgress, {
    trim: whole ? undefined : { start, end },
    // Asking for a quality re-encodes the picture, which just removing the sound doesn't need
    video: whole ? undefined : { quality: new Quality({ bitrate }) },
    audio: mute ? { discard: true } : { quality: new Quality({ bitrate: 160_000 }) },
  });
}

const FORMATS = {
  mp4: () => new Mp4OutputFormat(),
  mov: () => new MovOutputFormat(),
  mkv: () => new MkvOutputFormat(),
  webm: () => new WebMOutputFormat(),
};

async function run(
  file: File,
  to: string,
  signal: AbortSignal,
  onProgress: (percent: number) => void,
  options: Pick<ConversionOptions, "trim" | "video" | "audio">
): Promise<Blob | null> {
  if (!(to in FORMATS) || typeof VideoEncoder === "undefined") return null;

  // Firefox can't make AAC sound by itself
  if (!(await canEncodeAudio("aac")))
    (await import("@mediabunny/aac-encoder")).registerAacEncoder();

  const input = open(file);
  let conversion: Conversion | undefined;
  const stop = () => void conversion?.cancel();
  try {
    const format = FORMATS[to as keyof typeof FORMATS]();
    const target = new BufferTarget();
    conversion = await Conversion.init({
      input,
      output: new Output({ format, target }),
      showWarnings: false,
      ...options,
    });

    // It quietly leaves out tracks it can't handle, which would lose the sound or picture
    const lost = conversion.discardedTracks.some(
      ({ track, reason }) =>
        reason !== "discarded_by_user" && (track.isVideoTrack() || track.isAudioTrack())
    );
    if (!conversion.isValid || lost) return null;

    signal.throwIfAborted();
    signal.addEventListener("abort", stop, { once: true });
    onProgress(0);
    conversion.onProgress = (progress) => onProgress(Math.round(progress * 100));
    await conversion.execute();
    return new Blob([target.buffer!], { type: format.mimeType });
  } catch (error) {
    signal.throwIfAborted();
    console.warn("Hardware video failed, using ffmpeg instead:", error);
    return null;
  } finally {
    signal.removeEventListener("abort", stop);
    input.dispose();
  }
}
