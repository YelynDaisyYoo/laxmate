"use client";

import { CheckCircle2, ChevronRight, Circle, CloudUpload, Play } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useState } from "react";
import { InstallCard } from "@/components/shell/install-card";
import { Button, ButtonLink } from "@/components/ui/button";
import { EmptyState, Loading } from "@/components/ui/states";
import type { Schedule, Session } from "@/lib/api/types";
import { addDays, dayKey, dayNumber, relativeWhen, startOfDay, time, weekday } from "@/lib/dates";
import { useLog, useLogs } from "@/lib/logs";
import { useMyProfile } from "@/lib/me";
import { useOutbox } from "@/lib/outbox";
import { RSVP_LABEL, TYPE_LABEL, useSchedules, useSetRsvp } from "@/lib/schedules";
import { PHASE_LABEL, PHASES, useSession, useSessions } from "@/lib/sessions";
import { useTeamScope } from "@/lib/team-scope";

const dateLabel = (d: Date) => new Intl.DateTimeFormat("ko-KR", { month: "long", day: "numeric", weekday: "long", timeZone: "Asia/Seoul" }).format(d);
// Fixed colours on the navy training card (light and dark), as in the Main and HomeDark mockups.
const PHASE_BAR = { warmup: "bg-[#8CC8EC]", main: "bg-[#B8DDF2]", game: "bg-[#E01E3C]", cooldown: "bg-[#7D8AA1]" } as const;

function PhaseBar({ s }: { s: Session }) {
  const per = PHASES.map((p) => ({ p, m: s.items.filter((i) => i.phase === p).reduce((n, i) => n + i.minutes, 0) })).filter((x) => x.m);
  return (
    <>
      <div className="flex h-2 gap-[3px]" aria-hidden>
        {per.map((x) => (
          <span key={x.p} className={"rounded-full " + PHASE_BAR[x.p]} style={{ flexGrow: x.m }} />
        ))}
      </div>
      <p className="flex justify-between text-[12px] leading-4 text-[#B8DDF2]">
        {per.map((x) => (
          <span key={x.p}>
            {PHASE_LABEL[x.p]} {x.m}
          </span>
        ))}
      </p>
    </>
  );
}

/** Average drill level of a session, for "난이도 3". */
function sessionLevel(s: Session): number | null {
  const lv = s.items.map((i) => i.drill_level).filter((x): x is number => typeof x === "number");
  return lv.length ? Math.round(lv.reduce((a, b) => a + b, 0) / lv.length) : null;
}

/** The next training with a plan: when, where, how many are coming, and a button to run it. */
function TrainingCard({ sched, session }: { sched: Schedule | null; session: Session }) {
  const minutes = session.items.reduce((n, i) => n + i.minutes, 0);
  const level = sessionLevel(session);
  const run = (`/training/run?id=${session.id}` + (sched ? `&schedule=${sched.id}` : "")) as Route;
  return (
    <section className="flex flex-col gap-3.5 rounded-[24px] bg-[#14213D] p-5 text-white dark:border dark:border-[#2A3B5E] dark:bg-[#1C2C4F]">
      {sched ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-sm bg-[#E01E3C] px-2 py-1 text-[12px] leading-4 font-bold">{relativeWhen(sched.start_at)}</span>
          <span className="text-[13px] leading-4 text-[#B8DDF2]">
            {[sched.place_name, sched.team_id ? `${sched.going_count}명 참석` : null].filter(Boolean).join(" · ")}
          </span>
        </div>
      ) : (
        <span className="text-[13px] leading-4 text-[#B8DDF2]">최근에 만든 훈련</span>
      )}
      <div>
        <h2 className="text-[20px] leading-7 font-bold">{session.title}</h2>
        <p className="mt-1 font-display text-[15px] leading-5 text-[#B8DDF2]">
          {[`${minutes}분`, `드릴 ${session.items.length}개`, level ? `난이도 ${level}` : null].filter(Boolean).join(" · ")}
        </p>
      </div>
      <PhaseBar s={session} />
      <div className="flex gap-2">
        <Link
          href={run}
          className="flex h-12 flex-1 items-center justify-center gap-1.5 rounded-md bg-[#B8DDF2] text-[15px] font-bold text-[#14213D] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          <Play aria-hidden className="size-[18px]" fill="currentColor" />
          진행 시작
        </Link>
        <Link
          href={`/training/build?id=${session.id}` as Route}
          className="flex h-12 items-center justify-center rounded-md border border-[#6A80AA] px-4 text-[14px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          {session.can_edit ? "편집" : "보기"}
        </Link>
      </div>
    </section>
  );
}

function NextEvent({ s }: { s: Schedule }) {
  const rsvp = useSetRsvp(s.id);
  const [err, setErr] = useState<string | null>(null);
  const k = dayKey(s.start_at);
  return (
    <section className="flex flex-col gap-3 rounded-lg bg-card p-4 shadow-card dark:border dark:border-border">
      <div className="flex items-baseline justify-between">
        <h2 className="text-[16px] leading-6 font-bold">다음 일정</h2>
        {s.team_id ? (
          <span className="text-[13px] text-muted-foreground">
            참석 {s.going_count} / {s.member_count}
          </span>
        ) : null}
      </div>
      <Link href={`/schedule/view?id=${s.id}` as Route} className="flex items-center gap-3">
        <span className="flex h-14 w-[52px] shrink-0 flex-col items-center justify-center rounded-md bg-secondary text-secondary-foreground">
          <span className="text-[12px] leading-4 text-muted-foreground">{weekday(k)}</span>
          <span className="font-display text-[22px] leading-[26px] font-bold">{dayNumber(k)}</span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[16px] leading-[22px] font-semibold">{s.title}</span>
          <span className="mt-0.5 block truncate text-[13px] leading-[18px] text-muted-foreground">
            {[time(s.start_at), s.place_name ?? TYPE_LABEL[s.type]].filter(Boolean).join(" · ")}
          </span>
        </span>
      </Link>
      {s.team_id ? (
        <div className="flex gap-2">
          {(["going", "not_going"] as const).map((st) => (
            <Button
              key={st}
              variant={s.my_rsvp === st ? "primary" : "outline"}
              aria-pressed={s.my_rsvp === st}
              className="h-11 flex-1"
              busy={rsvp.isPending && rsvp.variables === st}
              onClick={() => rsvp.mutate(st, { onError: (e) => setErr(e.message) })}
            >
              {RSVP_LABEL[st]}
            </Button>
          ))}
        </div>
      ) : null}
      {err ? (
        <p role="alert" className="text-caption text-destructive">
          {err}
        </p>
      ) : null}
    </section>
  );
}

/** The last training log's drills, done ones first: a quick "what did we do last time". */
function RecentDrills() {
  const logs = useLogs();
  const latest = logs.data?.[0] ?? null;
  const log = useLog(latest?.id ?? null);
  if (logs.isPending || (latest && log.isPending)) return null;
  const drills = [...(log.data?.drills ?? [])].sort((a, b) => Number(b.completed) - Number(a.completed)).slice(0, 3);
  return (
    <section aria-labelledby="recent-drills" className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4 shadow-card">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="recent-drills" className="text-[16px] leading-6 font-bold">
          최근에 한 드릴
        </h2>
        {latest ? (
          <Link href={`/records/log?id=${latest.id}` as Route} className="-my-2 flex h-10 items-center text-caption text-muted-foreground underline-offset-2 hover:underline">
            {shortDate(latest.started_at)} 훈련
          </Link>
        ) : null}
      </div>
      {drills.length ? (
        <ul className="-mx-2 flex flex-col">
          {drills.map((d) => (
            <li key={d.drill_id}>
              <Link href={`/drills/view?id=${d.drill_id}` as Route} className="flex min-h-11 items-center gap-2.5 rounded-md px-2 py-1.5 hover:bg-muted">
                {d.completed ? (
                  <CheckCircle2 aria-label="완료" className="size-5 shrink-0 text-primary" />
                ) : (
                  <Circle aria-label="건너뜀" className="size-5 shrink-0 text-muted-foreground" />
                )}
                <span className="min-w-0 flex-1 truncate text-[15px] leading-[22px] font-medium">{d.drill_name}</span>
                <span className="shrink-0 text-caption text-muted-foreground">{PHASE_LABEL[d.phase]}</span>
                <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-body-sm text-muted-foreground">훈련을 끝내고 기록하면 한 드릴이 여기 보여요.</p>
      )}
    </section>
  );
}

function shortDate(iso: string) {
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

export default function HomePage() {
  const me = useMyProfile();
  const scope = useTeamScope(me.data?.teams);
  const name = me.data?.profile?.name ?? "";
  const teamId = scope.current?.team_id ?? null;
  const today = dayKey(new Date());
  // From a few hours ago, so a training that started a moment ago still shows.
  const [from] = useState(() => new Date(Date.now() - 3 * 3_600_000));
  const schedules = useSchedules(from, startOfDay(addDays(today, 15)));
  const mine = (schedules.data ?? []).filter((s) => (teamId ? s.team_id === teamId : !s.team_id));
  const trainingSched = mine.find((s) => s.type === "training" && s.session_id) ?? null;
  const linked = useSession(trainingSched?.session_id ?? null);
  const sessions = useSessions(teamId, me.isSuccess && schedules.isSuccess && !trainingSched);
  const fallback = sessions.data?.[0];
  const recent = useSession(!trainingSched && fallback ? fallback.id : null);
  const session = trainingSched ? linked.data : recent.data;
  const next = mine.find((s) => s.id !== trainingSched?.id && new Date(s.start_at) > new Date());
  const waiting = useOutbox().filter((p) => !p.logId).length;

  const headline =
    trainingSched && dayKey(trainingSched.start_at) === today
      ? scope.current
        ? "오늘 팀 훈련이 있어요"
        : "오늘 훈련이 있어요"
      : trainingSched
        ? `다음 훈련은 ${relativeWhen(trainingSched.start_at).split(" ")[0]}이에요`
        : scope.current
          ? `${scope.current.name} 훈련을 준비해요`
          : "오늘도 훈련해요";

  return (
    <div className="flex flex-col gap-3">
      <div>
        <p className="text-[14px] leading-5 text-muted-foreground">
          {name}님 · {dateLabel(new Date())}
        </p>
        <h1 className="mt-0.5 text-[24px] leading-8 font-bold tracking-[-0.01em] lg:text-title-1">{headline}</h1>
      </div>

      {waiting ? (
        <Link href="/records/logs" className="flex items-center gap-2 rounded-md bg-warning-subtle px-3 py-2 text-body-sm">
          <CloudUpload aria-hidden className="size-4 shrink-0" />
          보내지 못한 기록 {waiting}개 · 연결되면 자동으로 보내요
        </Link>
      ) : null}

      <div className="grid gap-3 lg:grid-cols-2 lg:items-start lg:gap-4">
        {schedules.isPending || (trainingSched && linked.isPending) ? (
          <Loading />
        ) : session ? (
          <TrainingCard sched={trainingSched} session={session} />
        ) : (
          <EmptyState
            title="잡힌 훈련이 없어요"
            body="조건을 넣으면 드릴을 골라 훈련을 짜 드려요. 일정에 훈련을 연결하면 여기서 바로 시작할 수 있어요."
            action={<ButtonLink href="/training/new">훈련 만들기</ButtonLink>}
          />
        )}
        <div className="flex flex-col gap-3">
          {next ? <NextEvent s={next} /> : null}
          <RecentDrills />
          <InstallCard />
        </div>
      </div>
    </div>
  );
}
