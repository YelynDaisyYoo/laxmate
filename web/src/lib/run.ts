"use client";

import { useCallback, useSyncExternalStore } from "react";
import type { LogIn } from "./api/types";
import type { Phase } from "./sessions";

// Run mode keeps everything on the phone (localStorage) once it starts, so it keeps working with
// no signal and survives a reload or the browser being closed in the middle of training.
const KEY = "laxmate.run";

export type RunDrill = {
  drill_id: string;
  name: string;
  phase: Phase;
  minutes: number;
  meta: string;
  steps: { title: string | null; text: string }[];
  /** court diagram (drills.animation); missing in runs saved before diagrams existed */
  diagram?: unknown;
  coaching_points: string[];
  /** the coach's note for this slot in the session */
  note: string | null;
};

export type Run = {
  key: string;
  sessionId: string;
  scheduleId: string | null;
  title: string;
  teamName: string | null;
  drills: RunDrill[];
  index: number;
  startedAt: number;
  /** seconds spent on each drill so far (not counting the running stretch) */
  spent: number[];
  done: boolean[];
  /** when the current drill's clock last started; null while paused */
  runningSince: number | null;
  finishedAt: number | null;
};

const listeners = new Set<() => void>();
let cache: { raw: string | null; value: Run | null } = { raw: null, value: null };

function read(): Run | null {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    raw = cache.raw;
  }
  if (raw !== cache.raw) {
    try {
      cache = { raw, value: raw ? (JSON.parse(raw) as Run) : null };
    } catch {
      cache = { raw, value: null };
    }
  }
  return cache.value;
}

export function writeRun(r: Run | null) {
  const raw = r ? JSON.stringify(r) : null;
  try {
    if (raw) localStorage.setItem(KEY, raw);
    else localStorage.removeItem(KEY);
  } catch {
    /* storage full or blocked: keep it for this page */
  }
  cache = { raw, value: r };
  listeners.forEach((l) => l());
}

export function useRun() {
  const run = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    read,
    () => null,
  );
  const update = useCallback((fn: (r: Run) => Run) => {
    const cur = read();
    if (cur) writeRun(fn(cur));
  }, []);
  return { run, update };
}

export function newKey() {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Seconds on the current drill, including the running stretch. */
export function currentSeconds(r: Run, now = Date.now()) {
  const base = r.spent[r.index] ?? 0;
  // max(0): the screen's clock may lag the moment the drill was resumed by up to a second
  return base + (r.runningSince ? Math.max(0, now - r.runningSince) / 1000 : 0);
}

function stop(r: Run, now: number): Run {
  if (!r.runningSince) return r;
  const spent = [...r.spent];
  spent[r.index] = currentSeconds(r, now);
  return { ...r, spent, runningSince: null };
}

export const pause = (r: Run, now = Date.now()): Run => stop(r, now);
export const resume = (r: Run, now = Date.now()): Run => (r.runningSince || r.finishedAt ? r : { ...r, runningSince: now });

/** Move to the next drill. `completed` says whether the one being left was done or skipped. */
export function advance(r: Run, completed: boolean, now = Date.now()): Run {
  const s = stop(r, now);
  const done = [...s.done];
  done[s.index] = completed;
  if (s.index >= s.drills.length - 1) return { ...s, done, finishedAt: now };
  return { ...s, done, index: s.index + 1, runningSince: r.runningSince ? now : null };
}

export function back(r: Run, now = Date.now()): Run {
  if (r.index === 0) return r;
  const s = stop(r, now);
  return { ...s, index: s.index - 1, runningSince: r.runningSince ? now : null };
}

export function finish(r: Run, now = Date.now()): Run {
  const s = stop(r, now);
  return { ...s, finishedAt: now };
}

/** Minutes planned for the drills not yet reached, plus what is left of the current one. */
export function minutesLeft(r: Run, now = Date.now()) {
  const cur = r.drills[r.index];
  const left = cur ? Math.max(0, cur.minutes * 60 - currentSeconds(r, now)) : 0;
  return Math.ceil((left + r.drills.slice(r.index + 1).reduce((n, d) => n + d.minutes * 60, 0)) / 60);
}

export function totalPlanned(r: Run) {
  return r.drills.reduce((n, d) => n + d.minutes, 0);
}

export function toLogBody(r: Run): LogIn {
  const end = r.finishedAt ?? Date.now();
  return {
    session_id: r.sessionId,
    schedule_id: r.scheduleId,
    started_at: new Date(r.startedAt).toISOString(),
    ended_at: new Date(end).toISOString(),
    duration_seconds: Math.min(21600, Math.round((end - r.startedAt) / 1000)),
    client_key: r.key,
    drills: r.drills.map((d, i) => ({
      drill_id: d.drill_id,
      phase: d.phase,
      planned_minutes: d.minutes,
      actual_seconds: Math.min(21600, Math.round(r.spent[i] ?? 0)),
      completed: !!r.done[i],
    })),
  };
}
