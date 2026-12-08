"use client";

import { useState } from "react";
import { formatOf, kindOfFile, type Kind } from "@/lib/convert";
import type { Output } from "@/lib/files";
import type { Tool } from "@/lib/tools";
import { useBatch } from "@/lib/use-batch";
import { CompressPanel, ConvertPanel, ResizePanel, TrimPanel } from "./panels";
import { Source } from "./previews";
import { Results, saveAll } from "./results";
import { Failure, Job, Tabs } from "./ui";

const PANELS = {
  Convert: ConvertPanel,
  Compress: CompressPanel,
  Trim: TrimPanel,
  Resize: ResizePanel,
};
type Tab = keyof typeof PANELS;

function tabsFor(files: File[]): Tab[] {
  const kind = kindOfFile(files[0]) as Exclude<Kind, "pdf">;
  // Already tiny, or drawn from shapes rather than pixels
  const compressible = !files.every((f) => ["svg", "ico"].includes(formatOf(f)));
  if (kind === "image") return compressible ? ["Convert", "Compress", "Resize"] : ["Convert", "Resize"];
  return files.length === 1 ? ["Convert", "Compress", "Trim"] : ["Convert", "Compress"];
}

export function FileJob({ files, onRemove }: { files: File[]; onRemove: () => void }) {
  const [tab, setTab] = useState<Tab>("Convert");
  const [title, setTitle] = useState("");
  const { statuses, finished, started, running, run, reset } = useBatch<File, Output, Output>();

  const label = files.length === 1 ? files[0].name : `${files.length} files`;
  const supported = !!kindOfFile(files[0]);
  const Panel = PANELS[tab];

  const start = (name: string, tool: Tool, zipName: string) => {
    setTitle(name);
    void run(files, async (file, signal, report) => tool(file, signal, report), saveAll(zipName));
  };

  return (
    <Job
      label={label}
      title={started ? title : tab}
      heading={!supported ? "" : started ? title : <Tabs tabs={tabsFor(files)} value={tab} onChange={setTab} />}
      onRemove={onRemove}
      source={<Source files={files} preview={supported && !started && tab !== "Trim" && tab !== "Resize"} />}
    >
      {!supported ? (
        <Failure message="Konvert can't open this type of file. See “What works here” for the full list." />
      ) : started ? (
        <div className="space-y-4" aria-live="polite">
          <Results names={files.map((f) => f.name)} statuses={statuses} finished={finished} />
          <button onClick={reset} className="text-button">
            {running ? "Cancel" : "Do something else with it"}
          </button>
        </div>
      ) : (
        <Panel files={files} onStart={start} />
      )}
    </Job>
  );
}
