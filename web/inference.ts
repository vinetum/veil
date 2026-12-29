import { useEffect, useState, useSyncExternalStore } from "react";
import { limit, type Span } from "../core/detect";

export type Status = {
  state: "loading" | "ready" | "failed";
  progress: number;
};
let status: Status = { state: "loading", progress: 0 };
export const currentStatus = () => status;
const listeners = new Set<() => void>();
const pending = new Map<number, (spans: Span[]) => void>();
let worker: Worker | undefined;
let sequence = 0;
function publish(next: Status) {
  status = next;
  for (const listener of listeners) listener();
}
function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
function init() {
  const downloaded = new Map<string, number>();
  const watchdog = window.setTimeout(fail, 45000);
  function fail() {
    window.clearTimeout(watchdog);
    worker?.terminate();
    worker = undefined;
    pending.clear();
    publish({ state: "failed", progress: 0 });
  }
  try {
    worker = new Worker(new URL("./detector.worker.ts", import.meta.url), {
      type: "module",
    });
    worker.onerror = fail;
    worker.onmessageerror = fail;
    worker.onmessage = ({ data }) => {
      switch (data.kind) {
        case "progress":
          downloaded.set(data.file, data.loaded);
          publish({
            state: "loading",
            progress: Math.min(
              99,
              Math.floor(
                ([...downloaded.values()].reduce((a, b) => a + b, 0) /
                  7922830) *
                  100,
              ),
            ),
          });
          break;
        case "ready":
          window.clearTimeout(watchdog);
          publish({ state: "ready", progress: 100 });
          break;
        case "result":
          pending.get(data.id)?.(data.spans);
          pending.delete(data.id);
          break;
        default:
          fail();
      }
    };
  } catch {
    fail();
  }
  return fail;
}
const unavailable = init();
const empty: Span[] = [];

// Results are valid only for this draft object. A -> B -> A cannot resurrect
// the first draft's token map or re-enable a stale clipboard action.
export function useDetection(draft: { text: string }, delay = 180) {
  const model = useSyncExternalStore(subscribe, currentStatus);
  const [result, setResult] = useState<{
    draft: object;
    state: Status["state"];
    spans: Span[];
  }>();
  const valid =
    draft.text.length <= limit &&
    draft.text.isWellFormed() &&
    !!draft.text.trim();
  useEffect(() => {
    setResult(undefined);
    if (!valid || model.state === "loading") return;
    const id = ++sequence;
    let timeout: number;
    const timer = window.setTimeout(() => {
      if (model.state === "failed") {
        setResult({ draft, state: model.state, spans: empty });
        return;
      }
      pending.set(id, (spans) => {
        window.clearTimeout(timeout);
        setResult({ draft, spans, state: model.state });
      });
      timeout = window.setTimeout(unavailable, 15000);
      worker?.postMessage({ id, text: draft.text });
    }, delay);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(timeout);
      pending.delete(id);
    };
  }, [draft, valid, model.state, delay]);
  const current = result?.draft === draft && result.state === model.state;
  return {
    model,
    pending: valid && !current,
    spans: current ? result.spans : empty,
  };
}
