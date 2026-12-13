"use client";

import { useEffect, useSyncExternalStore } from "react";
import { api, ApiError, call } from "./api/client";
import type { Log, LogIn, LogPatch } from "./api/types";

// Records finished in run mode wait here until the server has them. The field often has no
// signal, so a record is never sent only once: it stays until a send succeeds, and the server
// stores it once whatever happens (client_key).
const KEY = "laxmate.outbox";

export type Pending = {
  key: string;
  body: LogIn;
  /** set once the server has the record */
  logId: string | null;
  /** score/reflection changes made before the record was sent */
  patch: LogPatch | null;
  title: string;
  error: string | null;
};

const listeners = new Set<() => void>();
let cache: { raw: string | null; value: Pending[] } = { raw: null, value: [] };

function read(): Pending[] {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    raw = cache.raw;
  }
  if (raw !== cache.raw) {
    try {
      cache = { raw, value: raw ? (JSON.parse(raw) as Pending[]) : [] };
    } catch {
      cache = { raw, value: [] };
    }
  }
  return cache.value;
}

function write(items: Pending[]) {
  const raw = JSON.stringify(items);
  try {
    localStorage.setItem(KEY, raw);
  } catch {
    cache = { raw, value: items };
  }
  listeners.forEach((l) => l());
}

export function pendingList(): Pending[] {
  return read();
}

export function findPending(key: string): Pending | undefined {
  return read().find((p) => p.key === key);
}

export function addPending(p: Omit<Pending, "logId" | "patch" | "error">) {
  write([...read().filter((x) => x.key !== p.key), { ...p, logId: null, patch: null, error: null }]);
}

export function updatePending(key: string, fn: (p: Pending) => Pending) {
  write(read().map((p) => (p.key === key ? fn(p) : p)));
}

export function removePending(key: string) {
  write(read().filter((p) => p.key !== key));
}

let flushing: Promise<void> | null = null;

/** Send every record that the server does not have yet. Safe to call often. */
export function flushOutbox(onSent?: (log: Log) => void): Promise<void> {
  if (flushing) return flushing;
  flushing = (async () => {
    for (const p of read()) {
      try {
        let log: Log | null = null;
        if (!p.logId) {
          log = await call<Log>(api.POST("/logs", { body: { ...p.body, ...(p.patch ?? {}) } }));
          updatePending(p.key, (x) => ({ ...x, logId: log!.id, patch: null, error: null }));
        } else if (p.patch) {
          log = await call<Log>(api.PATCH("/logs/{log_id}", { params: { path: { log_id: p.logId } }, body: p.patch }));
          updatePending(p.key, (x) => ({ ...x, patch: null, error: null }));
        }
        if (log) onSent?.(log);
      } catch (e) {
        // No connection: try again later. A refusal (4xx) will not change by retrying, so show it.
        if (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 401) {
          updatePending(p.key, (x) => ({ ...x, error: e.message }));
        }
        if (!(e instanceof ApiError) || e.status === 0) break;
      }
    }
    // Sent and settled for two days: drop it from the phone. Until then the record screen can
    // still find the server's id by the key it was opened with.
    const cutoff = Date.now() - 2 * 86_400_000;
    write(read().filter((p) => !(p.logId && !p.patch && Date.parse(p.body.ended_at) < cutoff)));
  })().finally(() => {
    flushing = null;
  });
  return flushing;
}

export function useOutbox() {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    read,
    () => [] as Pending[],
  );
}

/** Mounted once: sends waiting records on start and whenever the phone comes back online. */
export function OutboxSync({ onSent }: { onSent?: (log: Log) => void }) {
  useEffect(() => {
    const run = () => void flushOutbox(onSent);
    run();
    window.addEventListener("online", run);
    const timer = window.setInterval(run, 60_000);
    return () => {
      window.removeEventListener("online", run);
      window.clearInterval(timer);
    };
  }, [onSent]);
  return null;
}
