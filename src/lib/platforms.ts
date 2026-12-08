const HOSTS: Record<string, string[]> = {
  youtube: ["youtube.com", "youtu.be"],
  x: ["x.com", "twitter.com"],
  instagram: ["instagram.com"],
  tiktok: ["tiktok.com"],
  soundcloud: ["soundcloud.com"],
  spotify: ["open.spotify.com"],
};

/**
 * Only known hosts are accepted. yt-dlp will fetch almost any URL it is given,
 * so without this the API could be used to reach other machines on the network.
 */
export function parseMediaUrl(input: unknown) {
  if (typeof input !== "string" || !URL.canParse(input)) return null;
  const url = new URL(input);
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.port || url.username || url.password) return null;
  url.protocol = "https:";

  for (const [platform, hosts] of Object.entries(HOSTS)) {
    if (hosts.some((h) => url.hostname === h || url.hostname.endsWith(`.${h}`)))
      return { platform, url: url.href };
  }
  return null;
}

export const SITE_NAMES: Record<string, string> = {
  youtube: "YouTube",
  x: "X",
  instagram: "Instagram",
  tiktok: "TikTok",
  soundcloud: "SoundCloud",
  spotify: "Spotify",
};

/** Finds a supported link in pasted text, which may include a caption or lack "https://". */
export function findMediaUrl(text: string): string | null {
  const link = text.match(/https?:\/\/\S+/)?.[0] ?? `https://${text.trim()}`;
  return parseMediaUrl(link)?.url ?? null;
}

export const UNSUPPORTED =
  "That link isn't supported. Use one from YouTube, X, Instagram, TikTok, Spotify or SoundCloud.";
