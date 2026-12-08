"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Skip } from "./files";
import type { Report } from "./tools";

export type Status<R> =
  | { state: "waiting" }
  | { state: "working"; label: string; percent?: number }
  | { state: "done"; result: R }
  | { state: "skipped" | "error"; message: string };

/**
 * Works through items one at a time. One failing doesn't stop the rest, and
 * cancelling or leaving stops everything. `finish` then gets all the results.
 */
export function useBatch<T, R, F>() {
  const [statuses, setStatuses] = useState<Status<R>[]>([]);
  const [finished, setFinished] = useState<Status<F> | null>(null);
  const abort = useRef<AbortController | null>(null);

  const reset = useCallback(() => {
    abort.current?.abort();
    setStatuses([]);
    setFinished(null);
  }, []);

  useEffect(() => () => abort.current?.abort(), []);

  const run = useCallback(
    async (
      items: T[],
      work: (item: T, signal: AbortSignal, report: Report, index: number) => Promise<R>,
      finish?: (results: R[], signal: AbortSignal, report: Report) => Promise<F | null>
    ) => {
      abort.current?.abort();
      const controller = new AbortController();
      const { signal } = controller;
      abort.current = controller;
      setStatuses(items.map(() => ({ state: "waiting" })));
      setFinished(null);
      const results: R[] = [];
      const release = markBusy();

      try {
        for (const [i, item] of items.entries()) {
          const update = (status: Status<R>) => {
            if (!signal.aborted) setStatuses((all) => all.map((s, n) => (n === i ? status : s)));
          };
          try {
            const report: Report = (label, percent) => update({ state: "working", label, percent });
            const result = await work(item, signal, report, i);
            results.push(result);
            update({ state: "done", result });
          } catch (error) {
            update(failure(error));
          }
          if (signal.aborted) return;
        }

        if (!finish || !results.length) return;
        const report: Report = (label, percent) => {
          if (!signal.aborted) setFinished({ state: "working", label, percent });
        };
        try {
          const result = await finish(results, signal, report);
          if (!signal.aborted) setFinished(result === null ? null : { state: "done", result });
        } catch (error) {
          if (!signal.aborted) setFinished(failure(error));
        }
      } finally {
        release();
      }
    },
    []
  );

  const started = statuses.length > 0;
  const running =
    statuses.some((s) => s.state === "waiting" || s.state === "working") ||
    finished?.state === "working";
  return { statuses, finished, started, running, run, reset };
}

function failure(error: unknown): { state: "skipped" | "error"; message: string } {
  return {
    state: error instanceof Skip ? "skipped" : "error",
    message: error instanceof Error ? error.message : "Something went wrong with this one.",
  };
}

// Lets the logo show that something, anywhere on the page, is still running
let busy = 0;
const listeners = new Set<() => void>();

export function markBusy(): () => void {
  const change = (by: number) => {
    busy += by;
    listeners.forEach((listen) => listen());
  };
  change(1);
  return () => change(-1);
}

export function useBusy(): boolean {
  return useSyncExternalStore(
    (listen) => {
      listeners.add(listen);
      return () => listeners.delete(listen);
    },
    () => busy > 0,
    () => false
  );
}
