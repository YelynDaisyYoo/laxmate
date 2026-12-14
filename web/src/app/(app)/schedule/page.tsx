"use client";

import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Attendance } from "@/components/schedule/attendance";
import { EventRow, eventSub } from "@/components/schedule/event-row";
import { ButtonLink } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import { EmptyState, ErrorState, Loading } from "@/components/ui/states";
import type { Schedule } from "@/lib/api/types";
import { addDays, dayHeading, dayKey, dayNumber, eventWhen, monthGrid, startOfDay, time, weekDays, weekday, weekLabel, weekStart } from "@/lib/dates";
import { useMyProfile } from "@/lib/me";
import { useSchedules } from "@/lib/schedules";
import { useTeamScope } from "@/lib/team-scope";

type Filter = "all" | "team" | "games";

function useFiltered(items: Schedule[] | undefined, filter: Filter, teamId: string | null) {
  return useMemo(
    () =>
      (items ?? []).filter((s) => {
        if (filter === "team") return teamId ? s.team_id === teamId : !!s.team_id;
        if (filter === "games") return s.type === "friendly" || s.type === "match";
        return true;
      }),
    [items, filter, teamId],
  );
}

function byDay(items: Schedule[]) {
  const map = new Map<string, Schedule[]>();
  for (const s of items) {
    const k = dayKey(s.start_at);
    map.set(k, [...(map.get(k) ?? []), s]);
  }
  return map;
}

/** Phones: one week at a time. */
function WeekView({ items, today, day, setDay }: { items: Schedule[]; today: string; day: string; setDay: (d: string) => void }) {
  const days = weekDays(day);
  const groups = byDay(items);
  const shown = days.filter((d) => groups.has(d));
  return (
    <div className="flex flex-col gap-4 lg:hidden">
      <div className="flex items-center gap-1">
        <button type="button" aria-label="지난주" onClick={() => setDay(addDays(day, -7))} className="flex size-11 shrink-0 items-center justify-center rounded-md">
          <ChevronLeft aria-hidden className="size-5" />
        </button>
        <div className="grid flex-1 grid-cols-7 gap-1" role="group" aria-label="요일">
          {days.map((d) => {
            const on = d === day;
            return (
              <button
                key={d}
                type="button"
                aria-pressed={on}
                aria-label={dayHeading(d, today) + (groups.has(d) ? `, 일정 ${groups.get(d)!.length}개` : "")}
                onClick={() => {
                  setDay(d);
                  document.getElementById(`day-${d}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
                }}
                className={
                  "flex h-16 flex-col items-center justify-center gap-0.5 rounded-md " +
                  (on ? "bg-primary text-primary-foreground" : d === today ? "bg-secondary" : "")
                }
              >
                <span className="text-[11px] leading-[14px] font-semibold">{weekday(d)}</span>
                <span className="font-display text-[17px] leading-5 font-bold tabular">{dayNumber(d)}</span>
                <span aria-hidden className={"size-1.5 rounded-full " + (groups.has(d) ? (on ? "bg-primary-foreground" : "bg-highlight") : "bg-transparent")} />
              </button>
            );
          })}
        </div>
        <button type="button" aria-label="다음 주" onClick={() => setDay(addDays(day, 7))} className="flex size-11 shrink-0 items-center justify-center rounded-md">
          <ChevronRight aria-hidden className="size-5" />
        </button>
      </div>
      {shown.length === 0 ? (
        <EmptyState title="이번 주 일정이 없어요" body="훈련이나 친선전을 만들어 팀원에게 알려 보세요." />
      ) : (
        shown.map((d) => (
          <section key={d} id={`day-${d}`} className="flex scroll-mt-20 flex-col gap-2">
            <h2 className={"text-label " + (d === today ? "text-highlight" : "text-muted-foreground")}>{dayHeading(d, today)}</h2>
            {groups.get(d)!.map((s) => (
              <EventRow key={s.id} s={s} />
            ))}
          </section>
        ))
      )}
    </div>
  );
}

/** Desktop: the month with a summary of the chosen event beside it. */
function MonthView({ items, today, month, setMonth }: { items: Schedule[]; today: string; month: string; setMonth: (m: string) => void }) {
  const [selected, setSelected] = useState<string | null>(null);
  const year = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7));
  const cells = monthGrid(year, m);
  const groups = byDay(items);
  const sel = items.find((s) => s.id === selected) ?? items.find((s) => new Date(s.start_at) >= new Date()) ?? null;
  const shift = (n: number) => {
    const d = new Date(Date.UTC(year, m - 1 + n, 1));
    setMonth(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
  };
  return (
    <div className="hidden gap-6 lg:flex">
      <section className="flex-1 rounded-lg border border-border bg-card p-5 shadow-card" aria-label={`${year}년 ${m}월`}>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-title-3">
            {year}년 {m}월
          </h2>
          <div className="flex gap-1">
            <button type="button" aria-label="지난달" onClick={() => shift(-1)} className="flex size-11 items-center justify-center rounded-md hover:bg-muted">
              <ChevronLeft aria-hidden className="size-5" />
            </button>
            <button type="button" aria-label="다음 달" onClick={() => shift(1)} className="flex size-11 items-center justify-center rounded-md hover:bg-muted">
              <ChevronRight aria-hidden className="size-5" />
            </button>
          </div>
        </div>
        <div className="grid grid-cols-7 text-center text-caption text-muted-foreground">
          {["월", "화", "수", "목", "금", "토", "일"].map((w) => (
            <div key={w} className="pb-2">
              {w}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-px overflow-hidden rounded-md border border-border bg-border">
          {cells.map((d, i) => (
            <div key={d ?? `x${i}`} className={"flex min-h-24 flex-col gap-1 p-1.5 " + (d ? "bg-card" : "bg-muted")}>
              {d ? (
                <>
                  <span className={"self-start rounded-full px-1.5 font-display text-[13px] font-bold tabular " + (d === today ? "bg-highlight text-highlight-foreground" : "")}>
                    {dayNumber(d)}
                  </span>
                  {(groups.get(d) ?? []).slice(0, 3).map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setSelected(s.id)}
                      aria-pressed={sel?.id === s.id}
                      data-small-ok // a month-grid chip on desktop: clicked with a mouse
                      className={
                        "truncate rounded-sm px-1.5 py-0.5 text-left text-[11px] leading-[14px] font-semibold " +
                        (sel?.id === s.id
                          ? "bg-primary text-primary-foreground"
                          : s.type === "training"
                            ? "bg-secondary text-secondary-foreground"
                            : s.type === "etc"
                              ? "bg-muted text-muted-foreground"
                              : "bg-danger-subtle text-foreground")
                      }
                    >
                      {time(s.start_at)} {s.title}
                    </button>
                  ))}
                  {(groups.get(d)?.length ?? 0) > 3 ? <span className="text-[11px] text-muted-foreground">+{groups.get(d)!.length - 3}</span> : null}
                </>
              ) : null}
            </div>
          ))}
        </div>
        <p className="mt-3 flex gap-4 text-caption text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span aria-hidden className="size-2.5 rounded-sm bg-secondary" />
            훈련
          </span>
          <span className="flex items-center gap-1.5">
            <span aria-hidden className="size-2.5 rounded-sm bg-danger-subtle" />
            친선·공식 경기
          </span>
          <span className="flex items-center gap-1.5">
            <span aria-hidden className="size-2.5 rounded-sm bg-muted" />
            기타
          </span>
        </p>
      </section>
      <aside className="flex w-[340px] shrink-0 flex-col gap-3.5 self-start rounded-lg border border-border bg-card p-5 shadow-card">
        {sel ? (
          <>
            <p className="text-caption text-muted-foreground">{eventWhen(sel.start_at, sel.end_at)}</p>
            <h2 className="text-title-2">{sel.title}</h2>
            <p className="text-caption text-muted-foreground">{eventSub(sel)}</p>
            {sel.team_id ? <Attendance s={sel} /> : null}
            <ButtonLink href={`/schedule/view?id=${sel.id}`} variant="outline">
              자세히 보기·응답하기
            </ButtonLink>
          </>
        ) : (
          <p className="text-body-sm text-muted-foreground">이번 달 일정이 없어요.</p>
        )}
      </aside>
    </div>
  );
}

export default function SchedulePage() {
  const today = dayKey(new Date());
  const [day, setDay] = useState(today);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [filter, setFilter] = useState<Filter>("all");
  const me = useMyProfile();
  const scope = useTeamScope(me.data?.teams);

  // One request covers the shown week (phones) and the shown month (desktop).
  const monthFirst = `${month}-01`;
  const from = [weekStart(day), weekStart(monthFirst)].sort()[0]!;
  const nextMonth = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 1)).toISOString().slice(0, 10);
  const to = [addDays(weekStart(day), 7), addDays(weekStart(nextMonth), 7)].sort().reverse()[0]!;
  const q = useSchedules(startOfDay(from), startOfDay(to));
  const items = useFiltered(q.data, filter, scope.current?.team_id ?? null);
  const newHref = `/schedule/edit?date=${day}` as const;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="text-body-sm text-muted-foreground lg:hidden">{weekLabel(day)}</p>
          <p className="hidden text-body-sm text-muted-foreground lg:block">{scope.current ? `${scope.current.name} · 팀 일정과 내 일정` : "내 일정"}</p>
          <h1 className="text-m-title-1 lg:text-title-1">일정</h1>
        </div>
        <div className="hidden lg:block">
          <ButtonLink href={newHref} variant="primary">
            <Plus aria-hidden className="size-4" />
            일정 만들기
          </ButtonLink>
        </div>
      </div>
      <div className="lg:max-w-md">
        <Segmented<Filter>
          label="일정 종류"
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: "전체" },
            { value: "team", label: "우리 팀" },
            { value: "games", label: "경기" },
          ]}
        />
      </div>
      {q.isLoading ? <Loading /> : null}
      {q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : null}
      {q.isSuccess ? (
        <>
          <WeekView items={items} today={today} day={day} setDay={setDay} />
          <MonthView items={items.filter((s) => dayKey(s.start_at).startsWith(month))} today={today} month={month} setMonth={setMonth} />
        </>
      ) : null}
      <Link
        href={newHref}
        aria-label="일정 추가"
        className="fixed right-4 bottom-[calc(var(--nav-height)+16px+env(safe-area-inset-bottom))] z-10 flex h-14 items-center gap-1.5 rounded-full bg-primary px-5 text-[15px] font-bold text-primary-foreground shadow-overlay lg:hidden"
      >
        <Plus aria-hidden className="size-5" />
        일정
      </Link>
    </div>
  );
}
