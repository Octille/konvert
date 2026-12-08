import type { MediaItem, PrepareEvent } from "./media-types";
import { callServer, SERVER } from "./server";

/** Has the server fetch the file, reporting progress, and returns its download address. */
export async function prepare(
  item: MediaItem,
  format: string,
  signal: AbortSignal,
  onEvent: (event: PrepareEvent) => void,
  /** Collects this item with others, to be fetched together from `batchAddress` */
  batch?: { batch: string; position: number }
): Promise<string> {
  const res = await callServer(
    "/api/download/prepare",
    { url: item.url, index: item.index, matchId: item.match?.id, format, ...batch },
    signal
  );
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let pending = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) throw new Error("The download was interrupted.");
    const lines = (pending + decoder.decode(value, { stream: true })).split("\n");
    pending = lines.pop() ?? "";
    for (const line of lines) {
      const event: PrepareEvent = JSON.parse(line);
      if (event.type === "error") throw new Error(event.error);
      if (event.type === "done") return `${SERVER}/api/download/file?id=${event.id}`;
      onEvent(event);
    }
  }
}

export function batchAddress(batch: string, name: string): string {
  return `${SERVER}/api/download/file?${new URLSearchParams({ id: batch, zip: name })}`;
}
