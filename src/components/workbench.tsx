"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ACCEPT, kindOfFile } from "@/lib/convert";
import { findMediaUrl, UNSUPPORTED } from "@/lib/platforms";
import { FileJob } from "./file-job";
import { LinkJob } from "./link-job";
import { Logo } from "./logo";
import { PdfJob } from "./pdf-job";
import { TypedHint } from "./typed-hint";

type Entry = { id: number } & ({ files: File[] } | { url: string });

export function Workbench() {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [focused, setFocused] = useState(false);
  const nextId = useRef(0);
  const prompt = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);

  const addFiles = useCallback((files: File[]) => {
    if (!files.length) return;
    setError("");
    // Photos, videos and songs convert to different things, so each kind gets its own entry
    const kinds = new Map<string, File[]>();
    for (const file of files) {
      const kind = kindOfFile(file) ?? "unsupported";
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

  // New entries go on top, which may be out of sight after scrolling through older ones
  const newest = entries[0]?.id;
  useEffect(() => {
    list.current?.firstElementChild?.scrollIntoView({ block: "nearest" });
  }, [newest]);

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

  const pasteFromClipboard = async () => {
    setError("");
    try {
      const copied = await navigator.clipboard.readText();
      if (copied.trim()) {
        if (!addLink(copied)) {
          setText(copied.trim());
          setError(UNSUPPORTED);
        }
        return;
      }
      // No text, so it may be a copied picture or screenshot
      for (const item of await navigator.clipboard.read()) {
        const type = item.types.find((t) => t.startsWith("image/"));
        if (type) return addFiles([new File([await item.getType(type)], "pasted.png", { type })]);
      }
      setError("There's nothing to paste. Copy a link first.");
    } catch {
      setError("Your browser blocked the paste button. Press ⌘V or Ctrl+V instead.");
    }
  };

  const remove = (id: number) => {
    setEntries((all) => all.filter((e) => e.id !== id));
    prompt.current?.focus({ preventScroll: true });
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-8 py-6 sm:py-8">
      <header>
        <Logo />
      </header>

      <main className="mt-16 sm:mt-24">
        <h1 className="text-2xl sm:text-4xl font-medium tracking-tight">Paste a link or drop a file</h1>
        <p className="mt-3 text-dim">Download links. Convert, compress, trim and edit files.</p>

        <div className="mt-8 flex flex-wrap gap-3">
          <form
            noValidate
            className="flex grow basis-80 min-w-0 items-center p-1.5 rounded-xl border border-edge focus-within:border-ink"
            onSubmit={(e) => {
              e.preventDefault();
              if (!text.trim()) setError("Paste a link first, or choose files to convert.");
              else if (!addLink(text)) setError(UNSUPPORTED);
            }}
          >
            <div className="relative flex flex-1 min-w-0 items-center">
              <span aria-hidden className="pl-3 text-live">&gt;</span>
              {!text && !focused && <TypedHint />}
              <input
                ref={prompt}
                id="prompt"
                type="text"
                inputMode="url"
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                value={text}
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
                onChange={(e) => {
                  setText(e.target.value);
                  setError("");
                }}
                aria-label="Link to download"
                aria-invalid={!!error}
                aria-describedby="prompt-error"
                className="w-full min-w-0 h-12 px-3 bg-transparent text-base caret-live outline-none"
              />
            </div>
            <button
              type="button"
              onClick={pasteFromClipboard}
              aria-label="Paste"
              title="Paste"
              className="button min-h-12! px-3! text-dim! hover:text-ink!"
            >
              <svg
                aria-hidden
                viewBox="0 0 24 24"
                width="20"
                height="20"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinejoin="round"
              >
                <path d="M9 4H6a1 1 0 0 0-1 1v15a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V5a1 1 0 0 0-1-1h-3" />
                <rect x="9" y="2.5" width="6" height="4" rx="1" />
              </svg>
            </button>
            <button type="submit" className={`button min-h-12! ${text.trim() ? "button-next" : ""}`}>
              Download
            </button>
          </form>
          <button onClick={() => picker.current?.click()} className="button min-h-[3.875rem]! rounded-xl! px-5! border border-edge grow sm:grow-0">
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
          <ul ref={list} className="mt-6" aria-label="Your links and files">
            {entries.map((e) =>
              "url" in e ? (
                <LinkJob key={e.id} url={e.url} onRemove={() => remove(e.id)} />
              ) : kindOfFile(e.files[0]) === "pdf" ? (
                <PdfJob key={e.id} files={e.files} onRemove={() => remove(e.id)} />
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
  ["Audio", "mp3, m4a, wav, aac, ogg, flac"],
  ["PDF", "merge, reorder, rotate, remove pages, turn into images"],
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
      <p className="mt-6">Your files never leave this browser.</p>
    </div>
  );
}
