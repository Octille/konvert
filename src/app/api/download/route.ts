import { NextRequest, NextResponse } from "next/server";
import ytdl from "@distube/ytdl-core";

export const maxDuration = 10; // Vercel free tier limit

export async function POST(req: NextRequest) {
  try {
    const { url } = await req.json();

    if (!url || typeof url !== "string") {
      return NextResponse.json({ error: "URL is required" }, { status: 400 });
    }

    // Detect platform and extract info
    if (ytdl.validateURL(url)) {
      return handleYouTube(url);
    }

    return NextResponse.json(
      { error: "Unsupported platform. Currently supported: YouTube" },
      { status: 400 }
    );
  } catch (error) {
    console.error("Download API error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to process URL",
      },
      { status: 500 }
    );
  }
}

async function handleYouTube(url: string) {
  try {
    const info = await ytdl.getInfo(url);

    const videoFormats = ytdl.filterFormats(info.formats, "videoandaudio");
    const audioFormats = ytdl.filterFormats(info.formats, "audioonly");

    const formats = [
      ...videoFormats
        .filter((f) => f.container === "mp4")
        .slice(0, 4)
        .map((f) => ({
          itag: f.itag,
          type: "video" as const,
          quality: f.qualityLabel || "Unknown",
          container: f.container,
          size: f.contentLength
            ? formatBytes(parseInt(f.contentLength))
            : "Unknown",
          url: f.url,
        })),
      ...audioFormats.slice(0, 3).map((f) => ({
        itag: f.itag,
        type: "audio" as const,
        quality: `${f.audioBitrate || "Unknown"}kbps`,
        container: f.container,
        size: f.contentLength
          ? formatBytes(parseInt(f.contentLength))
          : "Unknown",
        url: f.url,
      })),
    ];

    return NextResponse.json({
      platform: "youtube",
      title: info.videoDetails.title,
      thumbnail:
        info.videoDetails.thumbnails[info.videoDetails.thumbnails.length - 1]
          ?.url || "",
      duration: formatDuration(parseInt(info.videoDetails.lengthSeconds)),
      author: info.videoDetails.author.name,
      formats,
    });
  } catch (error) {
    // YouTube often blocks datacenter IPs — give the user a clear message
    const msg =
      error instanceof Error ? error.message : "Failed to fetch video info";

    if (
      msg.includes("Sign in") ||
      msg.includes("bot") ||
      msg.includes("429")
    ) {
      return NextResponse.json(
        {
          error:
            "YouTube is rate-limiting this server. Try again in a few minutes.",
        },
        { status: 429 }
      );
    }

    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) return `${h}:${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  return `${m}:${s.toString().padStart(2, "0")}`;
}
