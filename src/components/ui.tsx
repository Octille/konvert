"use client";

import { useEffect, useRef, useState } from "react";

export interface Choice {
  id: string;
  name: string;
  hint: string;
  group: string;
}

/** Every option is visible with a plain hint, so there's nothing to remember or open. */
export function ChoiceList({
  choices,
  suggested,
  onChoose,
}: {
  choices: Choice[];
  suggested?: string;
  onChoose: (id: string) => void;
}) {
  const suggestedRef = useRef<HTMLButtonElement>(null);

  // Lets you press Enter for the suggested option, unless you're busy elsewhere
  useEffect(() => {
    const active = document.activeElement;
    const idle =
      active instanceof HTMLInputElement
        ? active.id === "prompt" && !active.value
        : !active?.matches("a, button, summary, ul, video, audio");
    if (idle) suggestedRef.current?.focus({ preventScroll: true });
  }, []);

  const suggestedName = choices.find((c) => c.id === suggested)?.name;
  const groups = [...new Set(choices.map((c) => c.group))];
  return (
    <div className="choices space-y-3">
      {groups.map((group) => (
        <div key={group} role="group" aria-label={group}>
          {groups.length > 1 && <p className="text-dim">{group}</p>}
          <div className="grid gap-x-2 sm:grid-cols-2 -mx-3">
            {choices
              .filter((c) => c.group === group)
              .map((c) => (
                <button
                  key={c.id}
                  ref={c.id === suggested ? suggestedRef : undefined}
                  onClick={(e) => {
                    // This button is about to go, so keep keyboard users in this panel
                    e.currentTarget.closest("section")?.focus({ preventScroll: true });
                    onChoose(c.id);
                  }}
                  className={`choice ${c.id === suggested ? "choice-next" : ""}`}
                >
                  <b>{c.name}</b>
                  <span>{c.hint}</span>
                </button>
              ))}
          </div>
        </div>
      ))}
      {suggestedName && <p className="enter-hint text-dim">Press Enter for {suggestedName}</p>}
    </div>
  );
}

/** A percentage when we know it; otherwise a spinner that counts seconds so it never looks stuck. */
export function Progress({ label, percent }: { label: string; percent?: number }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  if (percent === undefined)
    return (
      <p className="spinner">
        {label}
        {seconds >= 3 && <span aria-hidden className="text-dim"> {seconds}s</span>}
      </p>
    );
  return (
    <div>
      <p className="flex justify-between gap-4 mb-1">
        <span>{label}</span>
        <span aria-hidden>{percent}%</span>
      </p>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        className="meter"
      >
        <div style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

export function Failure({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert">
      <p className="text-fail break-words">
        <b>Error:</b> {message}
      </p>
      {onRetry && (
        <button onClick={onRetry} className="text-button">
          Try again
        </button>
      )}
    </div>
  );
}

/** Source on the left, what it can become on the right. */
export function Job({
  label,
  source,
  title,
  heading = title,
  onRemove,
  children,
}: {
  label: string;
  source: React.ReactNode;
  title: string;
  /** Shown instead of the title, for jobs with tabs */
  heading?: React.ReactNode;
  onRemove: () => void;
  children: React.ReactNode;
}) {
  return (
    <li className="entry border-t border-line py-8">
      <div className="grid gap-8 md:grid-cols-[1fr_2fr]">
        <section className="min-w-0 flex flex-col gap-3" aria-label={label}>
          <h2 className="font-medium break-words line-clamp-3">{label}</h2>
          <div className="min-w-0">{source}</div>
          <button onClick={onRemove} className="text-button self-start" aria-label={`Remove ${label}`}>
            Remove
          </button>
        </section>
        <section tabIndex={-1} className="min-w-0 outline-none" aria-label={title}>
          {typeof heading === "string" ? (
            heading && <h2 className="mb-3 text-dim">{heading}</h2>
          ) : (
            <div className="mb-5">{heading}</div>
          )}
          {children}
        </section>
      </div>
    </li>
  );
}

export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: T[];
  value: T;
  onChange: (tab: T) => void;
}) {
  const row = useRef<HTMLDivElement>(null);
  const [marker, setMarker] = useState({ left: 0, width: 0 });

  useEffect(() => {
    const place = () => {
      const tab = row.current?.querySelector<HTMLElement>("[aria-selected=true]");
      if (tab) setMarker({ left: tab.offsetLeft, width: tab.offsetWidth });
    };
    place();
    void document.fonts.ready.then(place);
  }, [value]);

  return (
    <div
      ref={row}
      role="tablist"
      className="relative flex gap-6 border-b border-line"
      onKeyDown={(e) => {
        const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
        if (!step) return;
        const next = (tabs.indexOf(value) + step + tabs.length) % tabs.length;
        onChange(tabs[next]);
        row.current?.querySelectorAll<HTMLElement>("[role=tab]")[next].focus();
      }}
    >
      {tabs.map((tab) => (
        <button
          key={tab}
          role="tab"
          aria-selected={tab === value}
          tabIndex={tab === value ? 0 : -1}
          onClick={() => onChange(tab)}
          className="tab"
        >
          {tab}
        </button>
      ))}
      <span aria-hidden className="tab-marker" style={{ left: marker.left, width: marker.width }} />
    </div>
  );
}

export function save(href: string, filename = "") {
  const a = document.createElement("a");
  a.href = href;
  a.download = filename;
  a.click();
}
