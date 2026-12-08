"use client";

import { useEffect, useId, useRef, useState } from "react";
import { formatOf, HINTS, kindOf, kindOfFile, outputsForAll, suggestedOutput } from "@/lib/convert";
import { centredRect, moveRect, resizeRect, type Corner, type Rect } from "@/lib/crop";
import { formatTime, parseTime } from "@/lib/files";
import { compressTo, convertTo, openMedia, resizeTo, trimTo, type Tool } from "@/lib/tools";
import { Player, useImagePreview } from "./previews";
import { ChoiceList, Failure, Progress, type Choice } from "./ui";

export interface PanelProps {
  files: File[];
  /** `title` describes the work, such as "Convert to jpg"; `zipName` names a batch, such as "jpg files" */
  onStart: (title: string, tool: Tool, zipName: string) => void;
}

const GROUPS = { image: "Images", video: "Video", audio: "Audio" };

export function ConvertPanel({ files, onStart }: PanelProps) {
  const outputs = outputsForAll(files);
  return (
    <ChoiceList
      suggested={suggestedOutput(files, outputs)}
      onChoose={(to) => onStart(`Convert to ${to}`, convertTo(to), `${to} files`)}
      choices={outputs.map((id) => ({ id, name: id, hint: HINTS[id], group: GROUPS[kindOf(id)] }))}
    />
  );
}

const LEVELS: Choice[] = [
  { id: "light", name: "Light", hint: "looks the same", group: "How much" },
  { id: "balanced", name: "Balanced", hint: "hard to tell apart", group: "How much" },
  { id: "smallest", name: "Smallest", hint: "some quality lost", group: "How much" },
];

const LIMITS = [
  { mb: 10, hint: "for Discord" },
  { mb: 25, hint: "for email" },
];

export function CompressPanel({ files, onStart }: PanelProps) {
  const [limit, setLimit] = useState("");
  const limitId = useId();
  const custom = Number(limit);
  const biggest = Math.max(...files.map((f) => f.size));
  const kind = kindOfFile(files[0]);
  const changesFormat = files.some((f) => {
    const keeps = { image: ["jpg", "webp", "avif"], audio: ["mp3"], video: ["mp4"] };
    return !keeps[kindOf(formatOf(f))].includes(formatOf(f));
  });

  const start = (id: string) => {
    if (id === "light" || id === "balanced" || id === "smallest")
      onStart(`Compress, ${id}`, compressTo({ level: id }), "smaller files");
    else onStart(`Compress to under ${id} MB`, compressTo({ target: Number(id) * 1e6 }), "smaller files");
  };

  return (
    <div className="space-y-3">
      <ChoiceList
        suggested="balanced"
        onChoose={start}
        choices={[
          ...LEVELS,
          ...LIMITS.filter(({ mb }) => biggest > mb * 1e6).map(({ mb, hint }) => ({
            id: String(mb),
            name: `${mb} MB`,
            hint,
            group: "Fit under a limit",
          })),
        ]}
      />
      <form
        className="flex flex-wrap items-center gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (custom > 0) start(String(custom));
        }}
      >
        <label htmlFor={limitId} className="text-dim">Your own limit</label>
        <span className="field">
          <input
            id={limitId}
            type="number"
            inputMode="decimal"
            min="0.01"
            step="any"
            value={limit}
            onChange={(e) => setLimit(e.target.value)}
            className="w-16 bg-transparent outline-none"
          />
          MB
        </span>
        <button disabled={!(custom > 0)} className={`button border border-edge ${custom > 0 ? "button-next" : ""}`}>
          Compress
        </button>
      </form>
      {changesFormat && (
        <p className="text-dim">
          {kind === "video"
            ? "The smaller copy will be an mp4."
            : kind === "audio"
              ? "The smaller copy will be an mp3."
              : "Some images will be saved as webp or jpg, which are much smaller."}
        </p>
      )}
    </div>
  );
}

export function TrimPanel({ files, onStart }: PanelProps) {
  const file = files[0];
  const audio = kindOfFile(file) === "audio";
  const player = useRef<HTMLMediaElement>(null);
  const [playable, setPlayable] = useState(true);
  const [duration, setDuration] = useState(0);
  const [start, setStart] = useState("0:00");
  const [end, setEnd] = useState("");
  const [mute, setMute] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    openMedia(file, controller.signal)
      .then((media) => {
        if (controller.signal.aborted) return;
        setDuration(media.duration);
        setEnd(formatTime(media.duration));
      })
      .catch((e) => !controller.signal.aborted && setError(e.message));
    return () => controller.abort();
  }, [file]);

  if (error) return <Failure message={error} />;
  if (!duration) return <Progress label="Opening it" />;

  const from = parseTime(start);
  const until = parseTime(end);
  const problem =
    from === null || until === null
      ? "Write times like 1:15 or 0:02.5"
      : from >= until
        ? "The end has to come after the start"
        : from >= duration
          ? `This is only ${formatTime(duration)} long`
          : "";
  const last = Math.min(until ?? 0, duration);
  const length = last - (from ?? 0);
  const trimmed = !problem && length < duration - 0.1;
  const ready = !problem && (trimmed || mute);

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ready) return;
        const title = trimmed ? `Trim to ${formatTime(length)}` : "Remove the sound";
        onStart(title, trimTo({ start: from!, end: last, mute }), "clips");
      }}
    >
      {playable ? (
        <Player file={file} audio={audio} player={player} onReady={setPlayable} />
      ) : (
        <p className="text-dim">This browser can&apos;t play this file, but you can still type the times.</p>
      )}
      <div className="flex flex-wrap gap-x-8 gap-y-3">
        {(
          [
            ["Start", start, setStart],
            ["End", end, setEnd],
          ] as const
        ).map(([name, value, set]) => (
          <div key={name} className="flex items-center gap-3">
            <label className="field">
              <span className="text-dim">{name}</span>
              <input
                value={value}
                onChange={(e) => set(e.target.value)}
                aria-invalid={!!problem}
                className="w-20 bg-transparent outline-none"
              />
            </label>
            {playable && (
              <button
                type="button"
                onClick={() => set(formatTime(player.current?.currentTime ?? 0))}
                className="text-button"
                aria-label={`${name} at the player's position`}
              >
                {name} here
              </button>
            )}
          </div>
        ))}
      </div>
      {!audio && (
        <label className="flex w-fit items-center gap-3 min-h-9 cursor-pointer">
          <input type="checkbox" checked={mute} onChange={(e) => setMute(e.target.checked)} className="size-4 accent-ink" />
          Remove the sound
        </label>
      )}
      <div className="flex flex-wrap items-center gap-4">
        <button disabled={!ready} className={`button border border-edge ${ready ? "button-next" : ""}`}>
          {trimmed ? `Save ${formatTime(length)} clip` : mute ? "Save without sound" : "Save clip"}
        </button>
        <span role="status" className={problem ? "text-fail" : "text-dim"}>
          {problem || (trimmed ? "" : `${formatTime(duration)} long`)}
        </span>
      </div>
    </form>
  );
}

const SIZES = [100, 75, 50, 25];
const SHAPES = [
  ["Off", null],
  ["Free", 0],
  ["Square", 1],
  ["4:3", 4 / 3],
  ["16:9", 16 / 9],
  ["9:16", 9 / 16],
] as const;

export function ResizePanel({ files, onStart }: PanelProps) {
  const single = files.length === 1 ? files[0] : null;
  const preview = useImagePreview(single);
  const [percent, setPercent] = useState(100);
  const [longest, setLongest] = useState("");
  const [shape, setShape] = useState<string>("Off");
  const [crop, setCrop] = useState<Rect | null>(null);

  const side = Math.round(Number(longest));
  const custom = side > 0;
  const ready = custom || percent < 100 || !!crop;

  let width = 0;
  let height = 0;
  if (preview) {
    width = preview.width * (crop?.w ?? 1);
    height = preview.height * (crop?.h ?? 1);
    const factor = custom ? Math.min(1, side / Math.max(width, height)) : percent / 100;
    width = Math.max(1, Math.round(width * factor));
    height = Math.max(1, Math.round(height * factor));
  }
  // In fractions of the image, a square on a wide picture isn't square
  const ratioOf = (pixels: number) => (preview ? (pixels * preview.height) / preview.width : pixels);
  const ratio = ratioOf(SHAPES.find(([name]) => name === shape)?.[1] ?? 0);

  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ready) return;
        onStart(
          crop && !custom && percent === 100 ? "Crop" : "Resize",
          resizeTo({
            crop: crop ?? undefined,
            longest: custom ? side : undefined,
            scale: custom ? undefined : percent / 100,
          }),
          "resized images"
        );
      }}
    >
      {preview && (
        <CropBox src={preview.url} rect={crop} ratio={ratio} onChange={setCrop} />
      )}
      {single && preview && (
        <Segments
          label="Crop"
          options={SHAPES.map(([name]) => name)}
          value={shape}
          onChange={(name) => {
            setShape(name);
            const pixels = SHAPES.find(([n]) => n === name)![1];
            setCrop(pixels === null ? null : centredRect(ratioOf(pixels)));
          }}
        />
      )}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <Segments
          label="Size"
          options={SIZES.map((s) => `${s}%`)}
          value={custom ? "" : `${percent}%`}
          onChange={(name) => {
            setPercent(parseInt(name));
            setLongest("");
          }}
        />
        <label className="field">
          <span className="text-dim">Longest side</span>
          <input
            type="number"
            min="1"
            inputMode="numeric"
            value={longest}
            onChange={(e) => setLongest(e.target.value)}
            className="w-16 bg-transparent outline-none"
          />
          px
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <button disabled={!ready} className={`button border border-edge ${ready ? "button-next" : ""}`}>
          {single ? "Save image" : `Save ${files.length} images`}
        </button>
        {width > 0 && <span className="text-dim">{width} × {height} px</span>}
      </div>
    </form>
  );
}

function Segments({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: string[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-1">
      <span className="text-dim mr-3">{label}</span>
      {options.map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={option === value}
          onClick={() => onChange(option)}
          className="segment"
        >
          {option}
        </button>
      ))}
    </div>
  );
}

const CORNERS: Corner[] = ["nw", "ne", "sw", "se"];
const KEYS: Record<string, [number, number]> = {
  ArrowLeft: [-0.01, 0],
  ArrowRight: [0.01, 0],
  ArrowUp: [0, -0.01],
  ArrowDown: [0, 0.01],
};

function CropBox({
  src,
  rect,
  ratio,
  onChange,
}: {
  src: string;
  rect: Rect | null;
  ratio: number;
  onChange: (rect: Rect) => void;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; from: Rect; corner: Corner | null } | null>(null);

  const begin = (corner: Corner | null) => (e: React.PointerEvent) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, from: rect!, corner };
  };
  const move = (e: React.PointerEvent) => {
    if (!drag.current || !frame.current) return;
    const { x, y, from, corner } = drag.current;
    const dx = (e.clientX - x) / frame.current.clientWidth;
    const dy = (e.clientY - y) / frame.current.clientHeight;
    onChange(corner ? resizeRect(from, corner, dx, dy, ratio) : moveRect(from, dx, dy));
  };
  const end = () => (drag.current = null);

  return (
    <div ref={frame} className="relative w-fit overflow-hidden rounded-md select-none">
      <img src={src} alt="" draggable={false} className="block max-h-96 max-w-full" />
      {rect && (
        <div
          role="group"
          tabIndex={0}
          aria-label="Crop area. Arrow keys move it; hold Shift to resize it."
          className="crop"
          style={{
            left: `${rect.x * 100}%`,
            top: `${rect.y * 100}%`,
            width: `${rect.w * 100}%`,
            height: `${rect.h * 100}%`,
          }}
          onPointerDown={begin(null)}
          onPointerMove={move}
          onPointerUp={end}
          onPointerCancel={end}
          onKeyDown={(e) => {
            const step = KEYS[e.key];
            if (!step) return;
            e.preventDefault();
            onChange(e.shiftKey ? resizeRect(rect, "se", ...step, ratio) : moveRect(rect, ...step));
          }}
        >
          {CORNERS.map((corner) => (
            <span
              key={corner}
              className={`crop-corner crop-${corner}`}
              onPointerDown={begin(corner)}
              onPointerMove={move}
              onPointerUp={end}
              onPointerCancel={end}
            />
          ))}
        </div>
      )}
    </div>
  );
}
