"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, call } from "./api/client";
import type { Conditions, GenerateOut, SavedItem, SavedItemIn, Session, SessionSummary } from "./api/types";
import { scheduleKeys } from "./schedules";

export const sessionKeys = {
  all: ["sessions"] as const,
  list: (teamId: string | null) => ["sessions", "list", teamId ?? "personal"] as const,
  one: (id: string) => ["sessions", "one", id] as const,
};

/** My personal sessions, or one team's. */
export function useSessions(teamId: string | null, enabled = true) {
  return useQuery({
    queryKey: sessionKeys.list(teamId),
    queryFn: () =>
      call<SessionSummary[]>(api.GET("/sessions", { params: { query: teamId ? { team_id: teamId } : {} } })),
    enabled,
  });
}

export function useSession(id: string | null) {
  return useQuery({
    queryKey: sessionKeys.one(id ?? ""),
    queryFn: () => call<Session>(api.GET("/sessions/{session_id}", { params: { path: { session_id: id! } } })),
    enabled: !!id,
  });
}

export function useGenerate() {
  return useMutation({
    mutationFn: (body: { conditions: Conditions; use_llm?: boolean; seed?: number | null }) =>
      call<GenerateOut>(api.POST("/sessions/generate", { body: { use_llm: true, ...body } })),
  });
}

export function useRebuild() {
  return useMutation({
    mutationFn: (body: { conditions: Conditions; items: SavedItemIn[] }) =>
      call<{ items: SavedItem[] }>(api.POST("/sessions/rebuild", { body })),
  });
}

export function useAlternatives() {
  return useMutation({
    mutationFn: (body: { conditions: Conditions; items: SavedItemIn[]; index: number }) =>
      call<string[]>(api.POST("/sessions/alternatives", { body: { ...body, count: 5 } })),
  });
}

type SaveArgs = {
  id: string | null;
  title: string;
  teamId: string | null;
  conditions: Conditions;
  generatedBy: "rule" | "rule_llm";
  items: SavedItemIn[];
  titleChanged: boolean;
};

/** New session: one POST. Saved session: items, then the title if it changed. */
export function useSaveSession() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (a: SaveArgs): Promise<Session> => {
      if (!a.id) {
        return call<Session>(
          api.POST("/sessions", {
            body: { title: a.title, conditions: a.conditions, team_id: a.teamId, generated_by: a.generatedBy, items: a.items },
          }),
        );
      }
      const path = { params: { path: { session_id: a.id } } };
      let out = await call<Session>(api.PUT("/sessions/{session_id}/items", { ...path, body: { items: a.items } }));
      if (a.titleChanged) out = await call<Session>(api.PATCH("/sessions/{session_id}", { ...path, body: { title: a.title } }));
      return out;
    },
    onSuccess: (s) => {
      qc.setQueryData(sessionKeys.one(s.id), s);
      void qc.invalidateQueries({ queryKey: sessionKeys.all });
      void qc.invalidateQueries({ queryKey: scheduleKeys.all });
    },
  });
}

export function useDeleteSession() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => call(api.DELETE("/sessions/{session_id}", { params: { path: { session_id: id } } })),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: sessionKeys.all });
      void qc.invalidateQueries({ queryKey: scheduleKeys.all });
    },
  });
}

export const PHASES = ["warmup", "main", "game", "cooldown"] as const;
export type Phase = (typeof PHASES)[number];
export const PHASE_LABEL: Record<Phase, string> = { warmup: "워밍업", main: "메인", game: "게임", cooldown: "쿨다운" };

/** Rename a saved session or mark it as a template. */
export function usePatchSession() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; title?: string; is_template?: boolean }) =>
      call<Session>(api.PATCH("/sessions/{session_id}", { params: { path: { session_id: id } }, body })),
    onSuccess: (s) => {
      qc.setQueryData(sessionKeys.one(s.id), s);
      void qc.invalidateQueries({ queryKey: sessionKeys.all });
    },
  });
}
