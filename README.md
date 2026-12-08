# Konvert

Free, open-source media converter and downloader. File conversions run entirely in your browser using WebAssembly — no data is uploaded to any server.

## Features

- **File Converter** — Convert between video and audio formats (MP4, WebM, AVI, MOV, MKV, MP3, WAV, AAC, OGG, FLAC, GIF) using FFmpeg.wasm. Runs 100% client-side.
- **Media Downloader** — Extract download links from YouTube. The API route only fetches metadata — your browser downloads directly from the source.

## Tech Stack

- Next.js 15 (App Router)
- FFmpeg.wasm (client-side conversion)
- @distube/ytdl-core (YouTube extraction)
- Tailwind CSS v4
- TypeScript
- Deployed on Vercel (free tier)

## Getting Started

```bash
git clone https://github.com/Octille/konvert.git
cd konvert
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Deploy to Vercel

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/Octille/konvert)

Or manually:

1. Push to GitHub
2. Import the repo on [vercel.com](https://vercel.com)
3. Deploy — no environment variables needed

## Privacy

- File conversions happen entirely in your browser using WebAssembly. Files never leave your device.
- The download API route extracts publicly available URLs only — no video/audio data passes through the server.
- No analytics, no cookies, no tracking, no accounts.

## Known Limitations

- Vercel free tier has a 10-second serverless function timeout, which can be tight for some YouTube extractions
- YouTube occasionally rate-limits requests from cloud provider IPs
- FFmpeg.wasm requires SharedArrayBuffer, which needs specific CORS headers (already configured)

## Adding More Platforms

The downloader is designed to be extensible. To add a new platform:

1. Add a URL detection case in `src/app/api/download/route.ts`
2. Write a handler function that returns the same `VideoInfo` shape
3. The UI handles the rest automatically

## License

MIT
