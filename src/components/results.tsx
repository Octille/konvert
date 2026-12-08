"use client";

import { useEffect, useState } from "react";
import { formatSize, type Output } from "@/lib/files";
import type { Report } from "@/lib/tools";
import type { Status } from "@/lib/use-batch";
import { zipFiles } from "@/lib/zip";
import { Failure, Progress, save } from "./ui";

export function saveOutput({ blob, filename }: Output) {
  const url = URL.createObjectURL(blob);
  save(url, filename);
  // Some browsers are still reading the file when click() returns
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Saves one result directly, or several as a zip, since browsers block a burst of downloads. */
export const saveAll =
  (zipName: string) =>
  async (outputs: Output[], signal: AbortSignal, report: Report): Promise<Output | null> => {
    if (outputs.length === 1) {
      saveOutput(outputs[0]);
      return null;
    }
    report("Making one zip");
    const blob = await zipFiles(outputs).catch(() => {
      throw new Error("Couldn't make a zip of these. Save them one at a time.");
    });
    signal.throwIfAborted();
    const zip = { blob, filename: `${outputs.length} ${zipName}.zip` };
    saveOutput(zip);
    return zip;
  };

export function Results({
  names,
  statuses,
  finished,
}: {
  names: string[];
  statuses: Status<Output>[];
  finished: Status<Output> | null;
}) {
  return (
    <>
      {statuses.map((status, i) => (
        <Result key={i} name={names[i]} status={status} zipped={statuses.length > 1} />
      ))}
      {finished && <Result name="" status={finished} />}
    </>
  );
}

function Result({
  name,
  status,
  zipped = false,
}: {
  name: string;
  status: Status<Output>;
  zipped?: boolean;
}) {
  switch (status.state) {
    case "waiting":
      return <p className="text-dim break-all">{name} is waiting its turn</p>;
    case "working":
      return <Progress label={status.label} percent={status.percent} />;
    case "skipped":
      return <p className="text-dim break-words">{status.message}</p>;
    case "error":
      return <Failure message={zipped ? `${name}: ${status.message}` : status.message} />;
    case "done": {
      const { blob, filename, before } = status.result;
      return (
        <p className="flex flex-wrap gap-x-4 items-baseline">
          <span className="break-all">
            <span className="text-live">✓</span> {zipped ? "" : "Saved "}
            {filename}{" "}
            <span className="text-dim">
              {before ? (
                <>
                  {formatSize(before)} to <CountDown from={before} to={blob.size} />
                </>
              ) : (
                formatSize(blob.size)
              )}
            </span>
          </span>
          <button
            onClick={() => saveOutput(status.result)}
            aria-label={`${zipped ? "Save" : "Save again"}: ${filename}`}
            className="text-button"
          >
            {zipped ? "Save" : "Save again"}
          </button>
        </p>
      );
    }
  }
}

/** Runs the size down to its new value, so the saving is something you see. */
function CountDown({ from, to }: { from: number; to: number }) {
  const [size, setSize] = useState(to);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const start = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const t = Math.min(1, (now - start) / 600);
      setSize(Math.round(to + (from - to) * (1 - t) ** 3));
      if (t < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [from, to]);
  return (
    <span className="text-ink">
      <span className="sr-only">{formatSize(to)}</span>
      <span aria-hidden>{formatSize(size)}</span>
    </span>
  );
}
