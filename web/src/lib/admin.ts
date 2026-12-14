"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, call } from "./api/client";
import type { AdminDrill, AdminDrills, ReviewIn } from "./api/types";
import { STAGE_LABEL } from "./drills";

export const adminKeys = { me: ["admin", "me"] as const, drills: ["admin", "drills"] as const };

/** Whether the signed-in person is a service admin (app_admins). */
export function useIsAdmin() {
  return useQuery({
    queryKey: adminKeys.me,
    queryFn: () => call<{ is_admin: boolean }>(api.GET("/admin/me")),
    staleTime: 5 * 60_000,
  });
}

export function useAdminDrills(enabled: boolean) {
  return useQuery({ queryKey: adminKeys.drills, queryFn: () => call<AdminDrills>(api.GET("/admin/drills")), enabled });
}

export function useReview() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: ReviewIn }) =>
      call<null>(api.POST("/admin/drills/{drill_id}/review", { params: { path: { drill_id: id } }, body })),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: adminKeys.drills });
      void qc.invalidateQueries({ queryKey: ["drills"] });
    },
  });
}

export const REVIEW_LABEL = { draft: "초안", in_review: "검수 중", approved: "승인" } as const;

/** "쉬움·기본·어려움", "오른·왼", "여자 규칙" — what the drill comes in. */
export function variantText(d: AdminDrill): string {
  if (d.base_drill_id) return `변형 · ${STAGE_LABEL[d.stage]}${d.hand === "left" ? " · 왼손" : ""}`;
  const parts: string[] = [];
  const stages = (["easy", "standard", "hard"] as const).filter((s) => d.variants.some((v) => v.stage === s));
  if (stages.length > 1) parts.push(stages.map((s) => STAGE_LABEL[s]).join("·"));
  if (d.variants.some((v) => v.hand === "left")) parts.push("오른·왼");
  if (d.gender_scope === "women") parts.push("여자 규칙");
  if (d.gender_scope === "men") parts.push("남자 규칙");
  return parts.join(" / ") || "—";
}

/** The list as a CSV file (Excel opens UTF-8 with the BOM). */
export function drillsCsv(rows: AdminDrill[]): string {
  const head = ["id", "name", "area", "level", "stage", "hand", "base_drill_id", "status", "min_players", "max_players", "reviewer", "reviewed_at"];
  const esc = (v: unknown) => {
    const s = v == null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = rows.map((d) =>
    [d.id, d.name, d.area, d.level, d.stage, d.hand, d.base_drill_id, d.review_status, d.min_players, d.max_players, d.reviewer_name, d.reviewed_at].map(esc).join(","),
  );
  return "﻿" + [head.join(","), ...lines].join("\n");
}
