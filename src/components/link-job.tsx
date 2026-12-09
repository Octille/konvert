"use client";

import { useEffect, useRef, useState } from "react";
import type { Format, MediaInfo, MediaItem } from "@/lib/media-types";
import { parseMediaUrl, SITE_NAMES } from "@/lib/platforms";
import { batchAddress, prepare, type Finished } from "@/lib/prepare";
import { callServer, NeedsKey, saveKey } from "@/lib/server";
import { markBusy, useBatch } from "@/lib/use-batch";
import { zipFiles } from "@/lib/zip";
import { saveOutput } from "./results";
import { ChoiceList, Failure, Job, Progress, save, type Choice } from "./ui";

export function LinkJob({ url, onRemove }: { url: string; onRemove: () => void }) {
  const [info, setInfo] = useState<MediaInfo | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setError(null);
    callServer("/api/download", { url }, controller.signal)
      .then((res) => res.json())
      .then(setInfo)
      .catch((e) => !controller.signal.aborted && setError(e));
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
      {error instanceof NeedsKey ? (
        <KeyForm message={error.message} onSave={() => setAttempt((n) => n + 1)} />
      ) : error ? (
        <Failure message={error.message} onRetry={() => setAttempt((n) => n + 1)} />
      ) : !info ? (
        <div role="status">
          <Progress label={`Looking it up on ${site}`} />
        </div>
      ) : single ? (
        <Download item={single} />
      ) : (
        <DownloadAll items={info.items} name={info.title || `${site} downloads`} />
      )}
    </Job>
  );
}

/** Asked for once per device, when downloads run on a server of your own. */
function KeyForm({ message, onSave }: { message: string; onSave: () => void }) {
  const [key, setKey] = useState("");
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        saveKey(key);
        onSave();
      }}
    >
      <p role="status">{message}</p>
      <div className="flex flex-wrap gap-3">
        <input
          type="password"
          autoComplete="off"
          aria-label="Access key"
          value={key}
          onChange={(e) => setKey(e.target.value)}
          className="field outline-none"
        />
        <button disabled={!key.trim()} className="button button-next">Use this key</button>
      </div>
      <p className="text-dim">You only need to enter it once on this device.</p>
    </form>
  );
}

const saveFinished = (file: Finished) => ("href" in file ? save(file.href) : saveOutput(file));

const ALL_FORMATS: Choice[] = [
  { id: "1080", name: "video", hint: "up to 1080p", group: "All" },
  { id: "mp3", name: "mp3", hint: "plays anywhere", group: "All" },
  { id: "m4a", name: "m4a", hint: "small, good sound", group: "All" },
];

function DownloadAll({ items, name }: { items: MediaItem[]; name: string }) {
  const { statuses, finished, started, running, run, reset } = useBatch<MediaItem, Finished, Finished>();
  const hasVideo = items.some((item) => item.formats.some((f) => f.type === "video"));

  const start = (format: string) => {
    const batch = crypto.randomUUID();
    void run(
      items,
      async (item, signal, report, i) => {
        const label = `${i + 1} of ${items.length}: ${item.title}`;
        report(label);
        const file = await prepare(
          item,
          format,
          signal,
          (event) => report(label, event.type === "progress" ? Math.round(event.percent) : undefined),
          { batch, position: i + 1 }
        );
        return "href" in file
          ? file
          : { ...file, filename: `${String(i + 1).padStart(2, "0")} - ${file.filename}` };
      },
      async (files, signal, report) => {
        // Sent one by one rather than kept on the server, so zip them here
        const sent = files.filter((f) => "blob" in f);
        if (sent.length) report("Making one zip");
        const all: Finished = sent.length
          ? { blob: await zipFiles(sent), filename: `${name.replace(/[/\\:*?"<>|]/g, "_")}.zip` }
          : { href: batchAddress(batch, name) };
        signal.throwIfAborted();
        saveFinished(all);
        return all;
      }
    );
  };

  if (started) {
    const current = statuses.find((s) => s.state === "working");
    const done = statuses.filter((s) => s.state === "done").length;
    return (
      <div className="space-y-4" aria-live="polite">
        {current?.state === "working" && (
          <Progress key={current.label} label={current.label} percent={current.percent} />
        )}
        {statuses.map(
          (s, i) => s.state === "error" && <Failure key={i} message={`${items[i].title}: ${s.message}`} />
        )}
        {finished?.state === "done" && (
          <p className="flex flex-wrap gap-x-4">
            <span>
              <span className="text-live">✓</span> Saved {done} of {items.length} as one zip
            </span>
            <button onClick={() => saveFinished(finished.result)} className="text-button">
              Save again
            </button>
          </p>
        )}
        <button onClick={reset} className="text-button">
          {running ? "Cancel" : "Back to the list"}
        </button>
      </div>
    );
  }

  return (
    <>
      <p className="mb-1">All {items.length}, as one zip</p>
      <ChoiceList
        choices={ALL_FORMATS.filter((f) => hasVideo || f.id !== "1080")}
        suggested={hasVideo ? "1080" : "mp3"}
        onChoose={start}
      />
      <p className="mt-6 mb-1">Or one at a time</p>
      <ul className="max-h-[32rem] overflow-y-auto divide-y divide-line">
        {items.map((item, i) => (
          <li key={i} className="py-2">
            <Download item={item} compact />
          </li>
        ))}
      </ul>
    </>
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
  | { state: "done"; file: Finished; at: number }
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

    const release = markBusy();
    let last = 0;
    let label = "Downloading";
    try {
      const file = await prepare(item, id, signal, (event) => {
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
      saveFinished(file);
      setStatus({ state: "done", file, at: Date.now() });
    } catch (error) {
      if (signal.aborted) return;
      setStatus({
        state: "error",
        message: error instanceof Error ? error.message : "The download failed.",
      });
    } finally {
      release();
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
              "blob" in status.file || Date.now() - status.at < SERVER_KEEPS_FILES
                ? saveFinished(status.file)
                : start(format)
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
