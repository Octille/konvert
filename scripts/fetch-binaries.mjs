// Vercel has no yt-dlp or ffmpeg, so its builds bring their own. Does nothing elsewhere.
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";

const YTDLP = "https://github.com/yt-dlp/yt-dlp/releases/latest/download";
const FFMPEG = "https://github.com/eugeneware/ffmpeg-static/releases/download/b6.1.1";

async function get(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

async function install(name, url, sha256) {
  const data = await get(url);
  if (createHash("sha256").update(data).digest("hex") !== sha256)
    throw new Error(`${name} doesn't match its published checksum`);
  writeFileSync(`bin/${name}`, url.endsWith(".gz") ? gunzipSync(data) : data, { mode: 0o755 });
}

if (process.env.VERCEL) {
  mkdirSync("bin", { recursive: true });
  // Always the newest, since sites change often. Redeploying is how to update it.
  const sums = (await get(`${YTDLP}/SHA2-256SUMS`)).toString();
  const ytdlpSum = sums.match(/^([0-9a-f]{64})\s+yt-dlp_linux$/m)?.[1];
  await Promise.all([
    install("yt-dlp", `${YTDLP}/yt-dlp_linux`, ytdlpSum),
    install("ffmpeg", `${FFMPEG}/ffmpeg-linux-x64.gz`, "bfe8a8fc511530457b528c48d77b5737527b504a3797a9bc4866aeca69c2dffa"),
    install("ffprobe", `${FFMPEG}/ffprobe-linux-x64.gz`, "25d9b6ccb05e3d9de9e04e31e2506d8dd7f9f0418981965ac6df12e8d3afd067"),
  ]);
  console.log("Added yt-dlp and ffmpeg");
}
