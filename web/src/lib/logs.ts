"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, call } from "./api/client";
import type { Feedback, Log, LogListItem, LogPatch, Stats } from "./api/types";

export const logKeys = {
  all: ["logs"] as const,
  list: ["logs", "list"] as const,
  one: (id: string) => ["logs", "one", id] as const,
  stats: (period: string) => ["logs", "stats", period] as const,
};

export function useLogs() {
  return useQuery({ queryKey: logKeys.list, queryFn: () => call<LogListItem[]>(api.GET("/logs", { params: { query: { limit: 50 } } })) });
}

export function useLog(id: string | null) {
  return useQuery({
    queryKey: logKeys.one(id ?? ""),
    queryFn: () => call<Log>(api.GET("/logs/{log_id}", { params: { path: { log_id: id! } } })),
    enabled: !!id,
  });
}

export function useStats(period: "week" | "month" | "all") {
  return useQuery({
    queryKey: logKeys.stats(period),
    queryFn: () => call<Stats>(api.GET("/stats", { params: { query: { period } } })),
  });
}

export function useUpdateLog(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: LogPatch) => call<Log>(api.PATCH("/logs/{log_id}", { params: { path: { log_id: id } }, body })),
    onSuccess: (log) => {
      qc.setQueryData(logKeys.one(id), log);
      void qc.invalidateQueries({ queryKey: logKeys.all });
    },
  });
}

export function useFeedback(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => call<Feedback>(api.POST("/logs/{log_id}/feedback", { params: { path: { log_id: id } } })),
    onSuccess: (feedback) => qc.setQueryData<Log>(logKeys.one(id), (l) => (l ? { ...l, feedback } : l)),
  });
}

export function useDeleteLog() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => call(api.DELETE("/logs/{log_id}", { params: { path: { log_id: id } } })),
    onSuccess: () => qc.invalidateQueries({ queryKey: logKeys.all }),
  });
}

/** "72분", "1시간 5분" */
export function minutesText(min: number) {
  if (min < 60) return `${min}분`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h}시간 ${m}분` : `${h}시간`;
}

/** "4:32" for a timer */
export function clock(totalSeconds: number) {
  const s = Math.max(0, Math.round(totalSeconds));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}

/** Video length as YouTube shows it: 6:40, 1:02:05. */
export function videoLength(seconds: number) {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}
