"use client";

import { useEffect, useRef, useState } from "react";
import { formatOf, kindOfFile } from "@/lib/convert";
import { formatSize } from "@/lib/files";
import { convertImage } from "@/lib/images";

export interface ImagePreview {
  url: string;
  width: number;
  height: number;
}

/** Shows any image we can open, converting the ones browsers can't display, such as HEIC. */
export function useImagePreview(file: File | null): ImagePreview | null {
  const [preview, setPreview] = useState<ImagePreview | null>(null);

  useEffect(() => {
    if (!file) return;
    const controller = new AbortController();
    const urls: string[] = [];
    const load = async (blob: Blob) => {
      const url = URL.createObjectURL(blob);
      urls.push(url);
      const image = new Image();
      image.src = url;
      await image.decode();
      return { url, width: image.naturalWidth, height: image.naturalHeight };
    };

    (async () => {
      let result: ImagePreview;
      try {
        result = await load(file);
      } catch {
        const from = formatOf(file);
        const small = await convertImage(file, from, "jpg", controller.signal, { longest: 1200 });
        result = { ...(await load(small.blob)), width: small.width, height: small.height };
      }
      if (!controller.signal.aborted) setPreview(result);
    })().catch(() => {}); // Nothing to show; converting it will explain why

    return () => {
      controller.abort();
      urls.forEach((url) => URL.revokeObjectURL(url));
      setPreview(null);
    };
  }, [file]);

  return preview;
}

export function useObjectUrl(file: File | null): string {
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (!file) return;
    const created = URL.createObjectURL(file);
    setUrl(created);
    return () => URL.revokeObjectURL(created);
  }, [file]);
  return url;
}

export function Source({ files, preview }: { files: File[]; preview: boolean }) {
  if (files.length === 1)
    return (
      <>
        {preview && <Preview file={files[0]} />}
        <p className="text-dim">
          {formatOf(files[0])}, {formatSize(files[0].size)}
        </p>
      </>
    );
  return (
    <ul className="max-h-64 overflow-y-auto" tabIndex={0} aria-label="Files in this batch">
      {files.map((f, i) => (
        <li key={i} className="flex justify-between gap-4">
          <span className="truncate">{f.name}</span>
          <span className="text-dim whitespace-nowrap">{formatSize(f.size)}</span>
        </li>
      ))}
    </ul>
  );
}

function Preview({ file }: { file: File }) {
  switch (kindOfFile(file)) {
    case "image":
      return <ImageThumb file={file} />;
    case "video":
      return <VideoThumb file={file} />;
    case "audio":
      return <Waveform file={file} />;
    default:
      return null;
  }
}

function ImageThumb({ file }: { file: File }) {
  const preview = useImagePreview(file);
  return preview && <img src={preview.url} alt="" className="preview" />;
}

function VideoThumb({ file }: { file: File }) {
  const url = useObjectUrl(file);
  const [failed, setFailed] = useState(false);
  if (!url || failed) return null;
  return (
    // Starting a moment in avoids the black first frame many videos have
    <video
      src={`${url}#t=0.5`}
      muted
      playsInline
      preload="metadata"
      onError={() => setFailed(true)}
      className="preview"
    />
  );
}

const BARS = 48;
const MAX_WAVEFORM_BYTES = 40e6; // The whole song is unpacked into memory to draw this

function Waveform({ file }: { file: File }) {
  const [peaks, setPeaks] = useState<number[]>([]);
  useEffect(() => {
    if (file.size > MAX_WAVEFORM_BYTES) return;
    let gone = false;
    (async () => {
      const context = new OfflineAudioContext(1, 1, 8000); // A low rate keeps the unpacked song small
      const samples = (await context.decodeAudioData(await file.arrayBuffer())).getChannelData(0);
      const step = Math.max(1, Math.floor(samples.length / BARS));
      const levels = Array.from({ length: BARS }, (_, bar) => {
        let peak = 0;
        for (let i = bar * step; i < (bar + 1) * step; i += 4) peak = Math.max(peak, Math.abs(samples[i] ?? 0));
        return peak;
      });
      const loudest = Math.max(...levels) || 1;
      if (!gone) setPeaks(levels.map((l) => l / loudest));
    })().catch(() => {});
    return () => {
      gone = true;
    };
  }, [file]);

  if (!peaks.length) return null;
  return (
    <div aria-hidden className="flex items-center gap-[2px] h-16 mb-3">
      {peaks.map((peak, i) => (
        <div key={i} className="flex-1 bg-dim" style={{ height: `${Math.max(4, peak * 100)}%` }} />
      ))}
    </div>
  );
}

/** A player that steps aside if the browser can't play the file. */
export function Player({
  file,
  audio,
  onReady,
  player,
}: {
  file: File;
  audio: boolean;
  onReady: (playable: boolean) => void;
  player: React.RefObject<HTMLMediaElement | null>;
}) {
  const url = useObjectUrl(file);
  const ready = useRef(onReady);
  ready.current = onReady;
  if (!url) return null;
  const props = {
    src: url,
    controls: true,
    preload: "metadata",
    onLoadedMetadata: () => ready.current(true),
    onError: () => ready.current(false),
  };
  return audio ? (
    <audio {...props} ref={player as React.RefObject<HTMLAudioElement>} className="w-full" />
  ) : (
    <video
      {...props}
      ref={player as React.RefObject<HTMLVideoElement>}
      playsInline
      className="max-h-80 max-w-full rounded-md"
    />
  );
}
