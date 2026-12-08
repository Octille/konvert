import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { PassThrough, Readable } from "node:stream";
import { ZipFile } from "yazl";
import { guarded } from "@/lib/access";
import { finishedFiles } from "@/lib/jobs";

/**
 * Sends a finished download, or with `zip` a whole batch as one file. A plain
 * link can't carry the access key, so the long random id stands in for it.
 */
export const GET = guarded(
  async (req) => {
    const params = new URL(req.url).searchParams;
    const files = await finishedFiles(params.get("id") ?? "");
    if (!files.length)
      return new Response("This download has expired. Please start it again.", { status: 404 });

    const zipName = params.get("zip");
    return zipName === null
      ? send(createReadStream(files[0]), path.basename(files[0]), (await stat(files[0])).size)
      : sendZip(files, `${zipName.slice(0, 100) || "download"}.zip`);
  },
  { needsKey: false }
);

async function sendZip(files: string[], name: string): Promise<Response> {
  const zip = new ZipFile();
  for (const file of files) {
    const { size, mtime } = await stat(file);
    // Media is already compressed, and storing it as is lets the browser show a percentage.
    // Each file is opened only when its turn comes.
    zip.addReadStreamLazy(path.basename(file), { size, mtime, compress: false }, (open) =>
      open(null, createReadStream(file))
    );
  }
  // The callback gets the total size, which yazl's types leave out
  const end = zip.end.bind(zip) as unknown as (options: object, sized: (size: number) => void) => void;
  const size = await new Promise<number>((resolve) => end({}, resolve));
  const output = new PassThrough();
  zip.on("error", (error) => output.destroy(error));
  zip.outputStream.pipe(output);
  return send(output, name, size);
}

function send(stream: Readable, filename: string, size: number): Response {
  const name = encodeURIComponent(filename).replace(
    /['()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
  return new Response(Readable.toWeb(stream) as ReadableStream, {
    headers: {
      "Content-Type": "application/octet-stream",
      ...(size > 0 && { "Content-Length": String(size) }),
      "Content-Disposition": `attachment; filename*=UTF-8''${name}`,
      "Cache-Control": "no-store",
    },
  });
}
