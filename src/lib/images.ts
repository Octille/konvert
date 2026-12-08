import type { ImageEdit, ImageJob, ImageResult } from "./image-worker";

const OUTPUTS = ["jpg", "png", "webp", "avif", "gif", "tiff", "bmp", "ico", "pdf"];
const INPUTS = [
  "jpg", "png", "heic", "webp", "avif", "gif", "svg", "tiff", "bmp", "ico", "psd", "jxl",
];

export const IMAGE_CONVERSIONS: Record<string, string[]> = Object.fromEntries(
  INPUTS.map((from) => [from, OUTPUTS.filter((to) => to !== from)])
);

const SVG_MIN_SIZE = 2048;

export async function convertImage(
  file: File,
  from: string,
  to: string,
  signal?: AbortSignal,
  edit?: ImageEdit
): Promise<{ blob: Blob; to: string; width: number; height: number }> {
  const source = from === "svg" ? await rasterizeSvg(file) : file;
  // Next gives bundled files a path without a host, which a worker can't resolve
  const wasm = new URL("@imagemagick/magick-wasm/magick.wasm", import.meta.url);
  const job: ImageJob = {
    wasmUrl: new URL(wasm.href, location.origin).href,
    data: new Uint8Array(await source.arrayBuffer()),
    from: from === "svg" ? "png" : from,
    to,
    edit,
  };

  // A fresh worker per image keeps the page responsive and frees its memory after
  const worker = new Worker(new URL("./image-worker.ts", import.meta.url));
  try {
    const result = await new Promise<ImageResult>((resolve, reject) => {
      worker.onmessage = (e: MessageEvent<ImageResult>) => resolve(e.data);
      worker.onerror = () => reject(new Error("The image converter couldn't start."));
      signal?.addEventListener("abort", () => reject(signal.reason), { once: true });
      signal?.throwIfAborted();
      worker.postMessage(job);
    });
    if ("error" in result) throw new Error(result.error);
    const { data, ...details } = result;
    const type =
      { jpg: "image/jpeg", ico: "image/x-icon", pdf: "application/pdf" }[result.to] ??
      `image/${result.to}`;
    return { blob: new Blob([data], { type }), ...details };
  } finally {
    worker.terminate();
  }
}

/** Browsers draw SVGs far more faithfully than ImageMagick, so let this one do it. */
async function rasterizeSvg(file: File): Promise<Blob> {
  const url = URL.createObjectURL(new Blob([file], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode().catch(() => {
      throw new Error("Couldn't read that SVG.");
    });

    // SVGs have no fixed resolution, so enlarge small ones to stay sharp
    const width = img.naturalWidth || SVG_MIN_SIZE;
    const height = img.naturalHeight || SVG_MIN_SIZE;
    const scale = Math.max(1, SVG_MIN_SIZE / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    canvas.getContext("2d")?.drawImage(img, 0, 0, canvas.width, canvas.height);

    return await new Promise((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("That SVG is too large."))))
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}
