import { formatOf, kindOf } from "./convert";
import { runFFmpeg, probeWithFFmpeg } from "./ffmpeg";
import {
  compressAudioArgs,
  compressVideoArgs,
  convertArgs,
  trimAudioArgs,
  trimVideoArgs,
  type Cut,
} from "./ffmpeg-args";
import { formatSize, Skip, stem, type Output } from "./files";
import type { ImageEdit } from "./image-worker";
import { convertImage, IMAGE_CONVERSIONS } from "./images";
import { planAudio, planVideo, type Goal, type MediaDetails } from "./plan";
import { enqueue } from "./queue";

export type Report = (label: string, percent?: number) => void;

/** One thing to do to one file. */
export type Tool = (file: File, signal: AbortSignal, report: Report) => Promise<Output>;

// Loaded only when a video needs it
const hardware = () => import("./video");

export async function probeMedia(file: File, signal: AbortSignal): Promise<MediaDetails> {
  const details = await (await hardware()).probe(file);
  return details?.duration ? details : probeWithFFmpeg(file, signal);
}

/** For use outside a tool, where ffmpeg has to wait for its turn. */
export async function openMedia(file: File, signal: AbortSignal): Promise<MediaDetails> {
  const details = await (await hardware()).probe(file);
  return details?.duration ? details : enqueue(signal, () => probeWithFFmpeg(file, signal));
}

export const convertTo =
  (to: string): Tool =>
  (file, signal, report) => {
    const from = formatOf(file);
    if (from === to) throw new Skip(`${file.name} is already ${to}`);
    return enqueue(signal, async () => {
      const label = `Converting ${file.name}`;
      report(label);
      const blob = IMAGE_CONVERSIONS[from]?.includes(to)
        ? (await convertImage(file, from, to, signal)).blob
        : await runFFmpeg({
            file,
            to,
            signal,
            args: (input, output) => convertArgs(input, output, to),
            onProgress: (percent) => report(label, percent),
          });
      return { blob, filename: `${stem(file.name)}.${to}` };
    });
  };

export const compressTo =
  (goal: Goal): Tool =>
  (file, signal, report) => {
    if ("target" in goal && file.size <= goal.target)
      throw new Skip(`${file.name} is already under ${formatSize(goal.target)}`);
    return enqueue(signal, async () => {
      const label = `Compressing ${file.name}`;
      report(label);
      const kind = kindOf(formatOf(file));
      const compress = { image: compressImage, audio: compressAudio, video: compressVideo }[kind];
      const { blob, to } = await compress(file, goal, signal, (text, percent) =>
        report(text || label, percent)
      );
      // Never hand back a bigger file
      if (blob.size >= file.size) throw new Skip(`${file.name} is already as small as it gets`);
      if ("target" in goal && blob.size > goal.target)
        throw new Error(
          `The smallest we could make this is ${formatSize(blob.size)}. Try a bigger limit.`
        );
      return { blob, filename: `${stem(file.name)}-small.${to}`, before: file.size };
    });
  };

type Compressed = Promise<{ blob: Blob; to: string }>;

const IMAGE_LEVELS: Record<string, ImageEdit> = {
  light: { quality: 85 },
  balanced: { quality: 74 },
  smallest: { quality: 55, longest: 2560 },
};

function compressImage(file: File, goal: Goal, signal: AbortSignal): Compressed {
  const edit = "target" in goal ? goal : IMAGE_LEVELS[goal.level];
  return convertImage(file, formatOf(file), "small", signal, edit);
}

async function compressAudio(
  file: File,
  goal: Goal,
  signal: AbortSignal,
  report: Report
): Compressed {
  const kbps = planAudio(await probeMedia(file, signal), goal);
  const blob = await runFFmpeg({
    file,
    to: "mp3",
    signal,
    args: (input, output) => compressAudioArgs(input, output, kbps),
    onProgress: (percent) => report("", percent),
  });
  return { blob, to: "mp3" };
}

async function compressVideo(
  file: File,
  goal: Goal,
  signal: AbortSignal,
  report: Report
): Compressed {
  const media = await probeMedia(file, signal);
  if (!media.hasVideo) throw new Error("There's no picture in this file.");
  let plan = planVideo(media, goal);

  for (let attempt = 1; ; attempt++) {
    const label = attempt > 1 ? "Slightly too big, so trying again" : "";
    const onProgress = (percent: number) => report(label, percent);
    const blob =
      (await (await hardware()).compressVideo(file, media, plan, signal, onProgress)) ??
      (await runFFmpeg({
        file,
        to: "mp4",
        signal,
        args: (input, output) => compressVideoArgs(input, output, plan),
        onProgress,
      }));
    if (!("target" in goal) || blob.size <= goal.target || attempt === 3)
      return { blob, to: "mp4" };
    plan = { ...plan, video: Math.round(plan.video * (goal.target / blob.size) * 0.92) };
  }
}

export const trimTo =
  (cut: Cut): Tool =>
  (file, signal, report) =>
    enqueue(signal, async () => {
      const label = `Trimming ${file.name}`;
      const onProgress = (percent: number) => report(label, percent);
      const length = cut.end - cut.start;
      report(label);
      const from = formatOf(file);

      if (kindOf(from) === "audio") {
        const args = (input: string, output: string) => trimAudioArgs(input, output, cut);
        const blob = await runFFmpeg({ file, to: from, signal, length, args, onProgress });
        return { blob, filename: `${stem(file.name)}-clip.${from}` };
      }

      const to = from === "avi" ? "mp4" : from;
      const media = await probeMedia(file, signal);
      const args = (input: string, output: string) => trimVideoArgs(input, output, cut);
      const quick = await (await hardware()).trimVideo(file, media, to, cut, signal, onProgress);
      const whole = cut.start <= 0 && cut.end >= media.duration - 0.1;
      const filename = (ext: string) => `${stem(file.name)}-${whole ? "silent" : "clip"}.${ext}`;
      return quick
        ? { blob: quick, filename: filename(to) }
        : {
            blob: await runFFmpeg({ file, to: "mp4", signal, length, args, onProgress }),
            filename: filename("mp4"),
          };
    });

// Formats we can open but that make no sense to save a resized copy in
const RESIZE_AS: Record<string, string> = { heic: "jpg", psd: "png", jxl: "png", svg: "png", ico: "png" };

export const resizeTo =
  (edit: ImageEdit): Tool =>
  (file, signal, report) =>
    enqueue(signal, async () => {
      report(`Resizing ${file.name}`);
      const from = formatOf(file);
      const { blob, to } = await convertImage(file, from, RESIZE_AS[from] ?? from, signal, edit);
      return { blob, filename: `${stem(file.name)}-resized.${to}` };
    });
