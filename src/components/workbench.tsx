"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ACCEPT, formatOf, isSupported, kindOf } from "@/lib/convert";
import { findMediaUrl, UNSUPPORTED } from "@/lib/platforms";
import { FileJob } from "./file-job";
import { LinkJob } from "./link-job";
import { Logo } from "./logo";

type Entry = { id: number } & ({ files: File[] } | { url: string });

export function Workbench() {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);
  const nextId = useRef(0);
  const prompt = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLInputElement>(null);

  const addFiles = useCallback((files: File[]) => {
    if (!files.length) return;
    setError("");
    // Photos, videos and songs convert to different things, so each kind gets its own entry
    const kinds = new Map<string, File[]>();
    for (const file of files) {
      const kind = isSupported(file) ? kindOf(formatOf(file)) : "unsupported";
      kinds.set(kind, [...(kinds.get(kind) ?? []), file]);
    }
    const added = [...kinds.values()].map((group) => ({ id: nextId.current++, files: group }));
    setEntries((all) => [...added, ...all]);
  }, []);

  const addLink = useCallback((input: string): boolean => {
    const url = findMediaUrl(input);
    if (!url) return false;
    setError("");
    setText("");
    setEntries((all) => [{ id: nextId.current++, url }, ...all]);
    return true;
  }, []);

  useEffect(() => {
    // On touch screens this would pop up the keyboard
    if (matchMedia("(pointer: fine)").matches) prompt.current?.focus();
  }, []);

  // Paste and drop work anywhere on the page, so there's no target to miss
  useEffect(() => {
    let depth = 0;
    const accepts = (e: DragEvent) =>
      ["Files", "text/uri-list"].some((t) => e.dataTransfer?.types.includes(t));

    const onPaste = (e: ClipboardEvent) => {
      const files = [...(e.clipboardData?.files ?? [])];
      if (files.length) {
        e.preventDefault();
        addFiles(files);
      } else if (addLink(e.clipboardData?.getData("text") ?? "")) e.preventDefault();
    };
    const onEnter = (e: DragEvent) => {
      if (accepts(e) && ++depth === 1) setDragging(true);
    };
    const onLeave = (e: DragEvent) => {
      if (accepts(e) && --depth <= 0) {
        depth = 0;
        setDragging(false);
      }
    };
    const onOver = (e: DragEvent) => {
      if (accepts(e)) e.preventDefault();
    };
    const onDrop = (e: DragEvent) => {
      if (!accepts(e)) return;
      e.preventDefault();
      depth = 0;
      setDragging(false);
      const files = [...(e.dataTransfer?.files ?? [])];
      if (files.length) addFiles(files);
      else if (!addLink(e.dataTransfer?.getData("text/uri-list") ?? "")) setError(UNSUPPORTED);
    };

    document.addEventListener("paste", onPaste);
    document.addEventListener("dragenter", onEnter);
    document.addEventListener("dragleave", onLeave);
    document.addEventListener("dragover", onOver);
    document.addEventListener("drop", onDrop);
    return () => {
      document.removeEventListener("paste", onPaste);
      document.removeEventListener("dragenter", onEnter);
      document.removeEventListener("dragleave", onLeave);
      document.removeEventListener("dragover", onOver);
      document.removeEventListener("drop", onDrop);
    };
  }, [addFiles, addLink]);

  const remove = (id: number) => {
    setEntries((all) => all.filter((e) => e.id !== id));
    prompt.current?.focus({ preventScroll: true });
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-8 py-6 sm:py-8">
      <header>
        <Logo />
      </header>

      <main className="mt-16 sm:mt-28">
        <h1 className="text-xl sm:text-2xl font-medium tracking-tight">Paste a link or drop a file</h1>
        <p className="mt-1 text-dim">Links get downloaded. Files get converted.</p>

        <div className="mt-6 flex flex-wrap gap-3">
          <form
            noValidate
            className="flex grow basis-80 min-w-0 items-center p-1 rounded-lg border border-edge focus-within:border-ink"
            onSubmit={(e) => {
              e.preventDefault();
              if (!text.trim()) setError("Paste a link first, or choose files to convert.");
              else if (!addLink(text)) setError(UNSUPPORTED);
            }}
          >
            <div className="flex flex-1 min-w-0 items-center">
              <span aria-hidden className="pl-3 text-live">&gt;</span>
              <input
                ref={prompt}
                id="prompt"
                type="text"
                inputMode="url"
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  setError("");
                }}
                aria-label="Link to download"
                aria-invalid={!!error}
                aria-describedby="prompt-error"
                placeholder="youtube.com/watch?v=..."
                className="w-full min-w-0 h-10 px-3 bg-transparent text-base sm:text-sm caret-live placeholder:text-dim outline-none"
              />
            </div>
            <button type="submit" className={`button ${text.trim() ? "button-next" : ""}`}>
              Download
            </button>
          </form>
          <button onClick={() => picker.current?.click()} className="button min-h-[3.125rem]! rounded-lg! border border-edge grow sm:grow-0">
            Choose files
          </button>
          <input
            ref={picker}
            type="file"
            multiple
            hidden
            accept={ACCEPT}
            onChange={(e) => {
              addFiles([...(e.target.files ?? [])]);
              e.target.value = ""; // So the same file can be picked again
            }}
          />
        </div>
        <p id="prompt-error" role="alert" className="mt-2 min-h-6 text-fail">
          {error}
        </p>

        {entries.length > 0 && (
          <ul className="mt-6" aria-label="Your links and files">
            {entries.map((e) =>
              "url" in e ? (
                <LinkJob key={e.id} url={e.url} onRemove={() => remove(e.id)} />
              ) : (
                <FileJob key={e.id} files={e.files} onRemove={() => remove(e.id)} />
              )
            )}
          </ul>
        )}

        {entries.length === 0 ? (
          <Guide />
        ) : (
          <details className="border-t border-line pt-6">
            <summary className="text-dim hover:text-ink w-fit">What works here</summary>
            <Guide />
          </details>
        )}
      </main>

      {dragging && (
        <div className="fixed inset-0 z-10 grid place-items-center bg-screen/90 pointer-events-none">
          <div className="absolute inset-3 rounded-xl border border-dashed border-live" />
          <p className="text-xl sm:text-2xl font-medium">Drop it anywhere</p>
        </div>
      )}
    </div>
  );
}

const SUPPORTED = [
  ["Links", "YouTube, TikTok, Instagram, X, Spotify, SoundCloud"],
  ["Images", "jpg, png, heic, webp, avif, gif, svg, tiff, bmp, ico, psd, jxl"],
  ["Video", "mp4, mov, webm, mkv, avi"],
  ["Audio", "mp3, wav, aac, ogg, flac"],
];

function Guide() {
  return (
    <div className="mt-6 text-dim">
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1">
        {SUPPORTED.map(([name, detail]) => (
          <div key={name} className="contents">
            <dt className="text-ink">{name}</dt>
            <dd>{detail}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-6">Files you convert never leave this browser.</p>
    </div>
  );
}
