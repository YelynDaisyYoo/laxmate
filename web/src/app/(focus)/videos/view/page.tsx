"use client";

import { videoLength } from "@/lib/logs";
import { CalendarDays, ChevronRight, ExternalLink, Link2, MoreVertical, Pencil, Trash2 } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Button } from "@/components/ui/button";
import { TaskPage } from "@/components/ui/page";
import { Sheet } from "@/components/ui/sheet";
import { ErrorState, Loading } from "@/components/ui/states";
import type { VideoDetail } from "@/lib/api/types";
import { eventWhen } from "@/lib/dates";
import { embedSrc, useDeleteVideo, useUpdateVideo, useVideo } from "@/lib/videos";
import { TextField } from "@/components/ui/field";
import { Segmented } from "@/components/ui/segmented";
import { TextArea } from "@/components/ui/textarea";

function EditSheet({ v, onClose }: { v: VideoDetail; onClose: () => void }) {
  const update = useUpdateVideo(v.id);
  const [title, setTitle] = useState(v.title);
  const [memo, setMemo] = useState(v.memo ?? "");
  const [visibility, setVisibility] = useState(v.visibility);
  return (
    <Sheet open onClose={onClose} title="영상 정보 수정">
      <TextField label="제목" maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} />
      {v.team_id ? (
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
      <TextArea label="메모 (선택)" maxLength={200} value={memo} onChange={(e) => setMemo(e.target.value)} />
      {update.isError ? <ErrorState error={update.error} /> : null}
      <Button
        disabled={!title.trim()}
        busy={update.isPending}
        onClick={() => update.mutate({ title: title.trim(), memo: memo.trim() || null, ...(v.team_id ? { visibility } : {}) }, { onSuccess: onClose })}
      >
        저장
      </Button>
    </Sheet>
  );
}

function Player({ v }: { v: VideoDetail }) {
  const router = useRouter();
  const [item, setItem] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [menu, setMenu] = useState(false);
  const [editing, setEditing] = useState(false);
  const remove = useDeleteVideo();
  const current = v.items?.find((i) => i.video_id === item);
  const [y, m, d] = v.recorded_on.split("-").map(Number);
  return (
    <TaskPage
      title={v.title}
      step={v.kind === "playlist" ? `재생목록${v.item_count != null ? ` · 영상 ${v.item_count}개` : ""}` : `영상${v.duration_seconds != null ? ` · ${videoLength(v.duration_seconds)}` : ""}`}
      back="/videos"
      action={
        v.can_edit ? (
          <button type="button" aria-label="더보기" onClick={() => setMenu(true)} className="flex size-11 items-center justify-center rounded-md hover:bg-muted">
            <MoreVertical aria-hidden className="size-5" />
          </button>
        ) : null
      }
    >
      <div className="-mx-4 -mt-5 aspect-video bg-black sm:mx-0 sm:mt-0 sm:overflow-hidden sm:rounded-lg">
        <iframe
          key={item ?? "main"}
          src={embedSrc(v, item ?? undefined)}
          title={current?.title ?? v.title}
          className="size-full"
          allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
        />
      </div>
      <div>
        {current ? <p className="text-[15px] font-semibold">{current.position + 1}. {current.title}</p> : null}
        <p className="text-caption text-muted-foreground">
          {[`올린 사람 ${v.is_mine ? "나" : (v.uploader_display_name ?? "팀원")}`, `${m}월 ${d}일${y !== new Date().getFullYear() ? ` (${y})` : ""}`, v.visibility === "team" ? "팀 전체 공개" : "나만 보기"].join(" · ")}
        </p>
      </div>
      <div className="flex gap-2">
        <a href={v.watch_url} target="_blank" rel="noreferrer" className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-md border border-input bg-card text-[14px] font-semibold">
          <ExternalLink aria-hidden className="size-4" />
          유튜브에서 열기
        </a>
        <button
          type="button"
          onClick={() => void navigator.clipboard?.writeText(v.watch_url).then(() => setCopied(true))}
          className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-md border border-input bg-card text-[14px] font-semibold"
        >
          <Link2 aria-hidden className="size-4" />
          {copied ? "복사했어요" : "링크 복사"}
        </button>
      </div>
      {v.memo ? (
        <section className="flex flex-col gap-1">
          <h2 className="text-m-title-3">메모</h2>
          <p className="text-body whitespace-pre-line">{v.memo}</p>
        </section>
      ) : null}
      {v.schedule_id && v.schedule_title && v.schedule_start_at ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-m-title-3">연결된 일정</h2>
          <Link href={`/schedule/view?id=${v.schedule_id}` as Route} className="flex items-center gap-3 rounded-md border border-border bg-card px-3 py-3">
            <CalendarDays aria-hidden className="size-5 text-muted-foreground" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-semibold">{v.schedule_title}</span>
              <span className="block text-caption text-muted-foreground">{eventWhen(v.schedule_start_at)}</span>
            </span>
            <ChevronRight aria-hidden className="size-5 text-muted-foreground" />
          </Link>
        </section>
      ) : null}
      {v.items?.length ? (
        <section className="flex flex-col gap-2">
          <h2 className="flex items-baseline justify-between text-m-title-3">
            재생목록<span className="text-caption text-muted-foreground">{v.items.length}개</span>
          </h2>
          {v.items.map((i) => (
            <button
              key={i.video_id + i.position}
              type="button"
              aria-current={item === i.video_id}
              onClick={() => setItem(i.video_id)}
              className={"flex items-center gap-3 rounded-md px-2 py-1.5 text-left " + (item === i.video_id ? "bg-secondary" : "hover:bg-muted")}
            >
              <span className="w-5 text-center text-caption text-muted-foreground tabular">{i.position + 1}</span>
              <span aria-hidden className="relative h-[45px] w-[80px] shrink-0 overflow-hidden rounded-sm bg-muted">
                {i.thumbnail_url ? (
                  // eslint-disable-next-line @next/next/no-img-element -- YouTube thumbnail
                  <img src={i.thumbnail_url} alt="" className="size-full object-cover" onError={(e) => (e.currentTarget.style.visibility = "hidden")} loading="lazy" />
                ) : null}
                {i.duration_seconds != null ? (
                  <span className="absolute right-0.5 bottom-0.5 rounded-sm bg-black/75 px-1 text-[10px] font-semibold text-white tabular">{videoLength(i.duration_seconds)}</span>
                ) : null}
              </span>
              <span className="min-w-0 flex-1 truncate text-body-sm">{i.title}</span>
            </button>
          ))}
        </section>
      ) : null}
      <Sheet open={menu} onClose={() => setMenu(false)} title="영상">
        <Button
          variant="outline"
          onClick={() => {
            setMenu(false);
            setEditing(true);
          }}
        >
          <Pencil aria-hidden className="size-4" />
          정보 수정
        </Button>
        <Button
          variant="outline"
          className="text-danger"
          onClick={() => {
            setMenu(false);
            setConfirm(true);
          }}
        >
          <Trash2 aria-hidden className="size-4" />
          목록에서 빼기
        </Button>
      </Sheet>
      {editing ? <EditSheet v={v} onClose={() => setEditing(false)} /> : null}
      <Sheet open={confirm} onClose={() => setConfirm(false)} title="영상을 목록에서 뺄까요?">
        <p className="text-body-sm text-muted-foreground">유튜브에 올린 영상은 그대로 남아요. LaxMate 목록에서만 빠져요.</p>
        <Button variant="destructive" busy={remove.isPending} onClick={() => remove.mutate(v.id, { onSuccess: () => router.replace("/videos") })}>
          목록에서 빼기
        </Button>
      </Sheet>
    </TaskPage>
  );
}

function View() {
  const id = useSearchParams().get("id");
  const video = useVideo(id);
  if (video.isPending && id)
    return (
      <TaskPage title="영상" back="/videos">
        <Loading />
      </TaskPage>
    );
  if (!video.data)
    return (
      <TaskPage title="영상" back="/videos">
        <ErrorState error={video.error} />
      </TaskPage>
    );
  return <Player v={video.data} />;
}

export default function Page() {
  return (
    <Suspense>
      <View />
    </Suspense>
  );
}
