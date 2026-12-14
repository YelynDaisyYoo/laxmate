"use client";

import { ChevronRight, Lightbulb } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { ErrorState, Loading } from "@/components/ui/states";
import type { Area, TeamReport as Report } from "@/lib/api/types";
import { dayKey, dayNumber, time, weekday } from "@/lib/dates";
import { AREA_LABEL } from "@/lib/drills";
import { TYPE_LABEL } from "@/lib/schedules";
import { useTeamReport } from "@/lib/teams";

// Areas a team would act on; warm-up minutes are not a gap worth pointing out.
const ACTIONABLE: Area[] = ["fundamentals", "offense", "defense", "clear", "ride", "goalie", "game", "agility", "draw_faceoff"];

function Tile({ label, value, unit, sub, dark = false }: { label: string; value: string; unit?: string; sub: string; dark?: boolean }) {
  return (
    <div className={"flex flex-col gap-1 rounded-lg p-4 " + (dark ? "bg-[#14213D] text-white dark:bg-[#1C2C4F]" : "border border-border bg-card shadow-card")}>
      <p className={"text-caption " + (dark ? "text-[#A9B8CC]" : "text-muted-foreground")}>{label}</p>
      <p>
        <span className="font-display text-[30px] leading-9 font-bold tabular">{value}</span>
        {unit ? <span className={"ml-0.5 text-body-sm " + (dark ? "text-[#A9B8CC]" : "text-muted-foreground")}>{unit}</span> : null}
      </p>
      <p className={"text-caption " + (dark ? "text-[#A9B8CC]" : "text-muted-foreground")}>{sub}</p>
    </div>
  );
}

const pct = (v: number | null | undefined) => (v == null ? "–" : String(Math.round(v * 100)));

function Body({ r }: { r: Report }) {
  const diff = r.trainings - r.trainings_prev;
  const next = r.upcoming[0];
  const areas = r.areas.filter((a) => (ACTIONABLE as string[]).includes(a.area));
  const max = Math.max(1, ...areas.map((a) => a.minutes));
  // The smallest area among the ones trained, and areas never trained in four weeks.
  const missing = ACTIONABLE.filter((a) => a !== "draw_faceoff" && !areas.some((x) => x.area === a)).slice(0, 2);
  const lowest = areas.length > 1 ? areas[areas.length - 1] : null;
  const suggest = (missing[0] ?? (lowest?.area as Area | undefined)) || null;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile
          label="팀 훈련"
          value={String(r.trainings)}
          unit="회"
          sub={diff === 0 ? `지난 ${r.weeks}주와 같아요` : `지난 ${r.weeks}주보다 ${Math.abs(diff)}회 ${diff > 0 ? "많아요" : "적어요"}`}
        />
        <Tile
          label="평균 출석률"
          value={pct(r.attendance_rate)}
          unit={r.attendance_rate == null ? undefined : "%"}
          sub={r.attendance_avg == null ? "지난 팀 훈련이 없어요" : `${r.members}명 중 평균 ${r.attendance_avg}명`}
        />
        <Tile
          label="일정 응답률"
          value={pct(r.response_rate)}
          unit={r.response_rate == null ? undefined : "%"}
          sub={next ? `다음 일정 미응답 ${next.unanswered}명` : "다가오는 일정이 없어요"}
        />
        <Tile
          dark
          label="팀 분위기 (5점)"
          value={r.mood == null ? "–" : r.mood.toFixed(1)}
          sub={r.mood == null ? "3명 이상 기록하면 보여요" : `팀 평균 · ${r.mood_people}명 기록`}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <section className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4 shadow-card">
          <div className="flex items-baseline justify-between">
            <h2 className="text-m-title-3">영역별 훈련량</h2>
            <span className="text-caption text-muted-foreground">분 · 최근 {r.weeks}주</span>
          </div>
          {areas.length ? (
            <ul className="flex flex-col gap-2.5">
              {areas.map((a) => (
                <li key={a.area} className="grid grid-cols-[88px_1fr_40px] items-center gap-3 text-body-sm">
                  <span className="truncate">{AREA_LABEL[a.area as Area] ?? a.area}</span>
                  <span className="h-2.5 overflow-hidden rounded-full bg-muted">
                    <span
                      className={"block h-full rounded-full " + (a === lowest ? "bg-highlight" : "bg-primary")}
                      style={{ width: `${Math.max(4, (a.minutes / max) * 100)}%` }}
                    />
                  </span>
                  <span className="text-right tabular">{a.minutes}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-body-sm text-muted-foreground">일정에 훈련을 연결하면 영역별 시간이 모여요.</p>
          )}
          {suggest ? (
            <Link
              href={`/training/new?focus=${suggest}` as Route}
              className="flex items-start gap-2 rounded-md bg-secondary px-3 py-2.5 text-body-sm text-secondary-foreground"
            >
              <Lightbulb aria-hidden className="mt-0.5 size-4 shrink-0" />
              <span className="flex-1">
                {missing.includes(suggest) ? `최근 ${r.weeks}주 동안 ${AREA_LABEL[suggest]} 훈련이 없었어요.` : `${AREA_LABEL[suggest]} 훈련량(빨간 막대)이 가장 적어요.`}{" "}
                <strong>다음 훈련에 넣기</strong>
              </span>
              <ChevronRight aria-hidden className="mt-0.5 size-4 shrink-0" />
            </Link>
          ) : null}
        </section>

        <section className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4 shadow-card">
          <h2 className="text-m-title-3">다가오는 일정</h2>
          {r.upcoming.length ? (
            <ul className="flex flex-col divide-y divide-border">
              {r.upcoming.map((e) => {
                const key = dayKey(e.start_at);
                return (
                  <li key={e.id}>
                    <Link href={`/schedule/view?id=${e.id}` as Route} className="flex items-center gap-3 py-2.5">
                      <span className="flex w-11 shrink-0 flex-col items-center rounded-md bg-secondary py-1 text-secondary-foreground">
                        <span className="text-[11px] leading-4">{weekday(key)}</span>
                        <span className="font-display text-[17px] leading-6 font-bold tabular">{dayNumber(key)}</span>
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] leading-[22px] font-semibold">{e.title}</span>
                        <span className="block truncate text-caption text-muted-foreground">
                          {time(e.start_at)} · {TYPE_LABEL[e.type as keyof typeof TYPE_LABEL] ?? e.type}
                        </span>
                      </span>
                      <span className="shrink-0 text-right text-caption">
                        <span className="block font-semibold">참석 {e.going}</span>
                        {e.unanswered ? <span className="block text-muted-foreground">미응답 {e.unanswered}</span> : null}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-body-sm text-muted-foreground">잡힌 일정이 없어요.</p>
          )}
          <Link href="/schedule" className="flex h-11 items-center justify-center rounded-md border border-input text-[14px] font-semibold">
            일정 전체 보기
          </Link>
        </section>
      </div>
      <p className="text-caption text-muted-foreground">팀원 개인 기록(점수·소감)은 보이지 않아요. 팀 분위기는 3명 이상 남긴 점수의 평균이에요.</p>
    </div>
  );
}

export function TeamReport({ teamId }: { teamId: string }) {
  const q = useTeamReport(teamId);
  if (q.isPending) return <Loading />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  return <Body r={q.data} />;
}
