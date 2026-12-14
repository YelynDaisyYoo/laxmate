"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { VideoRow } from "@/components/videos/video-row";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState, ErrorState, Loading } from "@/components/ui/states";
import { useMyProfile } from "@/lib/me";
import { useTeamScope } from "@/lib/team-scope";
import { byMonth, monthLabel, useVideos } from "@/lib/videos";

type Filter = "all" | "team" | "mine" | "playlist";

export default function Page() {
  const me = useMyProfile();
  const scope = useTeamScope(me.data?.teams);
  const teamId = scope.current?.team_id;
  const [filter, setFilter] = useState<Filter>("all");
  const videos = useVideos(
    {
      team_id: filter === "mine" ? undefined : teamId,
      scope: filter === "playlist" ? "all" : filter,
      kind: filter === "playlist" ? "playlist" : undefined,
    },
    me.isSuccess,
  );
  const groups = byMonth(videos.data ?? []);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-m-title-1 lg:text-title-1">훈련 영상</h1>
          <p className="text-caption text-muted-foreground">{scope.current ? scope.current.name : "개인"}{videos.data ? ` · ${videos.data.length}개` : ""}</p>
        </div>
        <ButtonLink href="/videos/add">
          <Plus aria-hidden className="size-4" />
          영상
        </ButtonLink>
      </div>
      <div role="group" aria-label="보기" className="-mx-4 flex gap-2 overflow-x-auto px-4 lg:mx-0 lg:px-0">
        {(
          [
            ["all", "전체"],
            ["team", "팀 영상"],
            ["mine", "내 영상"],
            ["playlist", "재생목록"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            aria-pressed={filter === k}
            onClick={() => setFilter(k)}
            className={
              "h-10 shrink-0 rounded-full border px-3.5 text-[13px] " +
              (filter === k ? "border-primary bg-primary font-bold text-primary-foreground" : "border-input bg-card font-semibold")
            }
          >
            {label}
          </button>
        ))}
      </div>
      {me.isPending || videos.isPending ? (
        <Loading />
      ) : videos.isError ? (
        <ErrorState error={videos.error} onRetry={() => void videos.refetch()} />
      ) : groups.length === 0 ? (
        <EmptyState
          title="아직 영상이 없어요"
          body="유튜브에 미등록으로 올린 훈련 영상이나 재생목록 링크를 붙여 넣으면 팀과 함께 볼 수 있어요."
          action={<ButtonLink href="/videos/add">영상 추가</ButtonLink>}
        />
      ) : (
        groups.map(([ym, items]) => (
          <section key={ym} className="flex flex-col gap-2" aria-label={monthLabel(ym)}>
            <h2 className="flex items-baseline justify-between text-label text-muted-foreground">
              {monthLabel(ym)}
              <span className="text-caption">{items.length}개</span>
            </h2>
            <div className="grid grid-cols-1 gap-2 lg:grid-cols-2">
              {items.map((v) => (
                <VideoRow key={v.id} v={v} />
              ))}
            </div>
          </section>
        ))
      )}
    </div>
  );
}
