import type { Output } from "./files";
import type { MediaItem, PrepareEvent } from "./media-types";
import { callServer, SERVER } from "./server";

/** Either an address to fetch the file from, or the file itself. */
export type Finished = { href: string } | Output;

const NEWLINE = 10;

/** Has the server fetch the media, reporting progress. */
export async function prepare(
  item: MediaItem,
  format: string,
  signal: AbortSignal,
  onEvent: (event: { type: "progress"; percent: number } | { type: "processing" }) => void,
  /** Collects this item with others, to be fetched together from `batchAddress` */
  batch?: { batch: string; position: number }
): Promise<Finished> {
  const res = await callServer(
    "/api/download/prepare",
    { url: item.url, index: item.index, matchId: item.match?.id, format, ...batch },
    signal
  );
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let pending = new Uint8Array();

  for (;;) {
    const { done, value } = await reader.read();
    if (done) throw new Error("The download was interrupted.");
    const joined = new Uint8Array(pending.length + value.length);
    joined.set(pending);
    joined.set(value, pending.length);
    pending = joined;

    for (let end; (end = pending.indexOf(NEWLINE)) !== -1; ) {
      const event: PrepareEvent = JSON.parse(decoder.decode(pending.subarray(0, end)));
      pending = pending.slice(end + 1);
      if (event.type === "error") throw new Error(event.error);
      if (event.type === "done") return { href: `${SERVER}/api/download/file?id=${event.id}` };
      if (event.type === "file") return receive(reader, pending, event);
      onEvent(event);
    }
  }
}

async function receive(
  reader: ReadableStreamDefaultReader<Uint8Array<ArrayBuffer>>,
  first: Uint8Array<ArrayBuffer>,
  { name, size }: { name: string; size: number }
): Promise<Output> {
  const parts = [first];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
  }
  const blob = new Blob(parts, { type: "application/octet-stream" });
  if (blob.size !== size) throw new Error("The download was cut short. Please try again.");
  return { blob, filename: name };
}

export function batchAddress(batch: string, name: string): string {
  return `${SERVER}/api/download/file?${new URLSearchParams({ id: batch, zip: name })}`;
}
