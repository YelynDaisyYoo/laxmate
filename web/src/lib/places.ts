"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { api, call } from "./api/client";
import type { LiveLookup, LivePlace, Place } from "./api/types";

// Kakao Local terms: results are shown live and never stored. React Query keeps them in
// memory only while a screen uses them (gcTime 0), never in browser storage.
const LIVE = { staleTime: 0, gcTime: 0 } as const;

export function useSavedPlaces(teamId: string | null) {
  return useQuery({
    queryKey: ["places", teamId ?? "mine"],
    queryFn: () => call<Place[]>(api.GET("/places", { params: { query: teamId ? { team_id: teamId } : {} } })),
  });
}

/** Searches 400 ms after typing stops, so each keystroke is not a paid call. */
export function usePlaceSearch(q: string) {
  const [debounced, setDebounced] = useState(q.trim());
  useEffect(() => {
    const t = setTimeout(() => setDebounced(q.trim()), 400);
    return () => clearTimeout(t);
  }, [q]);
  return useQuery({
    queryKey: ["places", "search", debounced],
    queryFn: () => call<LivePlace[]>(api.GET("/places/search", { params: { query: { q: debounced } } })),
    enabled: debounced.length >= 2,
    ...LIVE,
  });
}

export function useLivePlace(placeId: string | null) {
  return useQuery({
    queryKey: ["places", "live", placeId ?? ""],
    queryFn: () => call<LiveLookup>(api.GET("/places/{place_id}/live", { params: { path: { place_id: placeId! } } })),
    enabled: !!placeId,
    ...LIVE,
  });
}

export function useSavePlace() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { query: string; kakao_place_id: string; name: string; team_id: string | null }) =>
      call<Place>(api.POST("/places", { body })),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["places"] }),
  });
}

export const placePageUrl = (kakaoId: string) => `https://place.map.kakao.com/${kakaoId}`;
