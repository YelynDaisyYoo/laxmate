"use client";

import { PageHeader } from "@/components/shell/page-header";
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
      <PageHeader
        title="훈련 영상"
        back="/records"
        sub={`${scope.current ? scope.current.name : "개인"}${videos.data ? ` · ${videos.data.length}개` : ""}`}
        right={
          <ButtonLink href="/videos/add" className="h-10 px-3">
            <Plus aria-hidden className="size-4" />
            영상
          </ButtonLink>
        }
      />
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
          <section key={ym} className="flex flex-col rounded-lg border border-border bg-card px-4 pt-3 pb-1 shadow-card" aria-label={monthLabel(ym)}>
            <h2 className="flex items-baseline justify-between border-b border-border pb-2.5 text-m-title-3">
              {monthLabel(ym)}
              <span className="text-caption font-normal text-muted-foreground">{items.length}개</span>
            </h2>
            <div className="grid grid-cols-1 divide-y divide-border lg:grid-cols-2 lg:gap-x-6 lg:divide-y-0">
              {items.map((v) => (
                <VideoRow key={v.id} v={v} flat />
              ))}
            </div>
          </section>
        ))
      )}
    </div>
  );
}
