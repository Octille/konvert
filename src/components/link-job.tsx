"use client";

import { useEffect, useRef, useState } from "react";
import type { Format, MediaInfo, MediaItem } from "@/lib/media-types";
import { parseMediaUrl, SITE_NAMES } from "@/lib/platforms";
import { prepare } from "@/lib/prepare";
import { ChoiceList, Failure, Job, Progress, save, type Choice } from "./ui";

export function LinkJob({ url, onRemove }: { url: string; onRemove: () => void }) {
  const [info, setInfo] = useState<MediaInfo | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setError("");
    fetch("/api/download", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
      signal: controller.signal,
    })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        setInfo(data);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(
          err instanceof TypeError
            ? "Konvert's server isn't responding. Check that it's still running."
            : err.message || "Couldn't read that link."
        );
      });
    return () => controller.abort();
  }, [url, attempt]);

  const site = SITE_NAMES[parseMediaUrl(url)?.platform ?? ""] ?? "Link";
  const single = info?.items.length === 1 ? info.items[0] : null;

  return (
    <Job
      label={single?.title ?? info?.title ?? `${site} link`}
      title="Download as"
      onRemove={onRemove}
      source={
        single ? (
          <Details item={single} site={site} />
        ) : (
          <>
            <p className="break-all text-dim">{url}</p>
            {info && <p className="mt-3">{info.items.length} items</p>}
            {info?.note && <p className="mt-3 text-dim">{info.note}</p>}
          </>
        )
      }
    >
      {error ? (
        <Failure message={error} onRetry={() => setAttempt((n) => n + 1)} />
      ) : !info ? (
        <div role="status">
          <Progress label={`Looking it up on ${site}`} />
        </div>
      ) : single ? (
        <Download item={single} />
      ) : (
        <ul className="max-h-[32rem] overflow-y-auto divide-y divide-line">
          {info.items.map((item, i) => (
            <li key={i} className="py-2">
              <Download item={item} compact />
            </li>
          ))}
        </ul>
      )}
    </Job>
  );
}

function Details({ item, site }: { item: MediaItem; site: string }) {
  return (
    <>
      {item.thumbnail && (
        <img
          src={item.thumbnail}
          alt=""
          referrerPolicy="no-referrer"
          onError={(e) => (e.currentTarget.hidden = true)}
          className="max-h-44 max-w-full mb-3 rounded-md"
        />
      )}
      <p className="text-dim break-words">{item.author}</p>
      <p className="text-dim">{[site, item.duration].filter(Boolean).join(", ")}</p>
      {item.match && (
        <p className="mt-3 text-dim">
          Spotify&apos;s audio is locked, so this comes from YouTube:{" "}
          <a
            href={`https://www.youtube.com/watch?v=${item.match.id}`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-button"
          >
            {item.match.title}
          </a>
        </p>
      )}
    </>
  );
}

// The server clears finished files after an hour, so stop relying on them a little sooner
const SERVER_KEEPS_FILES = 50 * 60 * 1000;

type Status =
  | { state: "choosing" }
  | { state: "working"; label: string; percent?: number }
  | { state: "done"; href: string; at: number }
  | { state: "error"; message: string };

function Download({ item, compact = false }: { item: MediaItem; compact?: boolean }) {
  const [status, setStatus] = useState<Status>({ state: "choosing" });
  const [format, setFormat] = useState("");
  const abort = useRef<AbortController | null>(null);

  useEffect(() => () => abort.current?.abort(), []);

  const start = async (id: string) => {
    const controller = new AbortController();
    const { signal } = controller;
    abort.current = controller;
    setFormat(id);
    setStatus({ state: "working", label: "Starting" });

    let last = 0;
    let label = "Downloading";
    try {
      const href = await prepare(item, id, signal, (event) => {
        if (signal.aborted) return;
        if (event.type === "progress") {
          const percent = Math.round(event.percent);
          // Video and sound often arrive as two files, each counting from zero
          if (percent < last - 50) label = "Downloading the sound";
          last = percent;
          setStatus({ state: "working", label, percent });
        } else setStatus({ state: "working", label: "Finishing the file" });
      });
      if (signal.aborted) return;
      save(href);
      setStatus({ state: "done", href, at: Date.now() });
    } catch (error) {
      if (signal.aborted) return;
      setStatus({
        state: "error",
        message: error instanceof Error ? error.message : "The download failed.",
      });
    }
  };

  const chooseAgain = () => {
    abort.current?.abort();
    setStatus({ state: "choosing" });
  };

  const name = item.formats.find((f) => f.id === format)?.quality.toLowerCase();
  const heading = compact && (
    <p className="min-w-0 break-words">
      {item.index ? `${item.index}. ` : ""}
      {item.title}{" "}
      <span className="text-dim">{[item.author, item.duration].filter(Boolean).join(", ")}</span>
    </p>
  );

  if (status.state === "choosing")
    return compact ? (
      <>
        {heading}
        <div className="flex flex-wrap gap-x-4">
          {item.formats.map((f) => (
            <button
              key={f.id}
              onClick={() => start(f.id)}
              aria-label={`Download ${item.title} as ${f.quality}`}
              className="text-button min-h-9!"
            >
              {f.quality.toLowerCase()}
            </button>
          ))}
        </div>
      </>
    ) : (
      <ChoiceList
        choices={item.formats.map(toChoice)}
        suggested={(item.formats.find((f) => f.container === "mp4") ?? item.formats[0])?.id}
        onChoose={start}
      />
    );

  return (
    <div className="space-y-3" aria-live="polite">
      {heading}
      {status.state === "working" && (
        <Progress key={status.label} label={status.label} percent={status.percent} />
      )}
      {status.state === "error" && (
        <Failure message={status.message} onRetry={() => start(format)} />
      )}
      {status.state === "done" && <p><span className="text-live">✓</span> Saved ({name})</p>}
      <div className="flex flex-wrap gap-x-4">
        {status.state === "done" && (
          <button
            onClick={() =>
              Date.now() - status.at < SERVER_KEEPS_FILES ? save(status.href) : start(format)
            }
            className="text-button"
          >
            Save again
          </button>
        )}
        <button onClick={chooseAgain} className="text-button">
          {status.state === "working" ? "Cancel" : "Choose another format"}
        </button>
      </div>
    </div>
  );
}

function toChoice(f: Format): Choice {
  if (f.type === "audio")
    return {
      id: f.id,
      name: f.id,
      hint: f.id === "mp3" ? "plays anywhere" : "small, good sound",
      group: "Audio only",
    };
  // Anything but plain mp4 uses a codec that older devices can't play
  const hint = f.container === "mp4" ? "any player" : "newer players";
  return {
    id: f.id,
    name: f.quality.toLowerCase(),
    hint: [f.size, hint].filter(Boolean).join(", "),
    group: "Video",
  };
}
