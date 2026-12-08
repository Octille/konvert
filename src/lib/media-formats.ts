export const MEDIA_CONVERSIONS: Record<string, string[]> = {
  // Video inputs
  mp4: ["mp3", "wav", "aac", "ogg", "flac", "webm", "avi", "mov", "mkv", "gif"],
  webm: ["mp3", "wav", "aac", "ogg", "flac", "mp4", "avi", "mov", "mkv", "gif"],
  avi: ["mp3", "wav", "aac", "ogg", "flac", "mp4", "webm", "mov", "mkv", "gif"],
  mov: ["mp3", "wav", "aac", "ogg", "flac", "mp4", "webm", "avi", "mkv", "gif"],
  mkv: ["mp3", "wav", "aac", "ogg", "flac", "mp4", "webm", "avi", "mov", "gif"],
  // Audio inputs
  mp3: ["wav", "aac", "ogg", "flac"],
  wav: ["mp3", "aac", "ogg", "flac"],
  aac: ["mp3", "wav", "ogg", "flac"],
  m4a: ["mp3", "wav", "aac", "ogg", "flac"],
  ogg: ["mp3", "wav", "aac", "flac"],
  flac: ["mp3", "wav", "aac", "ogg"],
};
