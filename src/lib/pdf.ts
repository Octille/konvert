import { degrees, PDFDocument } from "@cantoo/pdf-lib";
import * as pdfjs from "pdfjs-dist";
import type { Output } from "./files";

const bundled = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url);
pdfjs.GlobalWorkerOptions.workerSrc = bundled.href;

export interface OpenPdf {
  name: string;
  bytes: Uint8Array<ArrayBuffer>;
  password?: string;
  view: pdfjs.PDFDocumentProxy;
}

/** A page of the document being put together. */
export interface Page {
  id: string;
  pdf: OpenPdf;
  /** Zero-based position in its own file */
  index: number;
  /** Extra quarter turns, in degrees */
  turn: number;
  keep: boolean;
}

export class NeedsPassword extends Error {
  constructor(readonly wrong: boolean) {
    super(wrong ? "That password didn't work." : "This PDF needs a password.");
  }
}

export async function openPdf(file: File, password?: string): Promise<OpenPdf> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  try {
    // pdf.js takes ownership of what it's given, so hand it a copy
    const view = await pdfjs.getDocument({
      data: bytes.slice(),
      password,
      cMapUrl: "/pdfjs/cmaps/",
      iccUrl: "/pdfjs/iccs/",
      standardFontDataUrl: "/pdfjs/standard_fonts/",
      wasmUrl: "/pdfjs/wasm/",
    }).promise;
    return { name: file.name, bytes, password, view };
  } catch (error) {
    if (error instanceof Error && error.name === "PasswordException")
      throw new NeedsPassword(password !== undefined);
    throw new Error("Couldn't open this PDF. It may be damaged.");
  }
}

const MAX_SIDE = 5000; // Browsers give up on canvases much larger than this

export async function drawPage(page: Page, scale: number): Promise<HTMLCanvasElement> {
  const source = await page.pdf.view.getPage(page.index + 1);
  const rotation = (source.rotate + page.turn) % 360;
  const full = source.getViewport({ scale, rotation });
  const fit = Math.min(1, MAX_SIDE / Math.max(full.width, full.height));
  const viewport = source.getViewport({ scale: scale * fit, rotation });
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  await source.render({ canvas, viewport }).promise;
  source.cleanup();
  return canvas;
}

export async function buildPdf(pages: Page[]): Promise<Blob> {
  const result = await PDFDocument.create();
  const sources = new Map<OpenPdf, PDFDocument>();
  for (const pdf of new Set(pages.map((p) => p.pdf)))
    sources.set(pdf, await PDFDocument.load(pdf.bytes, { password: pdf.password }));

  // Copying a file's pages together shares their fonts and images, keeping the result small
  const copied = new Map<Page, Awaited<ReturnType<PDFDocument["copyPages"]>>[number]>();
  for (const [pdf, source] of sources) {
    const wanted = pages.filter((p) => p.pdf === pdf);
    const copies = await result.copyPages(source, wanted.map((p) => p.index));
    wanted.forEach((page, i) => copied.set(page, copies[i]));
  }
  for (const page of pages) {
    const copy = copied.get(page)!;
    if (page.turn) copy.setRotation(degrees((copy.getRotation().angle + page.turn) % 360));
    result.addPage(copy);
  }
  return new Blob([new Uint8Array(await result.save())], { type: "application/pdf" });
}

const PRINT_SCALE = 200 / 72; // 200 dots per inch

export async function pageToImage(page: Page, to: "jpg" | "png", filename: string): Promise<Output> {
  const canvas = await drawPage(page, PRINT_SCALE);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, to === "jpg" ? "image/jpeg" : "image/png", 0.92)
  );
  if (!blob) throw new Error("This page is too large to turn into an image.");
  return { blob, filename };
}
