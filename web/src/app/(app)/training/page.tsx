"use client";

import { PageHeader } from "@/components/shell/page-header";
import { ScopeSelect } from "@/components/shell/scope-select";
import { Dumbbell, Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState, ErrorState, Loading } from "@/components/ui/states";
import type { SessionSummary } from "@/lib/api/types";
import { dayKey, dayNumber, time, weekday } from "@/lib/dates";
import { AREA_LABEL } from "@/lib/drills";
import { useMyProfile } from "@/lib/me";
import { useSessions } from "@/lib/sessions";
import { useTeamScope } from "@/lib/team-scope";

function DateBlock({ iso, muted }: { iso: string; muted?: boolean }) {
  const k = dayKey(iso);
  return (
    <span aria-hidden className={"flex h-[52px] w-12 shrink-0 flex-col items-center justify-center rounded-md " + (muted ? "bg-muted" : "bg-secondary")}>
      <span className="text-[12px] leading-4 text-muted-foreground">{weekday(k)}</span>
      <span className="font-display text-[20px] leading-6 font-bold tabular">{dayNumber(k)}</span>
    </span>
  );
}

function SessionRow({ s, kind }: { s: SessionSummary; kind: "next" | "saved" | "past" }) {
  const when = kind === "next" ? s.next_schedule : kind === "past" ? s.last_schedule : null;
  const today = when && dayKey(when.start_at) === dayKey(new Date());
  const meta =
    kind === "past" && s.last_schedule
      ? [`${s.total_minutes}분`, s.last_schedule.going_count ? `참석 ${s.last_schedule.going_count}명` : null].filter(Boolean).join(" · ")
      : [when ? time(when.start_at) : null, `${s.total_minutes}분`, `드릴 ${s.drill_count}개`].filter(Boolean).join(" · ");
  return (
    <Link
      href={`/training/build?id=${s.id}`}
      className="flex min-w-0 items-center gap-3 rounded-lg border border-border bg-card px-3.5 py-3 focus-visible:outline-2 focus-visible:outline-ring"
    >
      {when ? (
        <DateBlock iso={when.start_at} muted={kind === "past"} />
      ) : (
        <span aria-hidden className="flex h-[52px] w-12 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
          <Dumbbell className="size-5" />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[16px] leading-[22px] font-semibold">{s.title}</span>
        <span className="block truncate text-[13px] leading-[18px] text-muted-foreground">{meta}</span>
      </span>
      {today ? <span className="shrink-0 rounded-sm bg-highlight px-2 py-1 text-[12px] leading-4 font-bold text-highlight-foreground">오늘</span> : null}
    </Link>
  );
}

function Group({ title, rows, kind }: { title: string; rows: SessionSummary[]; kind: "next" | "saved" | "past" }) {
  if (!rows.length) return null;
  return (
    <section className="flex flex-col gap-2.5" aria-label={title}>
      <h2 className="text-[17px] leading-6 font-bold">{title}</h2>
      <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
        {rows.map((s) => (
          <SessionRow key={s.id} s={s} kind={kind} />
        ))}
      </div>
    </section>
  );
}

/** Templates: trainings kept to reuse, side by side (all of them on "전체 보기"). */
function Templates({ rows }: { rows: SessionSummary[] }) {
  const [all, setAll] = useState(false);
  if (!rows.length) return null;
  return (
    <section className="flex flex-col gap-2.5" aria-label="템플릿">
      <div className="flex items-baseline justify-between">
        <h2 className="text-[17px] leading-6 font-bold">템플릿</h2>
        {rows.length > 2 ? (
          <button type="button" onClick={() => setAll((x) => !x)} className="flex min-h-11 items-center text-[13px] leading-[18px] font-semibold text-info">
            {all ? "접기" : "전체 보기"}
          </button>
        ) : null}
      </div>
      <div className={all ? "grid grid-cols-2 gap-2.5 lg:grid-cols-4" : "-mx-4 flex gap-2.5 overflow-x-auto px-4 pb-1 lg:mx-0 lg:px-0"}>
        {rows.map((s) => (
          <Link
            key={s.id}
            href={`/training/build?id=${s.id}`}
            className={"flex flex-col gap-1 rounded-lg border border-border bg-card px-3.5 py-3 focus-visible:outline-2 focus-visible:outline-ring " + (all ? "" : "w-[168px] shrink-0")}
          >
            <span className="truncate text-[15px] leading-[22px] font-semibold">{s.title}</span>
            <span className="truncate text-[12px] leading-4 text-muted-foreground">
              {[...(s.focus_areas ?? []).map((a) => AREA_LABEL[a]), `${s.total_minutes}분`].join(" · ")}
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}

export default function Page() {
  const me = useMyProfile();
  const scope = useTeamScope(me.data?.teams);
  const teamId = scope.current?.team_id ?? null;
  const list = useSessions(teamId, me.isSuccess);

  const rows = list.data ?? [];
  const next = rows
    .filter((s) => s.next_schedule)
    .sort((a, b) => a.next_schedule!.start_at.localeCompare(b.next_schedule!.start_at));
  const past = rows
    .filter((s) => !s.next_schedule && s.last_schedule)
    .sort((a, b) => b.last_schedule!.start_at.localeCompare(a.last_schedule!.start_at));
  const saved = rows.filter((s) => !s.next_schedule && !s.last_schedule && !s.is_template);
  const templates = rows.filter((s) => s.is_template);

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="훈련"
        right={
          <>
            <span className="lg:hidden">
              <ScopeSelect teams={scope.teams} current={scope.current} onChoose={scope.choose} />
            </span>
            <span className="hidden lg:block">
              <ButtonLink href="/training/new">
                <Plus aria-hidden className="size-4" />새 훈련 만들기
              </ButtonLink>
            </span>
          </>
        }
      />

      <Link
        href="/training/new"
        className="flex h-14 items-center justify-center gap-2 rounded-lg bg-primary text-[15px] leading-5 font-bold text-primary-foreground shadow-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring lg:hidden"
      >
        <Plus aria-hidden className="size-5" />새 훈련 만들기
      </Link>

      {me.isPending || list.isPending ? (
        <Loading />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState
          title="첫 훈련을 만들어 볼까요?"
          body="인원·시간·장비를 알려 주면 조건에 맞는 드릴로 훈련을 짜 드려요."
          action={
            <div className="flex flex-col items-center gap-2">
              <ButtonLink href="/training/new">훈련 만들기</ButtonLink>
              <ButtonLink href="/drills" variant="ghost">
                드릴 먼저 둘러보기
              </ButtonLink>
            </div>
          }
        />
      ) : (
        <>
          <Group title="예정된 훈련" rows={next} kind="next" />
          <Templates rows={templates} />
          <Group title="저장한 훈련" rows={saved} kind="saved" />
          <Group title="지난 훈련" rows={past} kind="past" />
        </>
      )}
    </div>
  );
}
