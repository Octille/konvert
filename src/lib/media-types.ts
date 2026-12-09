export interface Format {
  /** "mp3", "m4a", "best", or a resolution such as "1080" */
  id: string;
  type: "video" | "audio";
  quality: string;
  container: string;
  size: string;
}

export interface MediaItem {
  /** Link to download, which for playlists is the individual track */
  url: string;
  /** Position within a post that holds several videos */
  index?: number;
  /** YouTube video chosen for a Spotify track */
  match?: { id: string; title: string; channel: string };
  title: string;
  author: string;
  thumbnail: string;
  duration: string;
  formats: Format[];
}

export interface MediaInfo {
  platform: string;
  /** Set when the link holds more than one item */
  title?: string;
  note?: string;
  items: MediaItem[];
}

export type PrepareEvent =
  | { type: "progress"; percent: number }
  | { type: "processing" }
  | { type: "done"; id: string }
  /** The file itself follows, filling the rest of the response */
  | { type: "file"; name: string; size: number }
  | { type: "error"; error: string };
