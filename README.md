<p align="center">
  <img src="docs/logo.png" alt="Konvert" width="312">
</p>

<p align="center">
  Download links. Convert, compress, trim and edit files.<br>
  One page, no ads, no accounts.
</p>

<p align="center">
  <a href="https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FOctille%2Fkonvert"><img src="https://vercel.com/button" alt="Deploy with Vercel"></a>
</p>

![The Konvert home screen, with a prompt for pasting a link and a button for choosing files](docs/home.png)

## Desktop app

Prefer an app? Download Konvert for Mac or Windows from the [latest release](https://github.com/Octille/konvert/releases/latest).

| | Download | Works on |
|---|---|---|
| **Mac** | [Konvert for Mac](https://github.com/Octille/konvert/releases/latest/download/Konvert-1.0.1-mac-apple-silicon.dmg) | Apple silicon (M1 or newer) |
| **Windows** | [Konvert for Windows](https://github.com/Octille/konvert/releases/latest/download/Konvert-1.0.1-windows-setup.exe) | 64-bit Windows 10 or 11 |

The app runs everything on your computer, so link downloads need no access key. The first time you open it, your computer may warn you because the app isn't signed:

- **Mac:** System Settings → Privacy & Security → **Open Anyway**
- **Windows:** **More info → Run anyway**

## Features

One screen: paste a link to download it, or drop files to convert them. Both work anywhere on the page, and several files can be converted at once.

- **Convert** images, video and audio between common formats, including iPhone HEIC photos.
- **Compress** to a level, or to fit a limit such as 10 MB.
- **Trim** video and audio, or remove a video's sound. **Resize and crop** images.
- **PDFs:** merge, reorder, rotate and remove pages, or turn them into images.
- **Download** from YouTube, X, Instagram, TikTok and SoundCloud, plus Spotify tracks, albums and playlists (audio matched from YouTube). Albums and playlists can be saved as one zip.

Everything except downloading runs in your browser.

## Screenshots

**Paste a link, pick a quality**

![Download options for a YouTube video, from 360p to 2160p, plus mp3 and m4a](docs/download.png)

**Shrink a video, or set your own size limit**

![Compress options for a video: light, balanced, smallest, or a custom limit](docs/compress.png)

**Crop and resize images**

![A square crop being placed on an image](docs/crop.png)

<sub>Example footage: <a href="https://www.youtube.com/watch?v=iTHUUjTA-LI">NASA</a>. NASA does not endorse this project.</sub>

## Tech Stack

- Next.js 15 (App Router)
- FFmpeg.wasm (client-side video and audio conversion)
- ImageMagick WASM (images), Mediabunny (hardware-accelerated video), pdf-lib and PDF.js (PDFs)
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

The site can live on Vercel for free:

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FOctille%2Fkonvert)

Every file tool works straight away. Link downloads stay off until you set an access key, because the site is public.

### Downloads on Vercel

Set the environment variable `KONVERT_KEY` to a long random password and redeploy. The site asks for it once per device.

- YouTube often refuses cloud servers, so expect some videos to fail. Spotify songs come from YouTube and can fail too.
- Each download has to finish in about 4.5 minutes, and each video or audio file is limited to 220 MB.
- Vercel's [acceptable use policy](https://vercel.com/legal/acceptable-use-policy) restricts scraping and proxying. Using it this way is at your own risk.
- If a site stops working, redeploy to get the newest yt-dlp.

### Downloads on your own Mac

More reliable, especially for YouTube, but the Mac has to be awake.

**1. Start the download server on your Mac**

```bash
npm run serve
```

The first run creates `.env.serve.local` with a random access key and prints it. The server listens on port 3333 and keeps the Mac awake while it runs.

**2. Give it a public address** with [Tailscale Funnel](https://tailscale.com/kb/1223/funnel), which is free for personal use:

```bash
tailscale funnel 3333
```

It prints an address like `https://your-mac.your-network.ts.net`.

**3. Tell the site about it.** In your Vercel project, set the environment variable `NEXT_PUBLIC_DOWNLOAD_SERVER` to that address and redeploy.

**4. Let the site in.** Add your Vercel address to `.env.serve.local` and restart the server:

```
KONVERT_ORIGIN=https://your-site.vercel.app
```

The site asks for the access key the first time you download on each device. 

## Privacy

- Files you convert, compress or edit are processed in your browser and never leave your device.
- Downloads pass through the machine running Konvert and sit in its temp folder. Files over an hour old are removed when the next download starts. On Vercel they are deleted as soon as they are sent.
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
