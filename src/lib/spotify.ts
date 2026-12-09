import { writeFile } from "node:fs/promises";
import path from "node:path";
import { pickMatch, searchQuery, type Candidate, type Track } from "./match";
import type { MediaInfo, MediaItem } from "./media-types";
import { AUDIO_FORMATS, FFMPEG, formatDuration, friendlyError, run, ytdlp } from "./ytdlp";

// Spotify's own audio is DRM-protected, so only the public track details are
// read from Spotify. The audio comes from the matching YouTube upload.

interface Entity {
  type: string;
  title: string;
  subtitle?: string;
  duration: number;
  artists?: { name: string }[];
  trackList?: {
    uri: string;
    title: string;
    subtitle: string;
    duration: number;
  }[];
  visualIdentity?: { image?: { url: string; maxWidth: number }[] };
}

export interface SpotifyTrack extends Track {
  cover: string;
}

async function getEntity(url: string): Promise<Entity> {
  const found = new URL(url).pathname.match(
    /\/(track|album|playlist)\/([A-Za-z0-9]{22})(?:\/|$)/
  );
  if (!found) throw new Error("Paste a Spotify track, album or playlist link.");

  const res = await fetch(`https://open.spotify.com/embed/${found[1]}/${found[2]}`, {
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const json = (await res.text()).match(
    /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/
  )?.[1];
  const entity = json && JSON.parse(json).props?.pageProps?.state?.data?.entity;
  if (!entity) throw new Error("Couldn't find that on Spotify. Is the link public?");
  return entity;
}

function coverOf(entity: Entity): string {
  const images = entity.visualIdentity?.image ?? [];
  return [...images].sort((a, b) => b.maxWidth - a.maxWidth)[0]?.url ?? "";
}

export async function getTrack(url: string): Promise<SpotifyTrack> {
  const entity = await getEntity(url);
  if (entity.type !== "track") throw new Error("That isn't a Spotify track link.");
  return {
    title: entity.title,
    artists: (entity.artists ?? []).map((a) => a.name),
    duration: entity.duration / 1000,
    cover: coverOf(entity),
  };
}

export async function findMatch(track: Track, signal?: AbortSignal): Promise<Candidate> {
  const { stdout, stderr } = await ytdlp(
    ["--flat-playlist", "-J"],
    `ytsearch10:${searchQuery(track)}`,
    { signal }
  );
  if (!stdout.trim()) throw new Error(friendlyError(stderr));
  const match = pickMatch(
    track,
    (JSON.parse(stdout)?.entries ?? []).map((e: Partial<Candidate>) => ({
      id: e.id ?? "",
      title: e.title ?? "",
      channel: e.channel ?? "",
      duration: e.duration ?? 0,
    }))
  );
  if (!match)
    throw new Error(`Couldn't find a confident YouTube match for "${track.title}".`);
  return match;
}

export async function getSpotifyInfo(url: string): Promise<MediaInfo> {
  const entity = await getEntity(url);

  if (entity.type === "track") {
    const track = await getTrack(url);
    const { id, title, channel } = await findMatch(track, AbortSignal.timeout(60_000));
    const item: MediaItem = {
      url,
      match: { id, title, channel },
      title: track.title,
      author: track.artists.join(", "),
      thumbnail: track.cover,
      duration: formatDuration(track.duration),
      formats: AUDIO_FORMATS,
    };
    return { platform: "spotify", items: [item] };
  }

  const tracks = (entity.trackList ?? []).filter((t) => t.uri.startsWith("spotify:track:"));
  if (!tracks.length) throw new Error("There are no tracks in that link.");
  return {
    platform: "spotify",
    title: entity.title,
    note:
      "Each track is matched on YouTube when you download it." +
      (entity.type === "playlist" ? " Long playlists may be cut short by Spotify." : ""),
    items: tracks.map((t) => ({
      url: `https://open.spotify.com/track/${t.uri.split(":")[2]}`,
      title: t.title,
      author: t.subtitle.replace(/ /g, " "),
      thumbnail: "",
      duration: formatDuration(t.duration / 1000),
      formats: AUDIO_FORMATS,
    })),
  };
}

/** Copies the audio into `outDir`, named and tagged with the Spotify details. */
export async function tagTrack(
  input: string,
  outDir: string,
  track: SpotifyTrack,
  signal: AbortSignal
) {
  const name = `${track.artists.join(", ")} - ${track.title}`
    .replace(/[/\\:*?"<>|\x00-\x1f]/g, "_")
    .slice(0, 80);
  const output = path.join(outDir, `${name}${path.extname(input)}`);

  let cover: string | null = null;
  if (track.cover) {
    const res = await fetch(track.cover, { signal }).catch(() => null);
    if (res?.ok) {
      cover = `${input}.jpg`;
      await writeFile(cover, Buffer.from(await res.arrayBuffer()));
    }
  }

  const { code, stderr } = await run(
    FFMPEG,
    [
      "-v", "error", "-i", input,
      ...(cover
        ? ["-i", cover, "-map", "0:a", "-map", "1:v", "-disposition:v", "attached_pic"]
        : ["-map", "0:a"]),
      "-c", "copy",
      "-map_metadata", "-1",
      "-metadata", `title=${track.title}`,
      "-metadata", `artist=${track.artists.join(", ")}`,
      output,
    ],
    { signal }
  );
  if (code !== 0) throw new Error(`Couldn't tag the track: ${stderr.slice(0, 200)}`);
}
