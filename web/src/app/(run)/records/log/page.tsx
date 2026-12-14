"use client";

import { Check, CloudUpload, Lock, Sparkles, Trash2 } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Button } from "@/components/ui/button";
import { TaskPage } from "@/components/ui/page";
import { Sheet } from "@/components/ui/sheet";
import { ErrorState, Loading } from "@/components/ui/states";
import { TextArea } from "@/components/ui/textarea";
import type { Feedback, Log, LogPatch } from "@/lib/api/types";
import { eventWhen } from "@/lib/dates";
import { useDrills, shortName } from "@/lib/drills";
import { useDeleteLog, useFeedback, useLog, useUpdateLog } from "@/lib/logs";
import { findPending, flushOutbox, type Pending, updatePending, useOutbox } from "@/lib/outbox";

function Scale({ label, value, onChange }: { label: string; value: number | null; onChange: (v: number) => void }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-label">{label}</span>
      <div role="radiogroup" aria-label={label} className="flex gap-1.5">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            onClick={() => onChange(n)}
            className={
              "size-11 rounded-md border font-display text-[15px] font-bold " +
              (value === n ? "border-primary bg-primary text-primary-foreground" : "border-input bg-card")
            }
          >
            {n}
          </button>
        ))}
      </div>
    </div>
  );
}

type Form = { focus: number | null; confidence: number | null; reflection: string };

function Summary({ minutes, done, total, attendance }: { minutes: number; done: number; total: number; attendance: number | null }) {
  const cells: [string, string, string][] = [
    [String(minutes), "분", "진행 시간"],
    [`${done}`, ` / ${total}`, "완료 드릴"],
    ...(attendance != null ? ([[String(attendance), "명", "출석"]] as [string, string, string][]) : []),
  ];
  return (
    <section className={"grid gap-2 " + (cells.length === 3 ? "grid-cols-3" : "grid-cols-2")}>
      {cells.map(([v, unit, label]) => (
        <div key={label} className="rounded-lg border border-border bg-card p-3 text-center">
          <p>
            <span className="font-display text-[24px] leading-7 font-bold tabular">{v}</span>
            <span className="text-caption text-muted-foreground">{unit}</span>
          </p>
          <p className="text-caption text-muted-foreground">{label}</p>
        </div>
      ))}
    </section>
  );
}

function FeedbackCard({ fb, teamNotes }: { fb: Feedback; teamNotes: string[] | null | undefined }) {
  const [tab, setTab] = useState<"tech" | "mental" | "team">("tech");
  const t = fb.technical;
  const tabs = [["tech", "기술"], ...(fb.mental ? [["mental", "멘탈"]] : []), ...(teamNotes?.length ? [["team", "팀"]] : [])] as [
    "tech" | "mental" | "team",
    string,
  ][];
  return (
    <section className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4 shadow-card">
      <div className="flex items-center justify-between">
        <h2 className="text-m-title-3">코치 피드백</h2>
        <span className="rounded-sm bg-muted px-1.5 py-0.5 text-[11px] font-semibold text-muted-foreground">{fb.source === "llm" ? "AI 생성" : "규칙으로 정리"}</span>
      </div>
      {tabs.length > 1 ? (
        <div role="tablist" className="flex rounded-md bg-muted p-0.5">
          {tabs.map(([k, label]) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={tab === k}
              onClick={() => setTab(k)}
              className={"h-10 flex-1 rounded-sm text-[14px] " + (tab === k ? "bg-card font-bold shadow-card" : "font-semibold text-muted-foreground")}
            >
              {label}
            </button>
          ))}
        </div>
      ) : null}
      {tab === "team" && teamNotes?.length ? (
        <ul className="flex list-disc flex-col gap-1.5 pl-5 text-body-sm">
          {teamNotes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      ) : tab === "tech" || !fb.mental ? (
        <div className="flex flex-col gap-3 text-body-sm">
          <div>
            <p className="text-label text-muted-foreground">잘한 점</p>
            <ul className="mt-1 list-disc pl-5">
              {t.strengths.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          </div>
          <div>
            <p className="text-label text-muted-foreground">보완할 점</p>
            <ul className="mt-1 list-disc pl-5">
              {t.improvements.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          </div>
          <p className="rounded-md bg-secondary px-3 py-2">
            <strong>다음 훈련</strong> · {t.next_suggestion}
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-2 text-body-sm">
          <p>{fb.mental.encouragement}</p>
          <ul className="list-disc pl-5">
            {fb.mental.routines.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </div>
      )}
      <p className="text-caption text-muted-foreground">
        {tab === "team" ? "팀 일정과 이 기록으로 정리했어요" : `최근 기록 ${fb.based_on}개 기반 · 상담이 아닌 훈련 코칭이에요`}
      </p>
    </section>
  );
}

function DrillList({ items }: { items: { name: string; minutes: number; done: boolean }[] }) {
  return (
    <section className="flex flex-col gap-1.5">
      <h2 className="text-m-title-3">드릴</h2>
      {items.map((d, i) => (
        <div key={i} className="flex items-center gap-2 rounded-md bg-card px-3 py-2 text-body-sm">
          {d.done ? <Check aria-label="끝냄" className="size-4 text-success" /> : <span className="text-caption text-muted-foreground">건너뜀</span>}
          <span className="min-w-0 flex-1 truncate">{d.name}</span>
          <span className="tabular text-muted-foreground">{d.minutes}분</span>
        </div>
      ))}
    </section>
  );
}

function Editor({ initial, onSave, saving }: { initial: Form; onSave: (f: Form) => void; saving: boolean }) {
  const [f, setF] = useState<Form>(initial);
  return (
    <section className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4 shadow-card">
      <div className="flex items-center justify-between">
        <h2 className="text-m-title-3">오늘 나는 어땠나요?</h2>
        <span className="flex items-center gap-1 text-caption text-muted-foreground">
          <Lock aria-hidden className="size-3.5" />
          나만 볼 수 있어요
        </span>
      </div>
      <Scale label="집중" value={f.focus} onChange={(v) => setF({ ...f, focus: v })} />
      <Scale label="자신감" value={f.confidence} onChange={(v) => setF({ ...f, confidence: v })} />
      <p className="flex justify-between text-caption text-muted-foreground">
        <span>1 낮음</span>
        <span>5 높음</span>
      </p>
      <TextArea label="소감" placeholder="잘된 점, 아쉬운 점" maxLength={1000} value={f.reflection} onChange={(e) => setF({ ...f, reflection: e.target.value })} />
      <Button onClick={() => onSave(f)} busy={saving}>
        기록 저장
      </Button>
    </section>
  );
}

function toPatch(f: Form): LogPatch {
  return { focus: f.focus, confidence: f.confidence, reflection: f.reflection.trim() || null };
}

/** A record the server has. */
function Saved({ log }: { log: Log }) {
  const router = useRouter();
  const save = useUpdateLog(log.id);
  const feedback = useFeedback(log.id);
  const remove = useDeleteLog();
  const [saved, setSaved] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const minutes = Math.round((log.duration_seconds ?? 0) / 60);
  return (
    <TaskPage
      title="훈련 기록"
      step={`${log.session_title} · ${eventWhen(log.started_at)}`}
      back="/records/logs"
      backIcon="close"
      action={
        <button type="button" aria-label="기록 삭제" onClick={() => setConfirm(true)} className="flex size-11 items-center justify-center rounded-md hover:bg-muted">
          <Trash2 aria-hidden className="size-5" />
        </button>
      }
    >
      <Summary minutes={minutes} done={log.drills.filter((d) => d.completed).length} total={log.drills.length} attendance={log.attendance} />
      <Editor
        initial={{ focus: log.focus, confidence: log.confidence, reflection: log.reflection ?? "" }}
        saving={save.isPending}
        onSave={(f) => save.mutate(toPatch(f), { onSuccess: () => setSaved(true) })}
      />
      {saved ? (
        <p role="status" className="text-caption text-success">
          저장했어요
        </p>
      ) : null}
      {save.error ? <ErrorState error={save.error} /> : null}

      {log.feedback ? <FeedbackCard fb={log.feedback} teamNotes={log.team_notes} /> : null}
      <Button variant={log.feedback ? "outline" : "primary"} onClick={() => feedback.mutate()} busy={feedback.isPending}>
        <Sparkles aria-hidden className="size-4" />
        {log.feedback ? "피드백 다시 받기" : "코치 피드백 받기"}
      </Button>
      {feedback.error ? <ErrorState error={feedback.error} /> : null}

      <DrillList items={log.drills.map((d) => ({ name: shortName(d.drill_name), minutes: d.planned_minutes, done: d.completed }))} />

      <Sheet open={confirm} onClose={() => setConfirm(false)} title="기록을 지울까요?">
        <p className="text-body-sm text-muted-foreground">점수, 소감, 피드백이 함께 지워지고 통계에서도 빠져요.</p>
        <Button variant="destructive" busy={remove.isPending} onClick={() => remove.mutate(log.id, { onSuccess: () => router.replace("/records/logs") })}>
          삭제
        </Button>
      </Sheet>
    </TaskPage>
  );
}

/** A record still waiting on this phone to be sent. */
function Waiting({ p }: { p: Pending }) {
  const router = useRouter();
  const drills = useDrills();
  const names = new Map((drills.data ?? []).map((d) => [d.id, shortName(d.name)]));
  const minutes = Math.round(p.body.duration_seconds / 60);
  const cur = { ...p.body, ...(p.patch ?? {}) };
  return (
    <TaskPage title="훈련 기록" step={`${p.title} · ${eventWhen(p.body.started_at)}`} back="/records/logs" backIcon="close">
      <p role="status" className="flex items-center gap-2 rounded-md bg-warning-subtle px-3 py-2 text-body-sm">
        <CloudUpload aria-hidden className="size-4 shrink-0" />
        {p.error ?? "아직 보내지 못했어요. 이 휴대폰에 저장돼 있고 연결되면 자동으로 보내요."}
      </p>
      <Summary minutes={minutes} done={p.body.drills.filter((d) => d.completed).length} total={p.body.drills.length} attendance={null} />
      <Editor
        initial={{ focus: cur.focus ?? null, confidence: cur.confidence ?? null, reflection: cur.reflection ?? "" }}
        saving={false}
        onSave={(f) => {
          updatePending(p.key, (x) => ({ ...x, patch: { ...(x.patch ?? {}), ...toPatch(f) } }));
          void flushOutbox();
          router.replace("/records");
        }}
      />
      <p className="text-caption text-muted-foreground">피드백은 기록을 보낸 뒤에 받을 수 있어요.</p>
      <DrillList items={p.body.drills.map((d) => ({ name: names.get(d.drill_id) ?? "드릴", minutes: d.planned_minutes, done: d.completed }))} />
    </TaskPage>
  );
}

function View() {
  const params = useSearchParams();
  const key = params.get("key");
  useOutbox(); // re-render when a waiting record is sent
  const pending = key ? findPending(key) : undefined;
  const id = params.get("id") ?? pending?.logId ?? null;
  const log = useLog(id);
  if (pending && !pending.logId) return <Waiting p={pending} />;
  if (!id)
    return (
      <TaskPage title="훈련 기록" back="/records/logs">
        <ErrorState error={null} />
      </TaskPage>
    );
  if (log.isPending)
    return (
      <TaskPage title="훈련 기록" back="/records/logs">
        <Loading />
      </TaskPage>
    );
  if (log.isError)
    return (
      <TaskPage title="훈련 기록" back="/records/logs">
        <ErrorState error={log.error} onRetry={() => void log.refetch()} />
      </TaskPage>
    );
  return <Saved key={log.data.id} log={log.data} />;
}

export default function Page() {
  return (
    <Suspense>
      <View />
    </Suspense>
  );
}
