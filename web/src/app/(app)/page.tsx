"use client";

import { CloudUpload, Play } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useState } from "react";
import { InstallCard } from "@/components/shell/install-card";
import { Button, ButtonLink } from "@/components/ui/button";
import { EmptyState, Loading } from "@/components/ui/states";
import type { Schedule, Session } from "@/lib/api/types";
import { addDays, dayKey, dayNumber, relativeWhen, startOfDay, time, weekday } from "@/lib/dates";
import { minutesText } from "@/lib/logs";
import { useMyProfile } from "@/lib/me";
import { useOutbox } from "@/lib/outbox";
import { RSVP_LABEL, TYPE_LABEL, useSchedules, useSetRsvp } from "@/lib/schedules";
import { PHASE_LABEL, PHASES, useSession, useSessions } from "@/lib/sessions";
import { useTeamScope } from "@/lib/team-scope";

const dateLabel = (d: Date) => new Intl.DateTimeFormat("ko-KR", { month: "long", day: "numeric", weekday: "long", timeZone: "Asia/Seoul" }).format(d);
// On the dark training card: three steps of the card's own text color, so every phase stays visible.
const PHASE_BAR = { warmup: "bg-primary-foreground/45", main: "bg-primary-foreground", game: "bg-highlight", cooldown: "bg-primary-foreground/25" } as const;

function PhaseBar({ s }: { s: Session }) {
  const per = PHASES.map((p) => ({ p, m: s.items.filter((i) => i.phase === p).reduce((n, i) => n + i.minutes, 0) })).filter((x) => x.m);
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex h-2 gap-0.5 overflow-hidden rounded-full" aria-hidden>
        {per.map((x) => (
          <span key={x.p} className={PHASE_BAR[x.p]} style={{ flexGrow: x.m }} />
        ))}
      </div>
      <p className="flex gap-3 text-caption opacity-80">
        {per.map((x) => (
          <span key={x.p}>
            {PHASE_LABEL[x.p]} {x.m}
          </span>
        ))}
      </p>
    </div>
  );
}

/** The next training with a plan: when, where, how many are coming, and a button to run it. */
function TrainingCard({ sched, session }: { sched: Schedule | null; session: Session }) {
  const minutes = session.items.reduce((n, i) => n + i.minutes, 0);
  const run = (`/training/run?id=${session.id}` + (sched ? `&schedule=${sched.id}` : "")) as Route;
  return (
    <section className="flex flex-col gap-3 rounded-lg bg-primary p-4 text-primary-foreground shadow-card">
      {sched ? (
        <div className="flex flex-wrap items-center gap-2 text-caption">
          <span className="rounded-sm bg-highlight px-1.5 py-0.5 font-bold text-highlight-foreground">{relativeWhen(sched.start_at)}</span>
          <span className="opacity-80">
            {[sched.place_name, sched.team_id ? `${sched.going_count}명 참석` : null].filter(Boolean).join(" · ")}
          </span>
        </div>
      ) : (
        <span className="text-caption opacity-80">최근에 만든 훈련</span>
      )}
      <div>
        <h2 className="text-m-title-2">{session.title}</h2>
        <p className="text-body-sm opacity-80">
          {minutesText(minutes)} · 드릴 {session.items.length}개
        </p>
      </div>
      <div className="rounded-md bg-primary-foreground/10 p-3">
        <PhaseBar s={session} />
      </div>
      <div className="flex gap-2">
        <Link href={run} className="flex h-12 flex-1 items-center justify-center gap-1.5 rounded-md bg-primary-foreground text-[15px] font-bold text-primary">
          <Play aria-hidden className="size-5" />
          진행 시작
        </Link>
        <Link
          href={`/training/build?id=${session.id}` as Route}
          className="flex h-12 items-center justify-center rounded-md border border-primary-foreground/40 px-5 text-[15px] font-semibold"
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
    <section className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4 shadow-card">
      <div className="flex items-baseline justify-between">
        <h2 className="text-m-title-3">다음 일정</h2>
        {s.team_id ? (
          <span className="text-caption text-muted-foreground">
            참석 {s.going_count} / {s.member_count}
          </span>
        ) : null}
      </div>
      <Link href={`/schedule/view?id=${s.id}` as Route} className="flex items-center gap-3">
        <span className="flex size-12 shrink-0 flex-col items-center justify-center rounded-md bg-secondary text-secondary-foreground">
          <span className="text-[11px] font-semibold">{weekday(k)}</span>
          <span className="font-display text-[18px] leading-5 font-bold">{dayNumber(k)}</span>
        </span>
        <span className="min-w-0">
          <span className="block truncate text-[15px] font-semibold">{s.title}</span>
          <span className="block truncate text-caption text-muted-foreground">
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
              className="flex-1"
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
    <div className="flex flex-col gap-4">
      <div>
        <p className="text-body-sm text-muted-foreground">
          {name}님 · {dateLabel(new Date())}
        </p>
        <h1 className="mt-0.5 text-m-title-1 lg:text-title-1">{headline}</h1>
      </div>

      {waiting ? (
        <Link href="/records/logs" className="flex items-center gap-2 rounded-md bg-warning-subtle px-3 py-2 text-body-sm">
          <CloudUpload aria-hidden className="size-4 shrink-0" />
          보내지 못한 기록 {waiting}개 · 연결되면 자동으로 보내요
        </Link>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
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
        <div className="flex flex-col gap-4">
          {next ? <NextEvent s={next} /> : null}
          <InstallCard />
        </div>
      </div>
    </div>
  );
}
