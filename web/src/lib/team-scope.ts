"use client";

import { useCallback, useSyncExternalStore } from "react";
import type { MyTeam } from "./api/types";

// Which team the app is working for ("학교팀 · 운영진"), or personal mode. Kept per browser.
const KEY = "laxmate.scope";
const listeners = new Set<() => void>();

function read(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function useTeamScope(teams: MyTeam[] | undefined) {
  const stored = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    read,
    () => null,
  );
  const active = (teams ?? []).filter((t) => t.status === "active");
  const current =
    stored === "personal" ? null : (active.find((t) => t.team_id === stored) ?? active[0] ?? null);

  const choose = useCallback((teamId: string | null) => {
    try {
      localStorage.setItem(KEY, teamId ?? "personal");
    } catch {
      /* private mode: the choice lasts until reload */
    }
    listeners.forEach((l) => l());
  }, []);

  return { current, teams: active, choose };
}
