"use client";

import { useCallback, useSyncExternalStore } from "react";
import type { Conditions, SavedItem, SavedItemIn, Session } from "./api/types";
import { PHASES, type Phase } from "./sessions";

// The training being built or edited. Kept in sessionStorage so opening a drill's detail page
// (or reloading) does not lose the edit; it ends when the tab closes or the session is saved.
const KEY = "laxmate.training-draft";

export type DraftItem = {
  key: string;
  drill_id: string;
  phase: Phase;
  minutes: number;
  coaching_point: string | null;
  is_locked: boolean;
  source: "generated" | "picked" | "swapped";
};

export type Draft = {
  sessionId: string | null;
  title: string;
  savedTitle: string | null;
  teamId: string | null;
  teamName: string | null;
  conditions: Conditions;
  generatedBy: "rule" | "rule_llm";
  /** the LLM was asked but the rules answered (timeout, bad answer, not set up) */
  llmFellBack: boolean;
  items: DraftItem[];
  dirty: boolean;
};

const listeners = new Set<() => void>();
let cache: { raw: string | null; value: Draft | null } = { raw: null, value: null };

function read(): Draft | null {
  let raw: string | null = null;
  try {
    raw = sessionStorage.getItem(KEY);
  } catch {
    raw = null;
  }
  if (raw !== cache.raw) {
    let value: Draft | null = null;
    try {
      value = raw ? (JSON.parse(raw) as Draft) : null;
    } catch {
      value = null;
    }
    cache = { raw, value };
  }
  return cache.value;
}

export function writeDraft(d: Draft | null) {
  try {
    if (d) sessionStorage.setItem(KEY, JSON.stringify(d));
    else sessionStorage.removeItem(KEY);
  } catch {
    /* private mode: the draft lives only in memory below */
    cache = { raw: d ? JSON.stringify(d) : null, value: d };
  }
  listeners.forEach((l) => l());
}

export function useDraft() {
  const draft = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    read,
    () => null,
  );
  const update = useCallback((fn: (d: Draft) => Draft) => {
    const cur = read();
    if (cur) writeDraft({ ...fn(cur), dirty: true });
  }, []);
  return { draft, update };
}

let counter = 0;
export function itemKey() {
  counter += 1;
  return `${Date.now().toString(36)}-${counter}`;
}

type ItemLike = Pick<SavedItem, "drill_id" | "phase" | "minutes"> & Partial<Pick<SavedItem, "coaching_point" | "is_locked" | "source">>;

export function toDraftItems(items: ItemLike[]): DraftItem[] {
  return items.map((i) => ({
    key: itemKey(),
    drill_id: i.drill_id,
    phase: i.phase,
    minutes: i.minutes,
    coaching_point: i.coaching_point ?? null,
    is_locked: i.is_locked ?? false,
    source: i.source ?? "generated",
  }));
}

export function fromSession(s: Session): Draft {
  return {
    sessionId: s.id,
    title: s.title,
    savedTitle: s.title,
    teamId: s.team_id,
    teamName: s.team_name,
    conditions: s.conditions,
    generatedBy: s.generated_by,
    llmFellBack: false,
    items: toDraftItems(s.items),
    dirty: false,
  };
}

export function toSavedItems(items: DraftItem[]): SavedItemIn[] {
  return items.map(({ drill_id, phase, minutes, coaching_point, is_locked, source }) => ({
    drill_id,
    phase,
    minutes,
    coaching_point,
    is_locked,
    source,
  }));
}

/** Items in phase order (warm-up, main, cool-down), keeping the order inside each phase. */
export function byPhase(items: DraftItem[]) {
  // The game phase exists only when the session has game drills.
  return PHASES.map((phase) => ({ phase, items: items.filter((i) => i.phase === phase) })).filter(
    (g) => g.phase !== "game" || g.items.length > 0,
  );
}

/** Move one item up or down inside its own phase. */
export function moveItem(items: DraftItem[], key: string, dir: -1 | 1): DraftItem[] {
  const groups = byPhase(items);
  for (const g of groups) {
    const i = g.items.findIndex((x) => x.key === key);
    if (i < 0) continue;
    const j = i + dir;
    if (j < 0 || j >= g.items.length) return items;
    const next = [...g.items];
    [next[i], next[j]] = [next[j]!, next[i]!];
    g.items = next;
  }
  return groups.flatMap((g) => g.items);
}

export function totalMinutes(items: DraftItem[]) {
  return items.reduce((n, i) => n + i.minutes, 0);
}

/** Problems that would stop the server from saving, written for people. */
export function draftProblems(items: DraftItem[]): string[] {
  const out: string[] = [];
  for (const p of PHASES) if (p !== "game" && !items.some((i) => i.phase === p)) out.push("워밍업·메인·쿨다운에 드릴이 하나 이상 있어야 해요");
  if (items.length < 3) out.push("드릴이 3개 이상 있어야 저장할 수 있어요");
  if (new Set(items.map((i) => i.drill_id)).size !== items.length) out.push("같은 드릴이 두 번 들어 있어요");
  return [...new Set(out)];
}
