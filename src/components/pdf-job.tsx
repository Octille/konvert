"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { stem, type Output } from "@/lib/files";
import type { OpenPdf, Page } from "@/lib/pdf";
import { enqueue } from "@/lib/queue";
import { useBatch } from "@/lib/use-batch";
import { Source } from "./previews";
import { Results, saveAll } from "./results";
import { ChoiceList, Failure, Job, Progress, Tabs } from "./ui";

// Large, so only loaded once there's a PDF to open
const library = () => import("@/lib/pdf");

type Opened = { pdf: OpenPdf } | { locked: string } | { error: string } | null;

export function PdfJob({ files, onRemove }: { files: File[]; onRemove: () => void }) {
  const [opened, setOpened] = useState<Opened[]>(() => files.map(() => null));
  const [pages, setPages] = useState<Page[]>([]);
  const [tab, setTab] = useState<"Pages" | "To images">("Pages");
  const [title, setTitle] = useState("");
  const batch = useBatch<Page[], Output, Output>();

  const open = useCallback(
    async (i: number, password?: string) => {
      let result: Opened;
      const { openPdf, NeedsPassword } = await library();
      try {
        result = { pdf: await openPdf(files[i], password) };
      } catch (error) {
        const { message } = error as Error;
        result = error instanceof NeedsPassword ? { locked: message } : { error: message };
      }
      setOpened((all) => all.map((o, n) => (n === i ? result : o)));
    },
    [files]
  );

  useEffect(() => {
    files.forEach((_, i) => void open(i));
  }, [files, open]);

  // Add each file's pages once it opens, keeping any changes already made to the others
  useEffect(() => {
    setPages((current) => {
      const known = new Set(current.map((p) => p.id));
      const added = opened.flatMap((o, n) =>
        o && "pdf" in o
          ? Array.from({ length: o.pdf.view.numPages }, (_, index) => ({
              id: `${n}-${index}`,
              pdf: o.pdf,
              index,
              turn: 0,
              keep: true,
            })).filter((p) => !known.has(p.id))
          : []
      );
      if (!added.length) return current;
      const all = [...current, ...added];
      // Until something is moved, follow the order the files were dropped in
      const order = (p: Page) => p.id.split("-").map(Number);
      return current.some((p) => p.turn || !p.keep)
        ? all
        : all.sort((a, b) => order(a)[0] - order(b)[0] || order(a)[1] - order(b)[1]);
    });
  }, [opened]);

  const label = files.length === 1 ? files[0].name : `${files.length} PDFs`;
  const kept = pages.filter((p) => p.keep);
  const opening = opened.some((o) => !o);
  const locked = opened.some((o) => o && "locked" in o);
  const name = stem(files[0].name);

  const savePdf = () => {
    setTitle(files.length > 1 ? "Merge PDFs" : "Save PDF");
    const filename = files.length > 1 ? `${name}-merged.pdf` : `${name}-edited.pdf`;
    void batch.run(
      [kept],
      (chosen, signal, report) =>
        enqueue(signal, async () => {
          report(`Putting together ${chosen.length} pages`);
          return { blob: await (await library()).buildPdf(chosen), filename };
        }),
      saveAll("PDFs")
    );
  };

  const saveImages = (to: string) => {
    const format = to as "jpg" | "png";
    setTitle(`Pages to ${to}`);
    const digits = String(kept.length).length;
    void batch.run(
      kept.map((p) => [p]),
      ([page], signal, report, i) =>
        enqueue(signal, async () => {
          report(`Drawing page ${i + 1} of ${kept.length}`, Math.round((i / kept.length) * 100));
          const filename = `${name}-${String(i + 1).padStart(digits, "0")}.${to}`;
          return (await library()).pageToImage(page, format, filename);
        }),
      saveAll(`${to} pages`)
    );
  };

  return (
    <Job
      label={label}
      title={batch.started ? title : tab}
      heading={batch.started ? title : <Tabs tabs={["Pages", "To images"]} value={tab} onChange={setTab} />}
      onRemove={onRemove}
      source={<Source files={files} preview={false} />}
    >
      {batch.started ? (
        <div className="space-y-4" aria-live="polite">
          <Progressing batch={batch} />
          <button onClick={batch.reset} className="text-button">
            {batch.running ? "Cancel" : "Back to the pages"}
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          {opened.map((o, i) =>
            o && "locked" in o ? (
              <Unlock key={i} name={files[i].name} message={o.locked} onUnlock={(p) => open(i, p)} />
            ) : o && "error" in o ? (
              <Failure key={i} message={`${files[i].name}: ${o.error}`} />
            ) : null
          )}
          {opening && <Progress label="Opening" />}
          {pages.length > 0 && tab === "Pages" && (
            <>
              <PageGrid pages={pages} onChange={setPages} />
              <div className="flex flex-wrap items-center gap-4">
                <button
                  onClick={savePdf}
                  disabled={!kept.length || opening || locked}
                  className={`button border border-edge ${kept.length && !opening && !locked ? "button-next" : ""}`}
                >
                  {files.length > 1 ? "Save as one PDF" : "Save PDF"}
                </button>
                <span className="text-dim">
                  {kept.length} of {pages.length} pages
                </span>
              </div>
            </>
          )}
          {kept.length > 0 && tab === "To images" && (
            <ChoiceList
              suggested="jpg"
              onChoose={saveImages}
              choices={[
                { id: "jpg", name: "jpg", hint: "smaller", group: "Format" },
                { id: "png", name: "png", hint: "sharpest text", group: "Format" },
              ]}
            />
          )}
        </div>
      )}
    </Job>
  );
}

/** A long document would make a long list, so only what's happening now is shown. */
function Progressing({ batch }: { batch: ReturnType<typeof useBatch<Page[], Output, Output>> }) {
  const { statuses, finished } = batch;
  if (statuses.length === 1)
    return <Results names={[""]} statuses={statuses} finished={finished} />;
  const current = statuses.find((s) => s.state === "working");
  const failed = statuses.flatMap((s, i) => (s.state === "error" ? [`Page ${i + 1}: ${s.message}`] : []));
  return (
    <>
      {current?.state === "working" && <Progress label={current.label} percent={current.percent} />}
      {failed.map((message) => (
        <Failure key={message} message={message} />
      ))}
      <Results names={[]} statuses={[]} finished={finished} />
    </>
  );
}

function Unlock({
  name,
  message,
  onUnlock,
}: {
  name: string;
  message: string;
  onUnlock: (password: string) => void;
}) {
  const [password, setPassword] = useState("");
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        onUnlock(password);
      }}
    >
      <p className="break-words" role="status">
        {name}: {message}
      </p>
      <div className="flex flex-wrap gap-3">
        <input
          type="password"
          autoComplete="off"
          aria-label={`Password for ${name}`}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="field outline-none"
        />
        <button className="button button-next">Unlock</button>
      </div>
    </form>
  );
}

function PageGrid({ pages, onChange }: { pages: Page[]; onChange: (pages: Page[]) => void }) {
  const [dragged, setDragged] = useState<string | null>(null);

  const move = (from: number, to: number) => {
    if (to < 0 || to >= pages.length || from === to) return;
    const next = [...pages];
    next.splice(to, 0, ...next.splice(from, 1));
    onChange(next);
  };
  const edit = (id: string, change: Partial<Page>) =>
    onChange(pages.map((p) => (p.id === id ? { ...p, ...change } : p)));

  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(8rem,1fr))] gap-4 max-h-[36rem] overflow-y-auto p-1">
      {pages.map((page, i) => (
        <li
          key={page.id}
          draggable
          onDragStart={(e) => {
            e.dataTransfer.effectAllowed = "move";
            e.dataTransfer.setData("application/x-konvert-page", page.id);
            setDragged(page.id);
          }}
          onDragEnd={() => setDragged(null)}
          onDragOver={(e) => dragged && e.preventDefault()}
          onDragEnter={() => dragged && move(pages.findIndex((p) => p.id === dragged), i)}
          className={`cursor-grab ${dragged === page.id ? "opacity-40" : ""}`}
        >
          <button
            aria-pressed={page.keep}
            aria-label={`Page ${i + 1}, ${page.keep ? "included" : "left out"}`}
            onClick={() => edit(page.id, { keep: !page.keep })}
            className={`block w-full rounded-md border ${page.keep ? "border-edge" : "border-line"}`}
          >
            <Thumbnail page={page} />
          </button>
          <div className="flex items-center justify-between text-dim">
            <PageButton label={`Move page ${i + 1} earlier`} disabled={!i} onClick={() => move(i, i - 1)}>
              ←
            </PageButton>
            <PageButton label={`Turn page ${i + 1}`} onClick={() => edit(page.id, { turn: (page.turn + 90) % 360 })}>
              ↻
            </PageButton>
            <PageButton
              label={`Move page ${i + 1} later`}
              disabled={i === pages.length - 1}
              onClick={() => move(i, i + 1)}
            >
              →
            </PageButton>
          </div>
        </li>
      ))}
    </ul>
  );
}

function PageButton({
  label,
  ...props
}: { label: string } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button aria-label={label} title={label} className="size-9 hover:text-ink disabled:opacity-30" {...props} />;
}

function Thumbnail({ page }: { page: Page }) {
  const box = useRef<HTMLDivElement>(null);
  const [src, setSrc] = useState("");
  const { pdf, index, turn } = page;

  // Long documents would be slow to draw at once, so draw pages as they scroll into view
  useEffect(() => {
    let gone = false;
    const observer = new IntersectionObserver(
      async ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        const { drawPage } = await library();
        const canvas = await drawPage({ id: "", pdf, index, turn, keep: true }, 0.4).catch((error) => {
          console.warn("Couldn't draw a page:", error);
          return null;
        });
        if (canvas && !gone) setSrc(canvas.toDataURL("image/jpeg", 0.8));
      },
      { rootMargin: "200px" }
    );
    if (box.current) observer.observe(box.current);
    return () => {
      gone = true;
      observer.disconnect();
    };
  }, [pdf, index, turn]);

  return (
    <div ref={box} className={`grid place-items-center h-36 p-2 ${page.keep ? "" : "opacity-25"}`}>
      {src && <img src={src} alt="" draggable={false} className="max-h-32 max-w-full" />}
    </div>
  );
}
