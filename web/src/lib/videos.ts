"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, call } from "./api/client";
import type { Resolved, Video, VideoDetail, VideoIn, VideoPatch } from "./api/types";

export const videoKeys = {
  all: ["videos"] as const,
  list: (q: Record<string, string | undefined>) => ["videos", "list", q] as const,
  one: (id: string) => ["videos", "one", id] as const,
};

export type VideoScope = "all" | "team" | "mine";

export function useVideos(q: { team_id?: string; scope?: VideoScope; kind?: "video" | "playlist"; schedule_id?: string }, enabled = true) {
  return useQuery({
    queryKey: videoKeys.list(q),
    queryFn: () => call<Video[]>(api.GET("/videos", { params: { query: { ...q, limit: 100 } } })),
    enabled,
  });
}

export function useVideo(id: string | null) {
  return useQuery({
    queryKey: videoKeys.one(id ?? ""),
    queryFn: () => call<VideoDetail>(api.GET("/videos/{video_id}", { params: { path: { video_id: id! } } })),
    enabled: !!id,
  });
}

export function useResolve() {
  return useMutation({ mutationFn: (url: string) => call<Resolved>(api.POST("/videos/resolve", { body: { url } })) });
}

export function useAddVideo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: VideoIn) => call<Video>(api.POST("/videos", { body })),
    onSuccess: () => qc.invalidateQueries({ queryKey: videoKeys.all }),
  });
}

export function useUpdateVideo(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: VideoPatch) => call<Video>(api.PATCH("/videos/{video_id}", { params: { path: { video_id: id } }, body })),
    onSuccess: () => qc.invalidateQueries({ queryKey: videoKeys.all }),
  });
}

export function useDeleteVideo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => call(api.DELETE("/videos/{video_id}", { params: { path: { video_id: id } } })),
    onSuccess: () => qc.invalidateQueries({ queryKey: videoKeys.all }),
  });
}

/** The server's embed address (privacy-enhanced host), or one item of a playlist. */
export function embedSrc(v: Pick<Video, "embed_url">, videoId?: string) {
  return videoId ? `https://www.youtube-nocookie.com/embed/${videoId}` : v.embed_url;
}

/** "2026-12" → "12월" (or "2025년 12월" for another year) */
export function monthLabel(ym: string, thisYear = new Date().getFullYear()) {
  const [y, m] = ym.split("-").map(Number);
  return y === thisYear ? `${m}월` : `${y}년 ${m}월`;
}

export function byMonth(items: Video[]) {
  const map = new Map<string, Video[]>();
  for (const v of items) {
    const k = v.recorded_on.slice(0, 7);
    map.set(k, [...(map.get(k) ?? []), v]);
  }
  return [...map.entries()];
}
