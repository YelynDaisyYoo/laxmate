"use client";

import { useQueries } from "@tanstack/react-query";
import { Check, ChevronLeft, Pause, Play, SkipForward, WifiOff, X } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, useSyncExternalStore } from "react";
import { DrillDiagram } from "@/components/drills/drill-diagram";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { ErrorState, Loading } from "@/components/ui/states";
import { api, call } from "@/lib/api/client";
import type { DrillDetail, Session } from "@/lib/api/types";
import { drillKeys, players, shortName, SPACE_LABEL } from "@/lib/drills";
import { clock, minutesText, useStats } from "@/lib/logs";
import { addPending, flushOutbox } from "@/lib/outbox";
import {
  advance,
  back,
  currentSeconds,
  finish,
  minutesLeft,
  newKey,
  pause,
  resume,
  type Run,
  type RunDrill,
  toLogBody,
  totalPlanned,
  useRun,
  writeRun,
} from "@/lib/run";
import { PHASE_LABEL, useSession } from "@/lib/sessions";

function useOnline() {
  return useSyncExternalStore(
    (cb) => {
      window.addEventListener("online", cb);
      window.addEventListener("offline", cb);
      return () => {
        window.removeEventListener("online", cb);
        window.removeEventListener("offline", cb);
      };
    },
    () => navigator.onLine,
    () => true,
  );
}

/** Re-render every second while the clock runs. */
function useTick(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [active]);
  return now;
}

/** Keep the screen on while training runs (where the browser allows it). */
function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    const get = () => {
      if (document.visibilityState === "visible")
        navigator.wakeLock
          .request("screen")
          .then((l) => (lock = l))
          .catch(() => undefined);
    };
    get();
    document.addEventListener("visibilitychange", get);
    return () => {
      document.removeEventListener("visibilitychange", get);
      void lock?.release().catch(() => undefined);
    };
  }, [active]);
}

function toRunDrills(s: Session, details: Map<string, DrillDetail>): RunDrill[] {
  return s.items.map((i) => {
    const d = details.get(i.drill_id);
    return {
      drill_id: i.drill_id,
      name: d ? shortName(d.name) : i.drill_name,
      phase: i.phase,
      minutes: i.minutes,
      meta: d ? [players(d), SPACE_LABEL[d.space_required], d.requires_goalie ? "골리 필요" : null].filter(Boolean).join(" · ") : "",
      steps: d?.steps ?? [],
      diagram: d?.animation ?? null,
      coaching_points: d?.coaching_points ?? [],
      note: i.coaching_point,
    };
  });
}

/** Before starting: fetch the session and every drill's detail, so the run needs no network. */
function Prepare({ id, scheduleId }: { id: string; scheduleId: string | null }) {
  const { run } = useRun();
  const session = useSession(id);
  const ids = [...new Set((session.data?.items ?? []).map((i) => i.drill_id))];
  const details = useQueries({
    queries: ids.map((drillId) => ({
      queryKey: drillKeys.one(drillId),
      queryFn: () => call<DrillDetail>(api.GET("/drills/{drill_id}", { params: { path: { drill_id: drillId } } })),
      staleTime: 30 * 60_000,
    })),
  });
  const ready = details.filter((q) => q.isSuccess).length;
  const failed = details.find((q) => q.isError);
  const other = run && !run.finishedAt && run.sessionId !== id ? run : null;

  const start = () => {
    const s = session.data!;
    const map = new Map(details.filter((q) => q.data).map((q) => [q.data!.id, q.data!]));
    const now = Date.now();
    const drills = toRunDrills(s, map);
    writeRun({
      key: newKey(),
      sessionId: s.id,
      scheduleId,
      title: s.title,
      teamName: s.team_name,
      drills,
      index: 0,
      startedAt: now,
      spent: drills.map(() => 0),
      done: drills.map(() => false),
      runningSince: now,
      finishedAt: null,
    });
  };

  return (
    <div className="mx-auto flex min-h-dvh max-w-xl flex-col gap-5 bg-background px-4 pt-4 pb-[calc(20px+env(safe-area-inset-bottom))]">
      <header className="flex items-center gap-1">
        <Link href={`/training/build?id=${id}` as Route} aria-label="뒤로" className="-ml-2 flex size-11 items-center justify-center rounded-md">
          <ChevronLeft aria-hidden className="size-6" />
        </Link>
        <h1 className="text-m-title-3">진행 모드</h1>
      </header>
      {session.isPending ? (
        <Loading />
      ) : session.isError ? (
        <ErrorState error={session.error} onRetry={() => void session.refetch()} />
      ) : (
        <>
          <section className="flex flex-col gap-2 rounded-lg border border-border bg-card p-4 shadow-card">
            <p className="text-caption text-muted-foreground">{session.data.team_name ?? "개인 훈련"}</p>
            <h2 className="text-m-title-2">{session.data.title}</h2>
            <p className="text-body-sm text-muted-foreground">
              드릴 {session.data.items.length}개 · {minutesText(session.data.items.reduce((n, i) => n + i.minutes, 0))}
            </p>
            <p className="text-caption text-muted-foreground" aria-live="polite">
              {failed
                ? "드릴 설명 일부를 받지 못했어요. 이름과 시간만으로 진행할 수 있어요."
                : ready < ids.length
                  ? `드릴 설명 받는 중 · ${ready}/${ids.length}`
                  : "준비됐어요. 시작하면 인터넷이 끊겨도 계속 진행돼요."}
            </p>
          </section>
          <ul className="flex flex-col gap-1.5 text-body-sm">
            {session.data.items.map((i, n) => (
              <li key={n} className="flex justify-between gap-3 rounded-md bg-card px-3 py-2">
                <span className="truncate">
                  <span className="text-muted-foreground">{PHASE_LABEL[i.phase]} · </span>
                  {i.drill_name}
                </span>
                <span className="shrink-0 tabular">{i.minutes}분</span>
              </li>
            ))}
          </ul>
          {other ? (
            <p role="status" className="rounded-md bg-warning-subtle p-3 text-body-sm">
              ‘{other.title}’ 진행이 끝나지 않았어요. 새로 시작하면 그 진행은 기록 없이 사라져요.{" "}
              <Link href="/training/run" className="font-semibold underline">
                이어서 하기
              </Link>
            </p>
          ) : null}
          <div className="mt-auto flex flex-col gap-2">
            <Button size="lg" onClick={start} disabled={!failed && ready < ids.length}>
              <Play aria-hidden className="size-5" />
              훈련 시작
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

/** 크게 보기: the drill's court full screen on navy, with playback, while the clock keeps running. */
function RunVisual({ d, step, onStep, remain, onClose }: { d: RunDrill; step: number; onStep: (i: number) => void; remain: number; onClose: () => void }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  return (
    <div role="dialog" aria-modal aria-label={`${d.name} 크게 보기`} className="fixed inset-0 z-40 flex flex-col bg-[#0B1426] text-white">
      <div className="flex items-center gap-2 px-4 pt-[calc(12px+env(safe-area-inset-top))] pb-2">
        <h2 className="min-w-0 flex-1 truncate text-[16px] font-bold">{d.name}</h2>
        <button type="button" aria-label="닫기" onClick={onClose} className="flex size-11 items-center justify-center rounded-md hover:bg-white/10">
          <X aria-hidden className="size-6" />
        </button>
      </div>
      <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center gap-4 px-3">
        <DrillDiagram diagram={d.diagram} steps={d.steps} tone="dark" step={step} onStepChange={onStep} />
      </div>
      <p className="pb-[calc(24px+env(safe-area-inset-bottom))] text-center text-[15px] font-semibold text-white/70 tabular">
        {remain >= 0 ? `남은 시간 ${clock(remain)}` : `${clock(-remain)} 초과`}
      </p>
    </div>
  );
}

function Running({ run }: { run: Run }) {
  const router = useRouter();
  const { update } = useRun();
  const online = useOnline();
  const now = useTick(!!run.runningSince);
  useWakeLock(!!run.runningSince);
  const [menu, setMenu] = useState(false);
  const [big, setBig] = useState(false);
  const [stepOf, setStepOf] = useState<{ index: number; step: number }>({ index: run.index, step: 0 });
  const step = stepOf.index === run.index ? stepOf.step : 0;
  const setStep = (i: number) => setStepOf({ index: run.index, step: i });
  const d = run.drills[run.index]!;
  const next = run.drills[run.index + 1];
  const elapsed = currentSeconds(run, now);
  const remain = d.minutes * 60 - elapsed;
  const inPhase = run.drills.filter((x) => x.phase === d.phase);
  const posInPhase = run.drills.slice(0, run.index + 1).filter((x) => x.phase === d.phase).length;
  const total = totalPlanned(run);
  const last = run.index === run.drills.length - 1;
  const share = Math.min(1, Math.max(0, elapsed / (d.minutes * 60)));
  const hasDiagram = !!d.diagram;

  return (
    <div className="mx-auto flex min-h-dvh max-w-xl flex-col bg-card">
      <div role="status" className="flex items-center gap-2 bg-[#14213D] px-4 pt-[env(safe-area-inset-top)] text-[13px] text-white">
        {online ? (
          <span className="min-w-0 flex-1 truncate text-white/80">
            {run.teamName ?? "개인 훈련"} · {run.title}
          </span>
        ) : (
          <span className="flex flex-1 items-center gap-1.5">
            <WifiOff aria-hidden className="size-4" />
            오프라인 · 연결되면 자동 저장
          </span>
        )}
        <button type="button" onClick={() => setMenu(true)} className="flex h-11 items-center px-1 font-bold underline underline-offset-2">
          끝내기
        </button>
      </div>

      <div className="flex flex-col gap-1.5 px-4 pt-3.5">
        <div className="flex justify-between text-[12px] leading-4 text-muted-foreground">
          <span className="font-bold text-foreground">
            {PHASE_LABEL[d.phase]} {posInPhase} / {inPhase.length}
          </span>
          <span>
            전체 {total}분 중 {minutesLeft(run, now)}분 남음
          </span>
        </div>
        <div role="progressbar" aria-label="훈련 진행" aria-valuemin={0} aria-valuemax={run.drills.length} aria-valuenow={run.index} className="flex h-2 gap-1">
          {run.drills.map((x, i) => (
            <span
              key={i}
              style={{ flexGrow: x.minutes }}
              className={
                "overflow-hidden rounded-full " +
                (i < run.index ? (run.done[i] ? "bg-primary" : "bg-muted-foreground/40") : i === run.index ? "flex bg-highlight/30" : "bg-muted")
              }
            >
              {i === run.index ? <span className="block h-full bg-highlight" style={{ width: `${share * 100}%` }} /> : null}
            </span>
          ))}
        </div>
      </div>

      <p
        aria-label={remain >= 0 ? `남은 시간 ${clock(remain)}` : `${clock(-remain)} 초과`}
        className={"pt-2 text-center font-display text-[104px] leading-[1.05] font-extrabold tracking-[-0.04em] tabular " + (remain < 0 ? "text-highlight" : "")}
      >
        {remain >= 0 ? clock(remain) : `+${clock(-remain)}`}
      </p>
      {!run.runningSince ? <p className="text-center text-caption font-semibold text-muted-foreground">일시정지됨</p> : null}

      <main className="flex flex-1 flex-col gap-3 px-4 pt-2 pb-4">
        <div>
          <h1 className="text-[22px] leading-7 font-bold">{d.name}</h1>
          <p className="text-[13px] leading-[18px] text-muted-foreground">{d.meta || `${d.minutes}분`}</p>
        </div>
        {d.note ? <p className="rounded-md bg-secondary px-3 py-2 text-body-sm">“{d.note}”</p> : null}
        {hasDiagram ? <DrillDiagram key={run.index} diagram={d.diagram} steps={d.steps} compact step={step} onExpand={() => setBig(true)} /> : null}
        {d.steps.length ? (
          <ol className="flex flex-col gap-1">
            {d.steps.map((st, n) => {
              const on = hasDiagram && n === step;
              const row = (
                <>
                  <span
                    aria-hidden
                    className={
                      "flex size-6 shrink-0 items-center justify-center rounded-full font-display text-[12px] font-bold " +
                      (on ? "bg-highlight text-highlight-foreground" : "bg-secondary text-secondary-foreground")
                    }
                  >
                    {n + 1}
                  </span>
                  <span className={"text-[15px] leading-[22px] " + (on ? "font-bold" : "")}>{st.title ? `${st.title} · ${st.text}` : st.text}</span>
                </>
              );
              return (
                <li key={n}>
                  {hasDiagram ? (
                    <button type="button" aria-current={on ? "step" : undefined} onClick={() => setStep(n)} className="flex min-h-10 w-full items-start gap-3 rounded-md py-1 text-left">
                      {row}
                    </button>
                  ) : (
                    <div className="flex items-start gap-3 py-1">{row}</div>
                  )}
                </li>
              );
            })}
          </ol>
        ) : null}
        {d.coaching_points.length ? (
          <section className="rounded-lg bg-secondary px-4 py-3 text-secondary-foreground">
            <p className="text-[14px] font-bold">코칭 포인트</p>
            <ul className="mt-1 flex list-disc flex-col gap-0.5 pl-5 text-[14px] leading-5">
              {d.coaching_points.map((cp, n) => (
                <li key={n}>{cp}</li>
              ))}
            </ul>
          </section>
        ) : null}
      </main>

      <div className="sticky bottom-0 flex flex-col gap-2.5 bg-card px-4 pt-2.5 pb-[calc(24px+env(safe-area-inset-bottom))]">
        <p className="truncate border-t border-border pt-2.5 text-[13px] text-muted-foreground">{next ? `다음: ${next.name} · ${next.minutes}분` : "마지막 드릴이에요"}</p>
        <div className="flex gap-2.5">
          <button
            type="button"
            aria-label={run.runningSince ? "일시정지" : "다시 시작"}
            aria-pressed={!run.runningSince}
            onClick={() => update((r) => (r.runningSince ? pause(r) : resume(r)))}
            className="flex h-16 w-[88px] shrink-0 items-center justify-center rounded-[16px] border-2 border-primary text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {run.runningSince ? <Pause aria-hidden className="size-6" fill="currentColor" /> : <Play aria-hidden className="size-6" fill="currentColor" />}
          </button>
          <button
            type="button"
            onClick={() => update((r) => advance(r, true))}
            className="flex h-16 flex-1 items-center justify-center rounded-[16px] bg-primary text-[20px] font-bold text-primary-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {last ? "훈련 끝내기" : "다음 드릴 →"}
          </button>
        </div>
      </div>

      {big && hasDiagram ? <RunVisual d={d} step={step} onStep={setStep} remain={remain} onClose={() => setBig(false)} /> : null}

      <Sheet open={menu} onClose={() => setMenu(false)} title="훈련을 끝낼까요?">
        <p className="text-body-sm text-muted-foreground">지금까지 한 내용으로 기록을 남겨요. 지금 드릴은 끝낸 것으로 칠까요?</p>
        <Button onClick={() => update((r) => finish({ ...r, done: r.done.map((x, i) => (i === r.index ? true : x)) }))}>끝낸 것으로 하고 마치기</Button>
        <Button variant="outline" onClick={() => update((r) => finish(r))}>
          여기까지만 하고 마치기
        </Button>
        <div className="flex gap-2 border-t border-border pt-3">
          <Button
            variant="outline"
            className="flex-1"
            disabled={run.index === 0}
            onClick={() => {
              update((r) => back(r));
              setMenu(false);
            }}
          >
            <ChevronLeft aria-hidden className="size-4" />
            이전 드릴로
          </Button>
          <Button
            variant="outline"
            className="flex-1"
            disabled={last}
            onClick={() => {
              update((r) => advance(r, false));
              setMenu(false);
            }}
          >
            이 드릴 건너뛰기
            <SkipForward aria-hidden className="size-4" />
          </Button>
        </div>
        <Button
          variant="ghost"
          className="text-danger"
          onClick={() => {
            writeRun(null);
            router.replace("/training");
          }}
        >
          기록 없이 그만두기
        </Button>
      </Sheet>
    </div>
  );
}

function Done({ run }: { run: Run }) {
  const router = useRouter();
  const stats = useStats("all");
  const minutes = Math.round(((run.finishedAt ?? run.startedAt) - run.startedAt) / 60000);
  const done = run.done.filter(Boolean).length;
  // This run is not in the stats yet: count it in.
  const attended = stats.data ? (stats.data.attended ?? 0) + (run.scheduleId ? 1 : 0) : null;
  const streak = stats.data ? (stats.data.streak_weeks ?? 0) + (stats.data.this_week_logged ? 0 : 1) : null;
  const keep = (next: Route) => {
    // The record is saved either way; "나중에" only skips the scores and reflection.
    addPending({ key: run.key, body: toLogBody(run), title: run.title });
    writeRun(null);
    void flushOutbox();
    router.replace(next);
  };
  const tiles: [string, string][] = [
    [`${done}/${run.drills.length}`, "드릴"],
    [attended === null ? "–" : String(attended), "출석"],
    [streak === null ? "–" : `${streak}주`, "연속"],
  ];
  return (
    <div className="mx-auto flex min-h-dvh max-w-xl flex-col bg-background">
      <main className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-8 text-center">
        <span aria-hidden className="flex size-28 items-center justify-center rounded-[28px] bg-[#14213D]">
          {/* eslint-disable-next-line @next/next/no-img-element -- a static svg in /public */}
          <img src="/brand/laxmate-icon-dark.svg" alt="" className="size-20" />
        </span>
        <p className="mt-2 flex items-center gap-1.5 text-[14px] font-semibold text-success">
          <Check aria-hidden className="size-4" strokeWidth={3} />
          훈련 완료
        </p>
        <h1 className="font-display text-[32px] leading-[38px] font-extrabold tracking-[-0.02em]">{minutes}분, 잘했어요</h1>
        <div className="mt-2 grid w-full grid-cols-3 gap-2">
          {tiles.map(([v, l]) => (
            <div key={l} className="rounded-[14px] border border-border bg-card py-3">
              <p className="font-display text-[22px] leading-7 font-bold tabular">{v}</p>
              <p className="text-[12px] leading-4 text-muted-foreground">{l}</p>
            </div>
          ))}
        </div>
        <p className="mt-2 text-[15px] leading-[23px] text-muted-foreground">
          훈련 기록을 남겨주세요.
          <br />
          다음 훈련과 피드백이 더 정확해져요.
        </p>
      </main>
      <div className="flex gap-2 border-t border-border bg-card px-4 pt-3 pb-[calc(20px+env(safe-area-inset-bottom))]">
        <Button variant="outline" size="lg" className="flex-1" onClick={() => keep("/training")}>
          나중에
        </Button>
        <Button size="lg" className="flex-1" onClick={() => keep(`/records/log?key=${run.key}` as Route)}>
          기록 남기기
        </Button>
      </div>
    </div>
  );
}

function RunPage() {
  const params = useSearchParams();
  const id = params.get("id");
  const scheduleId = params.get("schedule");
  const { run } = useRun();
  // A run in progress always comes first, whichever link opened this page.
  if (run && run.finishedAt) return <Done run={run} />;
  if (run && (!id || run.sessionId === id)) return <Running run={run} />;
  if (!id)
    return (
      <div className="p-6">
        <ErrorState error={null} />
      </div>
    );
  return <Prepare id={id} scheduleId={scheduleId} />;
}

export default function Page() {
  return (
    <Suspense>
      <RunPage />
    </Suspense>
  );
}
