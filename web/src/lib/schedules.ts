"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, call } from "./api/client";
import type { RsvpRow, RsvpStatus, Schedule, ScheduleIn, SchedulePatch } from "./api/types";

export const scheduleKeys = {
  all: ["schedules"] as const,
  range: (from: string, to: string) => ["schedules", "range", from, to] as const,
  one: (id: string) => ["schedules", "one", id] as const,
  rsvps: (id: string) => ["schedules", "one", id, "rsvps"] as const,
};

export const TYPE_LABEL: Record<Schedule["type"], string> = {
  training: "팀 훈련",
  friendly: "친선전",
  match: "공식 경기",
  etc: "기타",
};
export const RSVP_LABEL: Record<RsvpStatus, string> = { going: "참석", maybe: "미정", not_going: "불참" };

/** Schedules starting in [from, to): mine and my teams' (the server's RLS decides). */
export function useSchedules(from: Date, to: Date) {
  const f = from.toISOString();
  const t = to.toISOString();
  return useQuery({
    queryKey: scheduleKeys.range(f, t),
    queryFn: () => call<Schedule[]>(api.GET("/schedules", { params: { query: { from: f, to: t } } })),
  });
}

export function useSchedule(id: string | null) {
  return useQuery({
    queryKey: scheduleKeys.one(id ?? ""),
    queryFn: () => call<Schedule>(api.GET("/schedules/{schedule_id}", { params: { path: { schedule_id: id! } } })),
    enabled: !!id,
  });
}

export function useRsvps(id: string | null, enabled: boolean) {
  return useQuery({
    queryKey: scheduleKeys.rsvps(id ?? ""),
    queryFn: () => call<RsvpRow[]>(api.GET("/schedules/{schedule_id}/rsvps", { params: { path: { schedule_id: id! } } })),
    enabled: !!id && enabled,
  });
}

export function useSetRsvp(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (status: RsvpStatus) =>
      call(api.PUT("/schedules/{schedule_id}/rsvp", { params: { path: { schedule_id: id } }, body: { status } })),
    onSuccess: () => qc.invalidateQueries({ queryKey: scheduleKeys.all }),
  });
}

export function useSaveSchedule(id: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: ScheduleIn) =>
      id
        ? call<Schedule>(api.PATCH("/schedules/{schedule_id}", { params: { path: { schedule_id: id } }, body: body as SchedulePatch }))
        : call<Schedule>(api.POST("/schedules", { body })),
    onSuccess: (s) => {
      qc.setQueryData(scheduleKeys.one(s.id), s);
      return qc.invalidateQueries({ queryKey: scheduleKeys.all });
    },
  });
}

export function useDeleteSchedule(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => call(api.DELETE("/schedules/{schedule_id}", { params: { path: { schedule_id: id } } })),
    onSuccess: () => {
      qc.removeQueries({ queryKey: scheduleKeys.one(id) });
      return qc.invalidateQueries({ queryKey: scheduleKeys.all });
    },
  });
}

/** What a list row shows on the right: 참석 / 응답 필요 / 마감 / 개인. */
export function rowBadge(s: Schedule, now = new Date()): { text: string; tone: "done" | "todo" | "muted" } | null {
  if (!s.team_id) return { text: "개인", tone: "muted" };
  if (s.my_rsvp) return { text: RSVP_LABEL[s.my_rsvp], tone: s.my_rsvp === "going" ? "done" : "muted" };
  if (new Date(s.start_at) < now) return null;
  if (s.rsvp_deadline && new Date(s.rsvp_deadline) < now) return { text: "마감", tone: "muted" };
  return { text: "응답 필요", tone: "todo" };
}
