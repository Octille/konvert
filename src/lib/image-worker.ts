import {
  AlphaAction,
  CompressionMethod,
  Density,
  DensityUnit,
  ImageMagick,
  MagickColors,
  MagickFormat,
  initializeImageMagick,
  MagickGeometry,
  type IMagickImage,
  type IMagickImageCollection,
} from "@imagemagick/magick-wasm";

export interface ImageJob {
  wasmUrl: string;
  data: Uint8Array;
  from: string;
  /** "small" picks whichever format suits a compressed copy */
  to: string;
  edit?: ImageEdit;
}

export interface ImageEdit {
  /** Part to keep, as fractions of the upright image */
  crop?: { x: number; y: number; w: number; h: number };
  /** Shrinks to this fraction of the size */
  scale?: number;
  /** Shrinks until the longest side is at most this many pixels */
  longest?: number;
  quality?: number;
  /** Largest acceptable result in bytes */
  target?: number;
}

export type ImageResult =
  | { data: Uint8Array<ArrayBuffer>; to: string; width: number; height: number }
  | { error: string };

type Converted = Exclude<ImageResult, { error: string }>;

const READ: Record<string, MagickFormat> = {
  jpg: MagickFormat.Jpeg,
  png: MagickFormat.Png,
  webp: MagickFormat.WebP,
  avif: MagickFormat.Avif,
  heic: MagickFormat.Heic,
  gif: MagickFormat.Gif,
  tiff: MagickFormat.Tiff,
  bmp: MagickFormat.Bmp,
  ico: MagickFormat.Ico,
  psd: MagickFormat.Psd,
  jxl: MagickFormat.Jxl,
};
const WRITE: Record<string, MagickFormat> = {
  ...READ,
  bmp: MagickFormat.Bmp3, // Newer BMP versions don't open everywhere
  pdf: MagickFormat.Pdf,
};

const A4_HEIGHT_INCHES = 11.69;

const QUALITY: Record<string, number> = { jpg: 92, webp: 90, avif: 65, pdf: 92 };
const NO_TRANSPARENCY = ["jpg", "bmp", "pdf"];

/** Whether every frame or page carries over, rather than just the main image. */
function keepsAllFrames(from: string, to: string): boolean {
  const animated = ["gif", "webp"];
  return (
    (animated.includes(from) && animated.includes(to)) ||
    (from === "tiff" && to === "pdf")
  );
}

function convert({ data, from, to, edit = {} }: ImageJob): Converted {
  const use = (images: IMagickImageCollection) => convertImages(images, from, to, edit);
  // Files are often misnamed (a WebP saved as .jpg), so let the content decide
  // the format first and fall back to the extension.
  try {
    return ImageMagick.readCollection(data, use);
  } catch {
    return ImageMagick.readCollection(data, READ[from], use);
  }
}

function convertImages(
  images: IMagickImageCollection,
  from: string,
  wanted: string,
  edit: ImageEdit
): Converted {
  const to = wanted === "small" ? smallFormat(from, images[0].hasAlpha) : wanted;
  const all = keepsAllFrames(from, to);
  if (all && from !== "tiff" && images.length > 1) images.coalesce();

  // Icons hold several sizes; elsewhere the first frame is the main image
  const main = [...images].reduce((a, b) =>
    from === "ico" && b.width > a.width ? b : a
  );

  const frames = all ? [...images] : [main];
  let size = { width: main.width, height: main.height };
  for (const image of frames) {
    image.autoOrient();
    if (image === main) size = { width: image.width, height: image.height };
    applyEdit(image, edit);
    if (NO_TRANSPARENCY.includes(to)) {
      image.backgroundColor = MagickColors.White;
      image.alpha(AlphaAction.Remove);
    }
    if (to === "ico" && Math.max(image.width, image.height) > 256)
      image.resize(256, 256);
    if (to === "pdf") {
      image.settings.compression = CompressionMethod.JPEG;
      // Resolution tags are often nonsense, so size the page to A4 instead
      const dpi = Math.max(image.width, image.height) / A4_HEIGHT_INCHES;
      image.density = new Density(dpi, dpi, DensityUnit.PixelsPerInch);
    }
    const quality = edit.quality ?? QUALITY[to];
    if (quality) image.quality = quality;
  }

  // The result points into WebAssembly memory, so copy it out
  const copy = (bytes: Uint8Array) => new Uint8Array(bytes);
  const write = () => (all ? images.write(WRITE[to], copy) : main.write(WRITE[to], copy));
  const data = edit.target ? fitInto(edit.target, frames, write) : write();
  return { data, to, ...size };
}

function smallFormat(from: string, transparent: boolean): string {
  if (["jpg", "webp", "avif"].includes(from)) return from;
  // Quality settings barely shrink PNG or GIF, but WebP keeps their transparency and animation
  if (["png", "gif"].includes(from) || transparent) return "webp";
  return "jpg";
}

function applyEdit(image: IMagickImage, { crop, scale, longest }: ImageEdit) {
  if (crop) {
    const { width, height } = image;
    image.crop(
      new MagickGeometry(
        Math.round(crop.x * width),
        Math.round(crop.y * height),
        Math.max(1, Math.round(crop.w * width)),
        Math.max(1, Math.round(crop.h * height))
      )
    );
    image.resetPage();
  }
  const side = Math.max(image.width, image.height);
  shrink(image, Math.min(scale ?? 1, longest ? longest / side : 1));
}

function shrink(image: IMagickImage, factor: number) {
  if (factor >= 1) return;
  const size = new MagickGeometry(
    Math.max(1, Math.round(image.width * factor)),
    Math.max(1, Math.round(image.height * factor))
  );
  size.ignoreAspectRatio = true; // Already worked out, so don't round it again
  image.resize(size);
}

/** Finds the best quality that fits, making the picture smaller only if quality alone won't do it. */
function fitInto(target: number, frames: IMagickImage[], write: () => Uint8Array<ArrayBuffer>) {
  const at = (quality: number) => {
    for (const frame of frames) frame.quality = quality;
    return write();
  };
  for (let attempt = 0; attempt < 8; attempt++) {
    let low = 45;
    let high = 92;
    let best = at(low);
    if (best.length > target) {
      const factor = Math.max(0.3, Math.min(0.9, Math.sqrt(target / best.length)));
      for (const frame of frames) shrink(frame, factor);
      continue;
    }
    while (high - low > 4) {
      const middle = Math.round((low + high) / 2);
      const result = at(middle);
      if (result.length > target) high = middle;
      else {
        low = middle;
        best = result;
      }
    }
    return best;
  }
  return write();
}

self.onmessage = async ({ data: job }: MessageEvent<ImageJob>) => {
  let error = "The image converter couldn't load. Try again.";
  try {
    await initializeImageMagick(new URL(job.wasmUrl));
    error = "Couldn't convert that image. It may be damaged or unsupported.";
    self.postMessage(convert(job) satisfies ImageResult);
  } catch (cause) {
    console.error(cause);
    self.postMessage({ error } satisfies ImageResult);
  }
};
