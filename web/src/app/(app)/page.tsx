"use client";

import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/states";
import { useMyProfile } from "@/lib/me";
import { useTeamScope } from "@/lib/team-scope";

const dateLabel = (d: Date) =>
  new Intl.DateTimeFormat("ko-KR", { month: "long", day: "numeric", weekday: "long" }).format(d);

export default function HomePage() {
  const me = useMyProfile();
  const scope = useTeamScope(me.data?.teams);
  const name = me.data?.profile?.name ?? "";

  return (
    <div className="flex flex-col gap-5">
      <div>
        <p className="text-body-sm text-muted-foreground">
          {name}님 · {dateLabel(new Date())}
        </p>
        <h1 className="mt-0.5 text-m-title-1 lg:text-title-1">
          {scope.current ? `${scope.current.name} 훈련을 준비해요` : "오늘도 훈련해요"}
        </h1>
      </div>
      <EmptyState
        title="오늘 잡힌 훈련이 없어요"
        body="조건을 넣으면 드릴을 골라 훈련을 짜 드려요."
        action={
          <ButtonLink href="/training" variant="primary">
            훈련 만들기
          </ButtonLink>
        }
      />
    </div>
  );
}
