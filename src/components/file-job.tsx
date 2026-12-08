"use client";

import { useEffect, useRef, useState } from "react";
import { convert, formatOf, HINTS, outputsForAll, suggestedOutput, kindOf } from "@/lib/convert";
import { zipFiles } from "@/lib/zip";
import { ChoiceList, Failure, Job, Progress, save } from "./ui";

type Output = { blob: Blob; filename: string };

type Status =
  | { state: "waiting" | "loading" | "working" | "skipped" }
  | { state: "converting"; percent: number }
  | ({ state: "done" } & Output)
  | { state: "error"; message: string };

const GROUPS = { image: "Images", video: "Video", audio: "Audio" };

export function FileJob({ files, onRemove }: { files: File[]; onRemove: () => void }) {
  const [format, setFormat] = useState("");
  const [statuses, setStatuses] = useState<Status[]>([]);
  const [zip, setZip] = useState<Output | null>(null);
  const [zipError, setZipError] = useState("");
  const abort = useRef<AbortController | null>(null);

  useEffect(() => () => abort.current?.abort(), []);

  const outputs = outputsForAll(files);
  const label = files.length === 1 ? files[0].name : `${files.length} files`;
  const running = statuses.some((s) =>
    ["waiting", "loading", "working", "converting"].includes(s.state)
  );

  const start = async (to: string) => {
    const controller = new AbortController();
    const { signal } = controller;
    abort.current = controller;
    setFormat(to);
    setStatuses(files.map(() => ({ state: "waiting" })));
    const finished: Output[] = [];

    for (const [i, file] of files.entries()) {
      const update = (status: Status) => {
        if (!signal.aborted)
          setStatuses((all) => all.map((s, n) => (n === i ? status : s)));
      };
      if (formatOf(file) === to) {
        update({ state: "skipped" });
        continue;
      }
      try {
        const result = await convert({
          inputFile: file,
          outputFormat: to,
          signal,
          onStart: (engine) => update({ state: engine === "ffmpeg" ? "loading" : "working" }),
          onProgress: (percent) => update({ state: "converting", percent }),
        });
        if (signal.aborted) return;
        finished.push(result);
        update({ state: "done", ...result });
      } catch (error) {
        if (signal.aborted) return;
        update({
          state: "error",
          message: error instanceof Error ? error.message : "Couldn't convert that file.",
        });
      }
    }

    if (finished.length === 1) saveOutput(finished[0]);
    if (finished.length < 2) return;
    try {
      const blob = await zipFiles(finished);
      if (signal.aborted) return;
      const output = { blob, filename: `${finished.length} ${to} files.zip` };
      saveOutput(output);
      setZip(output);
    } catch {
      if (!signal.aborted) setZipError("Couldn't make a zip of these. Save them one at a time.");
    }
  };

  const chooseAgain = () => {
    abort.current?.abort();
    setFormat("");
    setStatuses([]);
    setZip(null);
    setZipError("");
  };

  return (
    <Job
      label={label}
      title={!format ? "Convert to" : running ? `Converting to ${format}` : `Converted to ${format}`}
      onRemove={onRemove}
      source={<Source files={files} />}
    >
      {!outputs.length ? (
        <Failure message="Konvert can't open this type of file. See “What works here” for the full list." />
      ) : !format ? (
        <ChoiceList
          suggested={suggestedOutput(files, outputs)}
          onChoose={start}
          choices={outputs.map((id) => ({
            id,
            name: id,
            hint: HINTS[id],
            group: GROUPS[kindOf(id)],
          }))}
        />
      ) : (
        <div className="space-y-4" aria-live="polite">
          {statuses.map((status, i) => (
            <FileStatus
              key={i}
              name={files[i].name}
              format={format}
              status={status}
              zipped={statuses.length > 1}
            />
          ))}
          {zip && <Saved output={zip} />}
          {zipError && <Failure message={zipError} />}
          <button onClick={chooseAgain} className="text-button">
            {running ? "Cancel" : "Choose another format"}
          </button>
        </div>
      )}
    </Job>
  );
}

function FileStatus({
  name,
  format,
  status,
  zipped,
}: {
  name: string;
  format: string;
  status: Status;
  zipped: boolean;
}) {
  switch (status.state) {
    case "waiting":
      return <p className="text-dim break-all">{name} is waiting its turn</p>;
    case "loading":
      return <Progress label="Loading the video and audio converter" />;
    case "working":
      return <Progress label={`Converting ${name}`} />;
    case "converting":
      return <Progress label={`Converting ${name}`} percent={status.percent} />;
    case "skipped":
      return <p className="text-dim break-all">{name} is already {format}</p>;
    case "error":
      return <Failure message={`${name}: ${status.message}`} />;
    case "done":
      return <Saved output={status} zipped={zipped} />;
  }
}

function Saved({ output, zipped = false }: { output: Output; zipped?: boolean }) {
  return (
    <p className="flex flex-wrap gap-x-4 items-baseline">
      <span className="break-all">
        <span className="text-live">✓</span> {zipped ? "Converted" : "Saved"} {output.filename}{" "}
        <span className="text-dim">{formatSize(output.blob.size)}</span>
      </span>
      <button
        onClick={() => saveOutput(output)}
        aria-label={`${zipped ? "Save" : "Save again"}: ${output.filename}`}
        className="text-button"
      >
        {zipped ? "Save" : "Save again"}
      </button>
    </p>
  );
}

function Source({ files }: { files: File[] }) {
  const [preview, setPreview] = useState("");
  const single = files.length === 1 ? files[0] : null;

  useEffect(() => {
    if (!single || kindOf(formatOf(single)) !== "image") return;
    const url = URL.createObjectURL(single);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [single]);

  if (single)
    return (
      <>
        {preview && (
          // Browsers can't show every format we convert, so hide any that fail
          <img
            src={preview}
            alt=""
            onError={() => setPreview("")}
            className="max-h-44 max-w-full mb-3 rounded-md"
          />
        )}
        <p className="text-dim">
          {formatOf(single)}, {formatSize(single.size)}
        </p>
      </>
    );
  return (
    <ul className="max-h-64 overflow-y-auto" tabIndex={0} aria-label="Files in this batch">
      {files.map((f, i) => (
        <li key={i} className="flex justify-between gap-4">
          <span className="truncate">{f.name}</span>
          <span className="text-dim whitespace-nowrap">{formatSize(f.size)}</span>
        </li>
      ))}
    </ul>
  );
}

function saveOutput({ blob, filename }: Output) {
  const url = URL.createObjectURL(blob);
  save(url, filename);
  // Some browsers are still reading the file when click() returns
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
