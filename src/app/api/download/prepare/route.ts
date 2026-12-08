import { readdir, rename, rm } from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { createJob } from "@/lib/jobs";
import type { PrepareEvent } from "@/lib/media-types";
import { parseMediaUrl, UNSUPPORTED } from "@/lib/platforms";
import { findMatch, getTrack, tagTrack } from "@/lib/spotify";
import { formatArgs, friendlyError, ytdlp } from "@/lib/ytdlp";

/**
 * Downloads to a temp folder, streaming progress as one JSON event per line.
 * The finished file is then served by /api/download/file.
 */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const media = parseMediaUrl(body?.url);
  if (!media) return NextResponse.json({ error: UNSUPPORTED }, { status: 400 });

  const spotify = media.platform === "spotify";
  const format = formatArgs(String(body.format));
  if (!format || (spotify && !["mp3", "m4a"].includes(body.format)))
    return NextResponse.json({ error: "Unknown format" }, { status: 400 });

  const index = Number.isInteger(body.index) && body.index > 0 ? body.index : 1;
  const matchId = /^[\w-]{11}$/.test(body.matchId ?? "") ? body.matchId : null;

  const abort = new AbortController();
  const { signal } = abort;
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: PrepareEvent) => {
        if (!signal.aborted)
          controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
      };
      let dir: string | null = null;

      try {
        const job = await createJob();
        dir = job.dir;
        send({ type: "progress", percent: 0 });

        const track = spotify ? await getTrack(media.url) : null;
        const source = track
          ? `https://www.youtube.com/watch?v=${matchId ?? (await findMatch(track, signal)).id}`
          : media.url;

        const { code, stderr } = await ytdlp(
          [
            ...format,
            "--no-playlist",
            "-I", String(index),
            "--no-mtime",
            "--newline",
            "--progress-delta", "0.3",
            "--progress-template", "download:PROGRESS %(progress._percent_str)s",
            "--progress-template", "postprocess:PROCESSING",
            "-o", path.join(job.work.replaceAll("%", "%%"), "%(title).120B.%(ext)s"),
          ],
          source,
          {
            signal,
            onLine: (line) => {
              const percent = line.match(/^PROGRESS\s+([\d.]+)%/)?.[1];
              if (percent) send({ type: "progress", percent: Number(percent) });
              else if (line.startsWith("PROCESSING")) send({ type: "processing" });
            },
          }
        );
        const [file] = await readdir(job.work);
        if (code !== 0 || !file) throw new Error(friendlyError(stderr));

        const input = path.join(job.work, file);
        if (track) await tagTrack(input, job.out, track, signal);
        else await rename(input, path.join(job.out, file));
        await rm(job.work, { recursive: true, force: true });

        send({ type: "done", id: job.id });
      } catch (error) {
        if (dir) await rm(dir, { recursive: true, force: true }).catch(() => {});
        if (!signal.aborted) {
          console.error("Download error:", error);
          send({
            type: "error",
            error: error instanceof Error ? error.message : "Download failed",
          });
        }
      }
      if (!signal.aborted) controller.close();
    },
    // The browser went away, so stop yt-dlp too
    cancel() {
      abort.abort();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson",
      "Cache-Control": "no-store, no-transform",
    },
  });
}
