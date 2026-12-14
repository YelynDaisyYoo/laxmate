"use client";

import { PageHeader } from "@/components/shell/page-header";
import { ChevronRight, CloudUpload, Video } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { MiniToggle } from "@/components/ui/segmented";
import { ErrorState, Loading } from "@/components/ui/states";
import type { Area, Stats } from "@/lib/api/types";
import { AREA_LABEL } from "@/lib/drills";
import { minutesText, useStats } from "@/lib/logs";
import { useMyProfile } from "@/lib/me";
import { useOutbox } from "@/lib/outbox";
import { useTeamScope } from "@/lib/team-scope";
import { TeamReport } from "@/components/records/team-report";

type Period = "week" | "month" | "all";
const PERIOD_TITLE: Record<Period, string> = { week: "이번 주 훈련", month: "이번 달 훈련", all: "지금까지 훈련" };
const PREV: Record<Period, string> = { week: "지난주", month: "지난달", all: "" };
// Area colors: the chart palette from the design tokens, in order of share.
const SHADES = ["bg-chart-1", "bg-chart-2", "bg-chart-3", "bg-chart-4", "bg-muted-foreground/40"];

function Card({ title, aside, children }: { title: string; aside?: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4 shadow-card">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-m-title-3">{title}</h2>
        {aside ? <span className="text-caption text-muted-foreground">{aside}</span> : null}
      </div>
      {children}
    </section>
  );
}

function Bars({ s }: { s: Stats }) {
  const max = Math.max(1, ...s.bars.map((b) => b.minutes));
  return (
    <div className="flex h-32 items-end gap-1.5" role="img" aria-label={s.bars.map((b) => `${b.label} ${b.minutes}분`).join(", ")}>
      {s.bars.map((b, i) => (
        <div key={i} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
          <div className="flex w-full flex-1 items-end">
            <div
              className={"w-full rounded-t-sm " + (b.minutes ? "bg-primary" : "bg-muted")}
              style={{ height: b.minutes ? `${Math.max(6, (b.minutes / max) * 100)}%` : "4px" }}
            />
          </div>
          <span className="text-[11px] leading-[14px] text-muted-foreground">{b.label}</span>
        </div>
      ))}
    </div>
  );
}

function Areas({ s }: { s: Stats }) {
  const total = s.areas.reduce((n, a) => n + a.minutes, 0);
  if (!total) return <p className="text-body-sm text-muted-foreground">끝낸 드릴이 쌓이면 기술별 비중을 보여 드려요.</p>;
  const top = s.areas.slice(0, 4);
  const rest = s.areas.slice(4).reduce((n, a) => n + a.minutes, 0);
  const parts = [...top.map((a) => ({ label: AREA_LABEL[a.area as Area] ?? "기타", minutes: a.minutes })), ...(rest ? [{ label: "기타", minutes: rest }] : [])];
  return (
    <>
      <div className="flex h-3 overflow-hidden rounded-full" role="img" aria-label={parts.map((p) => `${p.label} ${Math.round((p.minutes / total) * 100)}%`).join(", ")}>
        {parts.map((p, i) => (
          <span key={p.label} className={SHADES[i]} style={{ width: `${(p.minutes / total) * 100}%` }} />
        ))}
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-caption">
        {parts.map((p, i) => (
          <li key={p.label} className="flex items-center gap-1.5">
            <span aria-hidden className={"size-2.5 rounded-full " + SHADES[i]} />
            {p.label} {Math.round((p.minutes / total) * 100)}%
          </li>
        ))}
      </ul>
    </>
  );
}

function Mental({ s }: { s: Stats }) {
  const has = s.mental.some((m) => m.focus != null || m.confidence != null);
  if (!has) return <p className="text-body-sm text-muted-foreground">기록에 집중·자신감 점수를 남기면 주별 흐름이 보여요.</p>;
  return (
    <div className="flex h-28 items-end gap-2" role="img" aria-label="주별 집중과 자신감 평균">
      {s.mental.map((m) => (
        <div key={m.label} className="flex h-full flex-1 flex-col items-center gap-1">
          <div className="relative w-full flex-1">
            {m.focus != null ? (
              <span className="absolute left-1/2 size-2.5 -translate-x-[110%] rounded-full bg-primary" style={{ bottom: `${((m.focus - 1) / 4) * 90}%` }} title={`집중 ${m.focus.toFixed(1)}`} />
            ) : null}
            {m.confidence != null ? (
              <span className="absolute left-1/2 size-2.5 translate-x-[10%] rounded-full bg-highlight" style={{ bottom: `${((m.confidence - 1) / 4) * 90}%` }} title={`자신감 ${m.confidence.toFixed(1)}`} />
            ) : null}
          </div>
          <span className="text-[11px] leading-[14px] text-muted-foreground">{m.label}</span>
        </div>
      ))}
    </div>
  );
}

export default function Page() {
  const me = useMyProfile();
  const scope = useTeamScope(me.data?.teams);
  const admin = scope.current?.role === "admin" ? scope.current : null;
  const [view, setView] = useState<"me" | "team">("me");
  if (admin && view === "team")
    return (
      <div className="flex flex-col gap-4">
        <PageHeader title={`${admin.name} 리포트`} overline="운영진만 볼 수 있어요 · 최근 4주" right={<ViewToggle value={view} onChange={setView} />} />
        <TeamReport teamId={admin.team_id} />
      </div>
    );
  return <Mine switcher={admin ? <ViewToggle value={view} onChange={setView} /> : null} />;
}

function ViewToggle({ value, onChange }: { value: "me" | "team"; onChange: (v: "me" | "team") => void }) {
  return (
    <MiniToggle<"me" | "team">
      label="보기"
      value={value}
      onChange={onChange}
      options={[
        { value: "me", label: "내 기록" },
        { value: "team", label: "팀 리포트" },
      ]}
    />
  );
}

function Mine({ switcher }: { switcher: React.ReactNode }) {
  const [period, setPeriod] = useState<Period>("week");
  const stats = useStats(period);
  const outbox = useOutbox();
  const waiting = outbox.filter((p) => !p.logId);
  const s = stats.data;
  const delta = s && s.previous_minutes != null ? s.total_minutes - s.previous_minutes : null;
  const areaTotal = s ? s.areas.reduce((n, a) => n + a.minutes, 0) : 0;

  return (
    <div className="flex flex-col gap-4">
      {switcher ? <div className="flex justify-end">{switcher}</div> : null}
      <PageHeader
        title="기록"
        overline="개인"
        right={
          <MiniToggle<Period>
            label="기간"
            value={period}
            onChange={setPeriod}
            options={[
              { value: "week", label: "주" },
              { value: "month", label: "월" },
              { value: "all", label: "전체" },
            ]}
          />
        }
      />

      {waiting.length ? (
        <p role="status" className="flex items-center gap-2 rounded-md bg-warning-subtle px-3 py-2 text-body-sm">
          <CloudUpload aria-hidden className="size-4 shrink-0" />
          보내지 못한 기록 {waiting.length}개가 있어요. 연결되면 자동으로 보내요.
          {waiting.some((p) => p.error) ? ` (${waiting.find((p) => p.error)!.error})` : ""}
        </p>
      ) : null}

      {stats.isPending ? (
        <Loading />
      ) : stats.isError ? (
        <ErrorState error={stats.error} onRetry={() => void stats.refetch()} />
      ) : s ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title={PERIOD_TITLE[period]}>
            <p>
              <span className="font-display text-[32px] leading-9 font-bold tabular">{s.total_minutes}</span>
              <span className="text-body-sm text-muted-foreground"> 분 · {s.sessions}회</span>
              {delta != null && (s.previous_minutes || s.total_minutes) ? (
                <span className={"ml-2 text-caption font-semibold " + (delta >= 0 ? "text-success" : "text-muted-foreground")}>
                  {PREV[period]}보다 {delta >= 0 ? "+" : "−"}
                  {minutesText(Math.abs(delta))}
                </span>
              ) : null}
            </p>
            <Bars s={s} />
          </Card>
          <Card title="기술별 비중" aside={areaTotal ? `약한 손 ${Math.round((s.weak_hand_minutes / areaTotal) * 100)}%` : undefined}>
            <Areas s={s} />
          </Card>
          <Card title="멘탈 점수 추이" aside="5점 · 최근 6주">
            <Mental s={s} />
            <p className="flex gap-4 text-caption text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <span aria-hidden className="size-2.5 rounded-full bg-primary" />
                집중
              </span>
              <span className="flex items-center gap-1.5">
                <span aria-hidden className="size-2.5 rounded-full bg-highlight" />
                자신감
              </span>
            </p>
          </Card>
          <div className="flex flex-col gap-2">
            <Link href="/records/logs" className="flex min-h-14 items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 shadow-card">
              <span className="text-[15px] font-semibold">훈련 기록 {s.log_count}개 · AI 피드백</span>
              <ChevronRight aria-hidden className="size-5 text-muted-foreground" />
            </Link>
            <Link href="/videos" className="flex min-h-14 items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 shadow-card">
              <span className="flex items-center gap-2 text-[15px] font-semibold">
                <Video aria-hidden className="size-4" />
                훈련 영상 {s.video_count}개
              </span>
              <ChevronRight aria-hidden className="size-5 text-muted-foreground" />
            </Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}
