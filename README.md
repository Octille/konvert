# Konvert

Free, open-source media converter and downloader. File conversions run entirely in your browser using WebAssembly, and downloads run through yt-dlp on your own machine.

## Features

One screen: paste a link to download it, or drop files to convert them. Both work anywhere on the page, and several files can be converted at once.

- **File Converter** — Runs 100% client-side.
  - Images: JPG, PNG, HEIC, WebP, AVIF, GIF, SVG, TIFF, BMP, ICO, PSD and JXL in; JPG, PNG, WebP, AVIF, GIF, TIFF, BMP, ICO and PDF out. GIFs also convert to MP4 and WebM.
  - Video and audio: MP4, WebM, AVI, MOV, MKV, MP3, WAV, AAC, OGG, FLAC, plus video to GIF.
- **Media Downloader** — Save video or audio from YouTube, X, Instagram, TikTok and SoundCloud, plus Spotify tracks, albums and playlists (audio matched from YouTube).

## Tech Stack

- Next.js 15 (App Router)
- FFmpeg.wasm (client-side video and audio conversion)
- ImageMagick WASM (client-side image conversion)
- yt-dlp and FFmpeg (downloads, server-side)
- Tailwind CSS v4
- TypeScript

## Getting Started

You need Node.js 22.18+, Python 3.10+ and FFmpeg (`brew install ffmpeg`) on macOS or Linux.

```bash
git clone https://github.com/Octille/konvert.git
cd konvert
npm install
npm run setup   # installs yt-dlp into .venv
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

If downloads from a site stop working, run `npm run setup` again. Sites change often, and an up-to-date yt-dlp is usually the fix.

### Optional settings

Put these in `.env.local`:

| Variable | Purpose |
|---|---|
| `YTDLP_COOKIES_FROM_BROWSER` | Browser to borrow your login from (`chrome`, `safari`, `firefox`...) for posts that need one. Everyone who can reach the server then downloads as you, so only use it on your own machine. |
| `YTDLP_PATH` | Use a different yt-dlp binary. |

## Hosting

Run it locally, or on a server where you can install Python and FFmpeg. Serverless hosts such as Vercel won't work. There is no login or rate limiting, so don't expose it to the internet as is.

## Privacy

- File conversions happen entirely in your browser using WebAssembly. Files never leave your device.
- Downloads pass through the machine running Konvert and sit in its temp folder. Files over an hour old are removed when the next download starts.
- No analytics, no cookies, no tracking, no accounts.

## Known Limitations

- Spotify audio is DRM-protected, so Konvert finds the same song on YouTube. It checks title, artist and length, but can still pick a different version.
- Spotify only exposes part of long playlists.
- Some Instagram posts need a login. Photo posts aren't supported.
- Multi-video posts and playlists from other sites show the first 10 items.

## Adding More Platforms

Add the site's domain to `src/lib/platforms.ts`. If [yt-dlp supports it](https://github.com/yt-dlp/yt-dlp/blob/master/supportedsites.md), nothing else is needed.

## License

MIT
