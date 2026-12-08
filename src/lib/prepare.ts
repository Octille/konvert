import type { MediaItem, PrepareEvent } from "./media-types";

/** Has the server fetch the file, reporting progress, and returns its download address. */
export async function prepare(
  item: MediaItem,
  format: string,
  signal: AbortSignal,
  onEvent: (event: PrepareEvent) => void
): Promise<string> {
  const res = await fetch("/api/download/prepare", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url: item.url, index: item.index, matchId: item.match?.id, format }),
    signal,
  });
  if (!res.ok || !res.body)
    throw new Error((await res.json().catch(() => null))?.error || "The download failed.");

  const reader = res.body.getReader();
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
      if (event.type === "done") return `/api/download/file?id=${event.id}`;
      onEvent(event);
    }
  }
}
