"use client";

import { ChevronRight, CloudUpload, Sparkles } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { TaskPage } from "@/components/ui/page";
import { EmptyState, ErrorState, Loading } from "@/components/ui/states";
import { eventWhen } from "@/lib/dates";
import { minutesText, useLogs } from "@/lib/logs";
import { useOutbox } from "@/lib/outbox";

export default function Page() {
  const logs = useLogs();
  const waiting = useOutbox().filter((p) => !p.logId);
  return (
    <TaskPage title="훈련 기록" back="/records">
      {waiting.map((p) => (
        <Link
          key={p.key}
          href={`/records/log?key=${p.key}` as Route}
          className="flex items-center gap-3 rounded-md border border-dashed border-border bg-card px-3 py-3"
        >
          <CloudUpload aria-hidden className="size-5 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] font-semibold">{p.title}</span>
            <span className="block text-caption text-muted-foreground">{p.error ?? "보내기 기다리는 중 · 연결되면 자동으로 보내요"}</span>
          </span>
        </Link>
      ))}
      {logs.isPending ? (
        <Loading />
      ) : logs.isError ? (
        <ErrorState error={logs.error} onRetry={() => void logs.refetch()} />
      ) : logs.data.length === 0 && waiting.length === 0 ? (
        <EmptyState title="아직 기록이 없어요" body="훈련을 진행 모드로 끝내면 여기에 남아요." />
      ) : (
        <div className="flex flex-col gap-2">
          {logs.data.map((l) => (
            <Link
              key={l.id}
              href={`/records/log?id=${l.id}` as Route}
              className="flex min-w-0 items-center gap-3 rounded-md border border-border bg-card px-3 py-3 shadow-card"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-semibold">{l.session_title}</span>
                <span className="block truncate text-caption text-muted-foreground">
                  {[eventWhen(l.started_at), l.duration_seconds != null ? minutesText(Math.round(l.duration_seconds / 60)) : null, `드릴 ${l.completed_count}/${l.drill_count}`]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </span>
              {l.has_feedback ? <Sparkles aria-label="피드백 있음" className="size-4 shrink-0 text-highlight" /> : null}
              <ChevronRight aria-hidden className="size-5 shrink-0 text-muted-foreground" />
            </Link>
          ))}
        </div>
      )}
    </TaskPage>
  );
}
