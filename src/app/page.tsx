import Link from "next/link";
import { ArrowLeftRight, Download, Shield, Zap } from "lucide-react";

const features = [
  {
    icon: ArrowLeftRight,
    title: "File Converter",
    desc: "Convert between video and audio formats. MP4, WebM, MOV, MP3, WAV, AAC, and more.",
    href: "/convert",
    cta: "Start Converting",
  },
  {
    icon: Download,
    title: "Media Downloader",
    desc: "Download videos and audio from YouTube, Twitter, Instagram, and other platforms.",
    href: "/download",
    cta: "Start Downloading",
  },
];

const highlights = [
  {
    icon: Shield,
    title: "100% Private",
    desc: "File conversions run entirely in your browser using WebAssembly. Nothing is uploaded to any server.",
  },
  {
    icon: Zap,
    title: "Fast & Free",
    desc: "No sign-ups, no limits, no ads. Open source and free forever.",
  },
];

export default function Home() {
  return (
    <div className="max-w-5xl mx-auto px-4 py-20">
      {/* Hero */}
      <div className="text-center mb-16">
        <h1 className="text-5xl font-bold mb-4 tracking-tight">
          Convert & download media,{" "}
          <span className="text-[var(--accent)]">privately</span>.
        </h1>
        <p className="text-lg text-[var(--text-secondary)] max-w-2xl mx-auto">
          Free, open-source toolkit for converting file formats and downloading
          media. Everything runs locally in your browser — no data leaves your
          device.
        </p>
      </div>

      {/* Main Tools */}
      <div className="grid md:grid-cols-2 gap-4 mb-16">
        {features.map((f) => (
          <Link
            key={f.href}
            href={f.href}
            className="group border border-[var(--border)] rounded-xl p-6 bg-[var(--bg-secondary)] hover:border-[var(--accent)]/50 transition-all"
          >
            <f.icon className="w-8 h-8 text-[var(--accent)] mb-3" />
            <h2 className="text-xl font-semibold mb-2">{f.title}</h2>
            <p className="text-[var(--text-secondary)] text-sm mb-4">
              {f.desc}
            </p>
            <span className="text-sm font-medium text-[var(--accent)] group-hover:underline">
              {f.cta} &rarr;
            </span>
          </Link>
        ))}
      </div>

      {/* Highlights */}
      <div className="grid md:grid-cols-2 gap-4">
        {highlights.map((h) => (
          <div
            key={h.title}
            className="flex gap-4 p-4 rounded-lg bg-[var(--bg-secondary)]/50"
          >
            <h.icon className="w-5 h-5 text-[var(--accent)] mt-0.5 shrink-0" />
            <div>
              <h3 className="font-medium mb-1">{h.title}</h3>
              <p className="text-sm text-[var(--text-secondary)]">{h.desc}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
