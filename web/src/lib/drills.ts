"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, call } from "./api/client";
import type { Area, DrillCard, DrillDetail } from "./api/types";

export const drillKeys = {
  all: ["drills"] as const,
  list: ["drills", "list"] as const,
  one: (id: string) => ["drills", "one", id] as const,
};

/** Every reviewed drill, compact. Search and filters run here, not on the server. */
export function useDrills() {
  return useQuery({
    queryKey: drillKeys.list,
    queryFn: () => call<DrillCard[]>(api.GET("/drills")),
    staleTime: 30 * 60_000,
  });
}

export function useDrill(id: string | null) {
  return useQuery({
    queryKey: drillKeys.one(id ?? ""),
    queryFn: () => call<DrillDetail>(api.GET("/drills/{drill_id}", { params: { path: { drill_id: id! } } })),
    enabled: !!id,
    staleTime: 30 * 60_000,
  });
}

export function useToggleSaved() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, saved }: { id: string; saved: boolean }) => {
      const params = { params: { path: { drill_id: id } } };
      return call(saved ? api.PUT("/drills/{drill_id}/save", params) : api.DELETE("/drills/{drill_id}/save", params));
    },
    onMutate: ({ id, saved }) => {
      // Show the bookmark right away; the list and the detail both carry the flag.
      qc.setQueryData<DrillCard[]>(drillKeys.list, (rows) => rows?.map((r) => (r.id === id ? { ...r, saved } : r)));
      qc.setQueryData<DrillDetail>(drillKeys.one(id), (d) => (d ? { ...d, saved } : d));
    },
    onError: () => qc.invalidateQueries({ queryKey: drillKeys.all }),
  });
}

export const AREA_LABEL: Record<Area, string> = {
  fundamentals: "기본기",
  offense: "공격",
  defense: "수비",
  agility: "어질리티",
  clear: "클리어",
  ride: "라이드",
  goalie: "골리",
  game: "게임형",
  warmup_recovery: "워밍업·회복",
  draw_faceoff: "드로우",
};
/** Order of the area chips: what coaches pick most often first. */
export const AREAS: Area[] = ["fundamentals", "offense", "defense", "clear", "ride", "goalie", "game", "agility", "warmup_recovery", "draw_faceoff"];

export const STAGE_LABEL = { easy: "쉬움", standard: "기본", hard: "어려움" } as const;
export const HAND_LABEL = { right: "오른손", left: "왼손" } as const;
export const CONTACT_LABEL = { none: "없음", limited: "중간", full: "높음" } as const;
export const SPACE_LABEL = { small: "좁은 공간", half: "절반 코트", full: "전체 코트" } as const;
export const SCOPE_LABEL = { common: "남녀 공통", men: "남자", women: "여자" } as const;

export function players(d: Pick<DrillCard, "min_players" | "max_players">) {
  return d.min_players === d.max_players ? `${d.min_players}명` : `${d.min_players}–${d.max_players}명`;
}

/** "5–7명 · 12분 · 난이도 3" */
export function drillMeta(d: DrillCard) {
  return [players(d), `${d.default_minutes}분`, d.level ? `난이도 ${d.level}` : null].filter(Boolean).join(" · ");
}

export type DrillFilter = {
  q: string;
  area: Area | null;
  savedOnly: boolean;
  /** show easy/hard and other-hand versions next to their base drill */
  variants: boolean;
  /** people available; drills that fit this many */
  people: number | null;
  levels: number[];
  noGoalie: boolean;
};

export const NO_FILTER: DrillFilter = { q: "", area: null, savedOnly: false, variants: false, people: null, levels: [], noGoalie: false };

export function filterCount(f: DrillFilter) {
  return (f.variants ? 1 : 0) + (f.people ? 1 : 0) + (f.levels.length ? 1 : 0) + (f.noGoalie ? 1 : 0);
}

function norm(s: string) {
  return s.toLowerCase().replace(/\s+/g, "");
}

export function applyFilter(rows: DrillCard[], f: DrillFilter) {
  const q = norm(f.q);
  return rows.filter((d) => {
    if (f.savedOnly && !d.saved) return false;
    if (!f.variants && d.base_drill_id && !f.q) return false;
    if (f.area && d.area !== f.area) return false;
    if (f.people && (d.min_players > f.people || d.max_players < f.people)) return false;
    if (f.levels.length && !(d.level && f.levels.includes(d.level))) return false;
    if (f.noGoalie && d.requires_goalie) return false;
    if (q) {
      const hay = norm([d.name, d.purpose ?? "", ...d.skills, d.area ? AREA_LABEL[d.area] : ""].join(" "));
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

/** "(Left Hand)" and the like are already shown as badges. */
export function shortName(name: string) {
  return name.replace(/\s*\((Left|Right) Hand\)\s*$/i, "").replace(/\s*\((Easy|Hard|Easier|Harder)\)\s*$/i, "");
}
