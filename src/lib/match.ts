export interface Track {
  title: string;
  artists: string[];
  /** Seconds */
  duration: number;
}

export interface Candidate {
  id: string;
  title: string;
  channel: string;
  duration: number;
}

const VARIANTS = [
  "live", "remix", "cover", "karaoke", "instrumental", "acoustic", "sped",
  "slowed", "reverb", "nightcore", "8d", "tribute", "reaction", "mashup",
];

const MAX_DURATION_GAP = 15;

function words(text: string): string[] {
  return (
    text
      .normalize("NFKD")
      .replace(/[\p{M}'’]/gu, "")
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu) ?? []
  );
}

/** Drops "(feat. X)" and "- Remastered 2011", which uploads rarely repeat. */
function coreTitle(title: string): string {
  const core = title
    .replace(/[([](feat|ft|with|from)\b.*?[)\]]/gi, "")
    .replace(/ - .*(remaster|version|edit|mix|from).*$/i, "");
  return words(core).length ? core : title;
}

export function searchQuery(track: Track): string {
  return `${track.artists.slice(0, 2).join(" ")} ${track.title}`;
}

/** Best YouTube result for a track, or null if none is convincingly the same song. */
export function pickMatch(track: Track, candidates: Candidate[]): Candidate | null {
  const wanted = words(coreTitle(track.title));
  const allowed = new Set(words(`${track.title} ${track.artists.join(" ")}`));
  let best: Candidate | null = null;
  let bestScore = -Infinity;

  candidates.forEach((c, rank) => {
    const gap = Math.abs(c.duration - track.duration);
    if (!c.duration || gap > MAX_DURATION_GAP) return;

    const title = new Set(words(c.title));
    const overlap = wanted.filter((w) => title.has(w)).length / wanted.length;
    if (overlap < 0.6) return;

    const channel = words(c.channel).join("");
    const byArtist = track.artists.some((a) => {
      const name = words(a).join("");
      return name !== "" && channel.includes(name);
    });
    const namesArtist = track.artists.some((a) => {
      const name = words(a);
      return name.length > 0 && name.every((w) => title.has(w));
    });
    if (!byArtist && !namesArtist) return;

    const variants = VARIANTS.filter((v) => title.has(v) && !allowed.has(v));
    const score =
      overlap * 10 + (byArtist ? 6 : 0) - gap - variants.length * 12 - rank * 0.5;
    if (score > bestScore) {
      best = c;
      bestScore = score;
    }
  });

  return best;
}
