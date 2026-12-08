import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { NextRequest } from "next/server";
import { finishedFile } from "@/lib/jobs";

export async function GET(req: NextRequest) {
  const file = await finishedFile(req.nextUrl.searchParams.get("id") ?? "");
  if (!file)
    return new Response("This download has expired. Please start it again.", {
      status: 404,
    });

  const name = encodeURIComponent(path.basename(file)).replace(
    /['()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
  return new Response(Readable.toWeb(createReadStream(file)) as ReadableStream, {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Length": String((await stat(file)).size),
      "Content-Disposition": `attachment; filename*=UTF-8''${name}`,
      "Cache-Control": "no-store",
    },
  });
}
