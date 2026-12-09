import { createReadStream } from "node:fs";
import { readdir, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { guarded, preflight } from "@/lib/access";
import { addToBatch, createJob, isJobId } from "@/lib/jobs";
import type { PrepareEvent } from "@/lib/media-types";
import { parseMediaUrl, UNSUPPORTED } from "@/lib/platforms";
import { findMatch, getTrack, tagTrack } from "@/lib/spotify";
import { formatArgs, friendlyError, ON_VERCEL, ytdlp } from "@/lib/ytdlp";

export const maxDuration = 300;
export const OPTIONS = preflight;

/**
 * Downloads to a temp folder, streaming progress as one JSON event per line.
 * The finished file is then served by /api/download/file, or on Vercel sent
 * straight after the events.
 */
export const POST = guarded(async (req) => {
  const body = await req.json().catch(() => null);
  const media = parseMediaUrl(body?.url);
  if (!media) return NextResponse.json({ error: UNSUPPORTED }, { status: 400 });

  const spotify = media.platform === "spotify";
  const format = formatArgs(String(body.format));
  if (!format || (spotify && !["mp3", "m4a"].includes(body.format)))
    return NextResponse.json({ error: "Unknown format" }, { status: 400 });

  const index = Number.isInteger(body.index) && body.index > 0 ? body.index : 1;
  const matchId = /^[\w-]{11}$/.test(body.matchId ?? "") ? body.matchId : null;

  // Items of a "download all" collect in one folder, to be sent as one zip
  const batch = isJobId(body.batch) ? body.batch : null;
  const position = Number.isInteger(body.position) ? body.position : 0;

  const abort = new AbortController();
  const { signal } = abort;
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const writer = writable.getWriter();
  // The browser went away, so stop yt-dlp too
  writer.closed.catch(() => abort.abort());

  const encoder = new TextEncoder();
  const send = (event: PrepareEvent) =>
    writer.write(encoder.encode(JSON.stringify(event) + "\n")).catch(() => {});

  const download = async () => {
    let dir: string | null = null;
    // Vercel cuts requests off at 300 seconds without a word, so stop a little sooner
    let late = false;
    const timer = ON_VERCEL && setTimeout(() => {
      late = true;
      abort.abort();
    }, 270_000);

    try {
      const job = await createJob();
      dir = job.dir;
      void send({ type: "progress", percent: 0 });

      const track = spotify ? await getTrack(media.url) : null;
      const source = track
        ? `https://www.youtube.com/watch?v=${matchId ?? (await findMatch(track, signal)).id}`
        : media.url;

      let tooBig = false;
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
          // Joining picture and sound briefly needs twice the space
          ...(ON_VERCEL ? ["--max-filesize", "220M"] : []),
          "-o", path.join(job.work.replaceAll("%", "%%"), "%(title).120B.%(ext)s"),
        ],
        source,
        {
          signal,
          onLine: (line) => {
            const percent = line.match(/^PROGRESS\s+([\d.]+)%/)?.[1];
            if (percent) void send({ type: "progress", percent: Number(percent) });
            else if (line.startsWith("PROCESSING")) void send({ type: "processing" });
            else if (line.includes("larger than max-filesize")) tooBig = true;
          },
        }
      );
      if (tooBig) throw new Error("That's too big for the hosted site. Pick a lower quality.");
      const [file] = await readdir(job.work);
      if (code !== 0 || !file) throw new Error(friendlyError(stderr));

      const input = path.join(job.work, file);
      if (track) await tagTrack(input, job.out, track, signal);
      else await rename(input, path.join(job.out, file));
      await rm(job.work, { recursive: true, force: true });

      if (ON_VERCEL) {
        // A later request may reach another machine, so send the file now
        clearTimeout(timer || undefined);
        const [name] = await readdir(job.out);
        const finished = path.join(job.out, name);
        await send({ type: "file", name, size: (await stat(finished)).size });
        for await (const chunk of createReadStream(finished)) await writer.write(chunk);
        await rm(job.dir, { recursive: true, force: true });
      } else {
        if (batch) await addToBatch(job, batch, position);
        void send({ type: "done", id: batch ?? job.id });
      }
    } catch (error) {
      if (dir) await rm(dir, { recursive: true, force: true }).catch(() => {});
      if (late) void send({ type: "error", error: "That took too long for the hosted site. Pick a lower quality." });
      else if (!signal.aborted) {
        console.error("Download error:", error);
        void send({
          type: "error",
          error: error instanceof Error ? error.message : "Download failed",
        });
      }
    } finally {
      clearTimeout(timer || undefined);
      await writer.close().catch(() => {});
    }
  };
  void download();

  return new Response(readable, {
    headers: {
      "Content-Type": "application/octet-stream",
      "Cache-Control": "no-store, no-transform",
    },
  });
});
