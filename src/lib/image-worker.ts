import {
  AlphaAction,
  CompressionMethod,
  Density,
  DensityUnit,
  ImageMagick,
  MagickColors,
  MagickFormat,
  initializeImageMagick,
  type IMagickImageCollection,
} from "@imagemagick/magick-wasm";

export interface ImageJob {
  wasmUrl: string;
  data: Uint8Array;
  from: string;
  to: string;
}

export type ImageResult = { data: Uint8Array<ArrayBuffer> } | { error: string };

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

function convert({ data, from, to }: ImageJob): Uint8Array<ArrayBuffer> {
  const use = (images: IMagickImageCollection) => convertImages(images, from, to);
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
  to: string
): Uint8Array<ArrayBuffer> {
  const all = keepsAllFrames(from, to);
  if (all && from !== "tiff" && images.length > 1) images.coalesce();

  // Icons hold several sizes; elsewhere the first frame is the main image
  const main = [...images].reduce((a, b) =>
    from === "ico" && b.width > a.width ? b : a
  );

  for (const image of all ? images : [main]) {
    image.autoOrient();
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
    if (QUALITY[to]) image.quality = QUALITY[to];
  }

  // The result points into WebAssembly memory, so copy it out
  const copy = (bytes: Uint8Array) => new Uint8Array(bytes);
  return all ? images.write(WRITE[to], copy) : main.write(WRITE[to], copy);
}

self.onmessage = async ({ data: job }: MessageEvent<ImageJob>) => {
  let error = "The image converter couldn't load. Try again.";
  try {
    await initializeImageMagick(new URL(job.wasmUrl));
    error = "Couldn't convert that image. It may be damaged or unsupported.";
    self.postMessage({ data: convert(job) } satisfies ImageResult);
  } catch (cause) {
    console.error(cause);
    self.postMessage({ error } satisfies ImageResult);
  }
};
