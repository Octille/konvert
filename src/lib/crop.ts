/** A part of an image, as fractions of its width and height. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type Corner = "nw" | "ne" | "sw" | "se";

const MIN = 0.03;
const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));

export function moveRect(r: Rect, dx: number, dy: number): Rect {
  return { ...r, x: clamp(r.x + dx, 0, 1 - r.w), y: clamp(r.y + dy, 0, 1 - r.h) };
}

/** Drags one corner while the opposite one stays put. `ratio` is w/h in fractions, or 0 for free. */
export function resizeRect(r: Rect, corner: Corner, dx: number, dy: number, ratio: number): Rect {
  const west = corner.endsWith("w");
  const north = corner.startsWith("n");
  const maxW = west ? r.x + r.w : 1 - r.x;
  const maxH = north ? r.y + r.h : 1 - r.y;

  let w = clamp(r.w + (west ? -dx : dx), MIN, maxW);
  let h = clamp(r.h + (north ? -dy : dy), MIN, maxH);
  if (ratio) {
    w = Math.min(Math.max(w, h * ratio), maxW, maxH * ratio);
    h = w / ratio;
  }
  return { x: west ? r.x + r.w - w : r.x, y: north ? r.y + r.h - h : r.y, w, h };
}

/** The largest centred box of a shape. */
export function centredRect(ratio: number): Rect {
  if (!ratio) return { x: 0.1, y: 0.1, w: 0.8, h: 0.8 };
  const w = Math.min(1, ratio);
  const h = w / ratio;
  return { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
}
