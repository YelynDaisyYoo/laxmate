"use client";

import { CheckCircle2, ClipboardPaste, ListVideo } from "lucide-react";
import type { Route } from "next";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { TaskPage } from "@/components/ui/page";
import { Segmented } from "@/components/ui/segmented";
import { ErrorState } from "@/components/ui/states";
import { TextArea } from "@/components/ui/textarea";
import type { Resolved } from "@/lib/api/types";
import { addDays, dayKey, eventWhen, startOfDay } from "@/lib/dates";
import { videoLength } from "@/lib/logs";
import { useMyProfile } from "@/lib/me";
import { useSchedule, useSchedules } from "@/lib/schedules";
import { useTeamScope } from "@/lib/team-scope";
import { useAddVideo, useResolve } from "@/lib/videos";

function AddForm() {
  const router = useRouter();
  const params = useSearchParams();
  const me = useMyProfile();
  const scope = useTeamScope(me.data?.teams);
  const team = scope.current;
  const resolve = useResolve();
  const add = useAddVideo();
  const [url, setUrl] = useState("");
  const [found, setFound] = useState<Resolved | null>(null);
  const [title, setTitle] = useState("");
  const [scheduleId, setScheduleId] = useState<string | null>(params.get("schedule"));
  // Opened from a schedule: the training day is that schedule's day until the user picks another.
  const linked = useSchedule(params.get("schedule"));
  const [picked, setPicked] = useState<string | null>(null);
  const day = picked ?? (linked.data ? dayKey(linked.data.start_at) : dayKey(new Date()));
  const setDay = setPicked;
  const [visibility, setVisibility] = useState<"team" | "private">(team ? "team" : "private");
  const [memo, setMemo] = useState("");
  // Schedules on the chosen day, to link the video to (training or game).
  const sched = useSchedules(startOfDay(day), startOfDay(addDays(day, 1)));
  const dayItems = (sched.data ?? []).filter((s) => !team || s.team_id === team.team_id || !s.team_id);

  const input = useRef<HTMLInputElement>(null);
  // Empty field: the button pastes from the clipboard and checks the link in one tap.
  const paste = async () => {
    try {
      const text = (await navigator.clipboard.readText()).trim();
      if (!text) return;
      setUrl(text);
      setFound(null);
      if (text.length >= 8) check(text);
    } catch {
      // The browser said no (permission or insecure page): put the cursor in the field to paste by hand.
      input.current?.focus();
    }
  };

  const check = (link = url) =>
    resolve.mutate(link.trim(), {
      onSuccess: (r) => {
        setFound(r);
        if (!title) setTitle(r.title.slice(0, 80));
      },
    });

  const submit = () =>
    add.mutate(
      {
        url: url.trim(),
        title: title.trim() || null,
        recorded_on: day,
        team_id: team?.team_id ?? null,
        schedule_id: scheduleId,
        visibility: team ? visibility : "private",
        memo: memo.trim() || null,
      },
      { onSuccess: (v) => router.replace(`/videos/view?id=${v.id}` as Route) },
    );

  return (
    <TaskPage
      title="영상 추가"
      step={team ? team.name : "나만 보는 영상"}
      back="/videos"
      backIcon="close"
      footer={
        <Button size="lg" className="flex-1" disabled={!found} busy={add.isPending} onClick={submit}>
          추가하기
        </Button>
      }
    >
      <section className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4 shadow-card">
        <h2 className="text-m-title-3">유튜브 링크</h2>
        <div className="flex gap-2">
          <input
            ref={input}
            aria-label="유튜브 링크"
            placeholder="유튜브 영상·재생목록 링크"
            inputMode="url"
            value={url}
            onChange={(e) => {
              setUrl(e.target.value);
              setFound(null);
            }}
            className="h-12 min-w-0 flex-1 rounded-md border border-input bg-card px-3 text-body"
          />
          {url.trim() ? (
            <Button variant="outline" className="h-12" onClick={() => check()} busy={resolve.isPending} disabled={url.trim().length < 8}>
              확인
            </Button>
          ) : (
            <Button variant="outline" className="h-12 gap-1" onClick={paste} busy={resolve.isPending}>
              <ClipboardPaste aria-hidden className="size-4" />
              붙여넣기
            </Button>
          )}
        </div>
        <p className="text-caption text-muted-foreground">공개 또는 미등록 영상만 넣을 수 있어요. 비공개 영상은 다른 팀원이 볼 수 없어요.</p>
        {resolve.error ? <ErrorState error={resolve.error} /> : null}
        {found ? (
          <div className="flex gap-3 rounded-md bg-secondary p-2">
            <span aria-hidden className="relative h-[68px] w-[120px] shrink-0 overflow-hidden rounded-sm bg-muted">
              {found.thumbnail_url ? (
                // eslint-disable-next-line @next/next/no-img-element -- YouTube thumbnail
                <img src={found.thumbnail_url} alt="" className="size-full object-cover" onError={(e) => (e.currentTarget.style.visibility = "hidden")} />
              ) : null}
              {found.kind === "playlist" ? (
                <span className="absolute right-1 bottom-1 flex items-center gap-0.5 rounded-sm bg-black/75 px-1 text-[11px] text-white">
                  <ListVideo className="size-3" />
                  {found.item_count ?? ""}
                </span>
              ) : found.duration_seconds != null ? (
                <span className="absolute right-1 bottom-1 rounded-sm bg-black/75 px-1 text-[11px] font-semibold text-white tabular">{videoLength(found.duration_seconds)}</span>
              ) : null}
            </span>
            <div className="min-w-0">
              <p className="flex items-center gap-1 text-caption font-semibold text-success">
                <CheckCircle2 aria-hidden className="size-4" />
                {found.kind === "playlist" ? "재생목록을 찾았어요" : "영상을 찾았어요"}
              </p>
              <p className="truncate text-[15px] font-semibold">{found.title}</p>
              {found.kind === "playlist" && found.item_count != null ? <p className="text-caption text-muted-foreground">영상 {found.item_count}개</p> : null}
            </div>
          </div>
        ) : null}
      </section>

      <section aria-labelledby="video-info" className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4 shadow-card">
      <h2 id="video-info" className="text-m-title-3">정보</h2>
      <TextField label="제목" placeholder="영상을 알아볼 이름" maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} />
      <TextField
        label="훈련한 날"
        type="date"
        value={day}
        onChange={(e) => {
          setDay(e.target.value);
          setScheduleId(null);
        }}
      />
      <label className="flex flex-col gap-1.5">
        <span className="text-label">연결할 일정 (선택)</span>
        <select value={scheduleId ?? ""} onChange={(e) => setScheduleId(e.target.value || null)} className="h-12 rounded-md border border-input bg-card px-3 text-body">
          <option value="">연결하지 않음</option>
          {dayItems.map((s) => (
            <option key={s.id} value={s.id}>
              {eventWhen(s.start_at, s.end_at)} · {s.title}
            </option>
          ))}
        </select>
        {!sched.isPending && dayItems.length === 0 ? <span className="text-caption text-muted-foreground">그날 일정이 없어요</span> : null}
      </label>
      {team ? (
        <Segmented
          label="공개 범위"
          value={visibility}
          onChange={setVisibility}
          options={[
            { value: "team", label: "팀 전체" },
            { value: "private", label: "나만" },
          ]}
        />
      ) : null}
      <TextArea label="메모 (선택)" placeholder="볼 구간이나 참고할 점" maxLength={200} value={memo} onChange={(e) => setMemo(e.target.value)} />
      </section>
      {add.error ? <ErrorState error={add.error} /> : null}
    </TaskPage>
  );
}

export default function Page() {
  return (
    <Suspense>
      <AddForm />
    </Suspense>
  );
}
