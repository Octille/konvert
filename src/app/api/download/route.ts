import { NextResponse } from "next/server";
import { guarded, preflight } from "@/lib/access";
import { parseMediaUrl, UNSUPPORTED } from "@/lib/platforms";
import { getSpotifyInfo } from "@/lib/spotify";
import { getInfo } from "@/lib/ytdlp";

export const OPTIONS = preflight;
export const POST = guarded(async (req) => {
  const body = await req.json().catch(() => null);
  const media = parseMediaUrl(body?.url);
  if (!media) return NextResponse.json({ error: UNSUPPORTED }, { status: 400 });

  try {
    return NextResponse.json(
      media.platform === "spotify"
        ? await getSpotifyInfo(media.url)
        : await getInfo(media.platform, media.url)
    );
  } catch (error) {
    console.error("Download info error:", error);
    const timedOut =
      error instanceof Error && /^(AbortError|TimeoutError)$/.test(error.name);
    return NextResponse.json(
      {
        error: timedOut
          ? "That site took too long to respond. Try again."
          : error instanceof Error
            ? error.message
            : "Couldn't read that link.",
      },
      { status: 502 }
    );
  }
});
