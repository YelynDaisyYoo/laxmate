"use client";

import { MapPin } from "lucide-react";
import type { Schedule } from "@/lib/api/types";
import { placePageUrl, useLivePlace } from "@/lib/places";

/** Place name, its address from Kakao (looked up live, never stored) and a KakaoMap link. */
export function PlaceLine({ s }: { s: Schedule }) {
  const live = useLivePlace(s.place_id);
  if (!s.place_id) return null;
  const address = live.data?.found ? (live.data.road_address ?? live.data.address) : null;
  return (
    <div className="flex items-center gap-2.5">
      <MapPin aria-hidden className="size-5 shrink-0 text-muted-foreground" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-[15px] leading-[22px]">{s.place_name}</span>
        <span className="text-caption text-muted-foreground">
          {live.isLoading ? "주소 불러오는 중" : (address ?? (live.isError ? "주소를 불러오지 못했어요" : ""))}
        </span>
      </span>
      {s.kakao_place_id ? (
        <a href={placePageUrl(s.kakao_place_id)} target="_blank" rel="noreferrer" className="flex min-h-11 items-center text-[13px] font-semibold text-info">
          카카오맵
        </a>
      ) : null}
    </div>
  );
}
