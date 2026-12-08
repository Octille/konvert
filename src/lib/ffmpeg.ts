import { FFmpeg, type FFFSType } from "@ffmpeg/ffmpeg";
import { fetchFile, toBlobURL } from "@ffmpeg/util";
import type { MediaDetails } from "./plan";

let loaded: FFmpeg | null = null;

async function getFFmpeg(): Promise<FFmpeg> {
  if (loaded) return loaded;
  const ffmpeg = new FFmpeg();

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

interface Run {
  file: File;
  /** Extension of the result */
  to: string;
  args: (input: string, output: string) => string[];
  /** Length of the result in seconds, when it differs from the input's */
  length?: number;
  onProgress?: (percent: number) => void;
  signal: AbortSignal;
}

const INPUT_DIR = "/input";

/** Runs ffmpeg on one file. Callers must take turns through the queue. */
export async function runFFmpeg({ file, to, args, length, onProgress, signal }: Run): Promise<Blob> {
  // Fixed names, since ffmpeg would read a file called "-x.mp4" as an option
  const output = `output.${to}`;

  return withInput(file, signal, async (ffmpeg, input) => {
    const report = ({ progress, time }: { progress: number; time: number }) => {
      const done = length ? time / 1e6 / length : progress;
      onProgress?.(Math.min(100, Math.max(0, Math.round(done * 100))));
    };
    ffmpeg.on("progress", report);
    try {
      onProgress?.(0);
      if ((await ffmpeg.exec(args(input, output))) !== 0)
        throw new Error("Couldn't process this file. It may be damaged, or have no sound.");
      const data = (await ffmpeg.readFile(output)) as Uint8Array;
      return new Blob([new Uint8Array(data)], { type: MIME[to] ?? "application/octet-stream" });
    } finally {
      ffmpeg.off("progress", report);
      if (loaded) await ffmpeg.deleteFile(output).catch(() => {});
    }
  });
}

/** Reads a file's details from ffmpeg's log, for formats the browser can't open. */
export function probeWithFFmpeg(file: File, signal: AbortSignal): Promise<MediaDetails> {
  return withInput(file, signal, async (ffmpeg, input) => {
    let log = "";
    const listen = ({ message }: { message: string }) => (log += `${message}\n`);
    ffmpeg.on("log", listen);
    await ffmpeg.exec(["-hide_banner", "-i", input]); // Always "fails", having no output
    ffmpeg.off("log", listen);

    const time = log.match(/Duration: (\d+):(\d+):([\d.]+)/);
    if (!time) throw new Error("Couldn't read this file. It may be damaged.");
    const video = log.match(/Stream.*Video:.*?(\d{2,5})x(\d{2,5})/);
    return {
      size: file.size,
      duration: Number(time[1]) * 3600 + Number(time[2]) * 60 + Number(time[3]),
      width: Number(video?.[1] ?? 0),
      height: Number(video?.[2] ?? 0),
      fps: Number(log.match(/([\d.]+) fps/)?.[1] ?? 30),
      hasVideo: !!video,
      hasAudio: /Stream.*Audio:/.test(log),
    };
  });
}

async function withInput<T>(
  file: File,
  signal: AbortSignal,
  use: (ffmpeg: FFmpeg, input: string) => Promise<T>
): Promise<T> {
  const ffmpeg = await getFFmpeg();
  const stop = () => {
    ffmpeg.terminate();
    loaded = null; // A stopped engine can't be reused
  };
  signal.throwIfAborted();
  signal.addEventListener("abort", stop, { once: true });

  const name = `input.${file.name.split(".").pop()?.toLowerCase()}`;
  let mounted = false;
  try {
    try {
      // Reads the file in place, so large ones aren't copied into memory
      await ffmpeg.createDir(INPUT_DIR).catch(() => {});
      await ffmpeg.mount("WORKERFS" as FFFSType, { blobs: [{ name, data: file }] }, INPUT_DIR);
      mounted = true;
    } catch {
      await ffmpeg.writeFile(name, await fetchFile(file));
    }
    return await use(ffmpeg, mounted ? `${INPUT_DIR}/${name}` : name);
  } catch (error) {
    // Anything but our own message means the engine itself broke, often from running out of memory
    if (!(error instanceof Error && error.message.startsWith("Couldn't")) && !signal.aborted) {
      stop();
      throw new Error("The converter ran out of memory or crashed. Try a smaller file.");
    }
    throw error;
  } finally {
    signal.removeEventListener("abort", stop);
    if (loaded) {
      if (mounted) await ffmpeg.unmount(INPUT_DIR).catch(() => {});
      else await ffmpeg.deleteFile(name).catch(() => {});
    }
  }
}

const MIME: Record<string, string> = {
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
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
