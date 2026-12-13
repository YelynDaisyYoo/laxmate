"use client";

import { ChevronRight, Dumbbell, Plus } from "lucide-react";
import Link from "next/link";
import { InstallCard } from "@/components/shell/install-card";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState, ErrorState, Loading } from "@/components/ui/states";
import type { SessionSummary } from "@/lib/api/types";
import { dayKey, dayNumber, relativeWhen, weekday } from "@/lib/dates";
import { useMyProfile } from "@/lib/me";
import { useSessions } from "@/lib/sessions";
import { useTeamScope } from "@/lib/team-scope";

function DateBlock({ iso, muted }: { iso: string; muted?: boolean }) {
  const k = dayKey(iso);
  return (
    <span
      aria-hidden
      className={
        "flex size-12 shrink-0 flex-col items-center justify-center rounded-md " +
        (muted ? "bg-muted text-muted-foreground" : "bg-secondary text-secondary-foreground")
      }
    >
      <span className="text-[11px] leading-[14px] font-semibold">{weekday(k)}</span>
      <span className="font-display text-[18px] leading-5 font-bold tabular">{dayNumber(k)}</span>
    </span>
  );
}

function SessionRow({ s, kind }: { s: SessionSummary; kind: "next" | "saved" | "past" }) {
  const when = kind === "next" ? s.next_schedule : kind === "past" ? s.last_schedule : null;
  const today = when && dayKey(when.start_at) === dayKey(new Date());
  const meta = `${s.total_minutes}분 · 드릴 ${s.drill_count}개`;
  return (
    <Link
      href={`/training/build?id=${s.id}`}
      className="flex min-w-0 items-center gap-3 rounded-md border border-border bg-card px-3 py-3 shadow-card focus-visible:outline-2 focus-visible:outline-ring"
    >
      {when ? (
        <DateBlock iso={when.start_at} muted={kind === "past"} />
      ) : (
        <span aria-hidden className="flex size-12 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
          <Dumbbell className="size-5" />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] leading-[22px] font-semibold">{s.title}</span>
        <span className="block truncate text-caption text-muted-foreground">
          {when && kind === "next" ? `${relativeWhen(when.start_at)} · ` : ""}
          {meta}
        </span>
      </span>
      {today ? <span className="shrink-0 rounded-sm bg-highlight px-1.5 py-0.5 text-[11px] leading-[14px] font-bold text-highlight-foreground">오늘</span> : null}
      <ChevronRight aria-hidden className="size-5 shrink-0 text-muted-foreground" />
    </Link>
  );
}

function Group({ title, rows, kind }: { title: string; rows: SessionSummary[]; kind: "next" | "saved" | "past" }) {
  if (!rows.length) return null;
  return (
    <section className="flex flex-col gap-2" aria-label={title}>
      <h2 className="text-label text-muted-foreground">{title}</h2>
      <div className="grid grid-cols-1 gap-2 lg:grid-cols-2">
        {rows.map((s) => (
          <SessionRow key={s.id} s={s} kind={kind} />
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
  const saved = rows.filter((s) => !s.next_schedule && !s.last_schedule);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-m-title-1 lg:text-title-1">훈련</h1>
          <p className="text-caption text-muted-foreground">{scope.current ? `${scope.current.name} 팀 훈련` : "개인 훈련"}</p>
        </div>
        <div className="hidden lg:block">
          <ButtonLink href="/training/new">
            <Plus aria-hidden className="size-4" />새 훈련 만들기
          </ButtonLink>
        </div>
      </div>

      <Link
        href="/training/new"
        className="flex h-14 items-center justify-center gap-2 rounded-lg bg-primary text-[15px] leading-5 font-bold text-primary-foreground shadow-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring lg:hidden"
      >
        <Plus aria-hidden className="size-5" />새 훈련 만들기
      </Link>

      <InstallCard />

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
          <Group title="저장한 훈련" rows={saved} kind="saved" />
          <Group title="지난 훈련" rows={past} kind="past" />
        </>
      )}
    </div>
  );
}
