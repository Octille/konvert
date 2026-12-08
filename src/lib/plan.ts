import { formatSize } from "./files.ts";

export type Goal = { level: "light" | "balanced" | "smallest" } | { target: number };

export interface MediaDetails {
  size: number;
  /** Seconds */
  duration: number;
  width: number;
  height: number;
  fps: number;
  hasVideo: boolean;
  hasAudio: boolean;
}

/** Bits per second for each track, and the length of the picture's short side. */
export interface VideoPlan {
  video: number;
  audio: number;
  shortSide: number;
}

const LEVELS = {
  light: { bitsPerPixel: 0.1, shortSide: 1440, ofSource: 0.8, audio: 160_000, mp3: 192 },
  balanced: { bitsPerPixel: 0.07, shortSide: 1080, ofSource: 0.6, audio: 128_000, mp3: 128 },
  smallest: { bitsPerPixel: 0.05, shortSide: 720, ofSource: 0.35, audio: 96_000, mp3: 64 },
};

const MIN_VIDEO_BITRATE = 100_000;

const limitMessage = (target: number) =>
  `This is too long to fit in ${formatSize(target)} and still be worth watching. Trim it first, or pick a bigger limit.`;

export function planVideo(media: MediaDetails, goal: Goal): VideoPlan {
  const source = (media.size * 8) / media.duration;
  const shortSide = Math.min(media.width, media.height);

  if ("level" in goal) {
    const level = LEVELS[goal.level];
    const output = Math.min(shortSide, level.shortSide);
    const pixels = media.width * media.height * (output / shortSide) ** 2;
    const audio = media.hasAudio ? Math.min(level.audio, source * 0.2) : 0;
    const wanted = pixels * Math.min(media.fps, 60) * level.bitsPerPixel;
    return {
      video: Math.round(Math.max(MIN_VIDEO_BITRATE, Math.min(wanted, source * level.ofSource - audio))),
      audio: Math.round(Math.max(audio, media.hasAudio ? 48_000 : 0)),
      shortSide: output,
    };
  }

  // Leaves a little room for the container and for encoders that overshoot
  const total = (goal.target * 8 * 0.94) / media.duration;
  const audio = !media.hasAudio ? 0 : total < 400_000 ? 48_000 : total < 900_000 ? 64_000 : 96_000;
  const video = total - audio;
  if (video < MIN_VIDEO_BITRATE) throw new Error(limitMessage(goal.target));
  const fits = video > 2_500_000 ? 1080 : video > 1_000_000 ? 720 : video > 450_000 ? 480 : 360;
  return {
    video: Math.round(Math.min(video, source)),
    audio,
    shortSide: Math.min(shortSide, fits),
  };
}

const MP3_BITRATES = [320, 256, 192, 160, 128, 112, 96, 80, 64, 56, 48, 40, 32];

/** MP3 bitrate in kbps. */
export function planAudio(media: Pick<MediaDetails, "size" | "duration">, goal: Goal): number {
  const source = (media.size * 8) / media.duration / 1000;
  if ("level" in goal) {
    const { mp3, ofSource } = LEVELS[goal.level];
    const wanted = Math.min(mp3, source * Math.max(ofSource, 0.5));
    return MP3_BITRATES.find((rate) => rate <= wanted) ?? 32;
  }
  // Cover art and tags take some space too
  const wanted = ((goal.target * 0.97) / media.duration) * (8 / 1000);
  const rate = MP3_BITRATES.find((r) => r <= wanted);
  if (!rate)
    throw new Error(
      `This is too long to fit in ${formatSize(goal.target)}. Trim it first, or pick a bigger limit.`
    );
  return rate;
}
