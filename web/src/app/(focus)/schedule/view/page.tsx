"use client";

import { CalendarDays, CalendarPlus, ChevronRight, Dumbbell, MapPin, Pencil, Play, Plus, Share2, Trash2 } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Attendance } from "@/components/schedule/attendance";
import { Button, ButtonLink } from "@/components/ui/button";
import { TaskPage } from "@/components/ui/page";
import { Segmented } from "@/components/ui/segmented";
import { ShareSheet } from "@/components/ui/share-sheet";
import { Sheet } from "@/components/ui/sheet";
import { ErrorState, Loading } from "@/components/ui/states";
import { ApiError } from "@/lib/api/client";
import type { RsvpStatus, Schedule } from "@/lib/api/types";
import { eventWhen, googleCalendarUrl, relativeWhen } from "@/lib/dates";
import { placePageUrl, useLivePlace } from "@/lib/places";
import { TYPE_LABEL, useDeleteSchedule, useRsvps, useSchedule, useSetRsvp } from "@/lib/schedules";
import { VideoRow } from "@/components/videos/video-row";
import { kakaoShareAvailable, type ShareContent, shareToKakao } from "@/lib/kakao-share";
import { useVideos } from "@/lib/videos";

function PlaceLine({ s }: { s: Schedule }) {
  const live = useLivePlace(s.place_id);
  if (!s.place_id) return null;
  const address = live.data?.found ? (live.data.road_address ?? live.data.address) : null;
  return (
    <div className="flex items-center gap-2.5">
      <MapPin aria-hidden className="size-5 shrink-0 text-muted-foreground" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-[15px] leading-[22px]">{s.place_name}</span>
        <span className="text-caption text-muted-foreground">
          {live.isLoading ? "주소 불러오는 중" : (address ?? (live.isError ? "주소를 불러오지 못했어요" : ""))}
        </span>
      </span>
      {s.kakao_place_id ? (
        <a href={placePageUrl(s.kakao_place_id)} target="_blank" rel="noreferrer" className="flex min-h-11 items-center text-[13px] font-semibold text-info">
          카카오맵
        </a>
      ) : null}
    </div>
  );
}

function MyAnswer({ s }: { s: Schedule }) {
  const set = useSetRsvp(s.id);
  const now = new Date();
  const closed = (s.rsvp_deadline && new Date(s.rsvp_deadline) < now) || new Date(s.start_at) < now;
  const label = s.rsvp_deadline ? `내 응답 · ${closed ? "마감됨" : `마감 ${relativeWhen(s.rsvp_deadline)}`}` : "내 응답";
  return (
    <div className="flex flex-col gap-1.5">
      {closed ? (
        <>
          <span className="text-label">{label}</span>
          <p className="text-body-sm text-muted-foreground">
            {s.my_rsvp ? `${{ going: "참석", maybe: "미정", not_going: "불참" }[s.my_rsvp]}으로 응답했어요.` : "응답하지 않았어요."} 바꾸려면 운영진에게 말해 주세요.
          </p>
        </>
      ) : (
        <Segmented<RsvpStatus>
          label={label}
          value={(set.variables as RsvpStatus | undefined) ?? s.my_rsvp ?? null}
          onChange={(v) => set.mutate(v)}
          options={[
            { value: "going", label: "참석" },
            { value: "maybe", label: "미정" },
            { value: "not_going", label: "불참" },
          ]}
        />
      )}
      {set.isError ? (
        <p role="alert" className="text-caption text-danger">
          {set.error instanceof ApiError ? set.error.message : "응답을 저장하지 못했어요"}
        </p>
      ) : null}
    </div>
  );
}

/** Videos linked to this schedule (경기·훈련 영상), with a shortcut to add one. */
function ScheduleVideos({ s }: { s: Schedule }) {
  const videos = useVideos({ schedule_id: s.id });
  const isGame = s.type === "friendly" || s.type === "match";
  const items = videos.data ?? [];
  if (!videos.isSuccess) return null;
  return (
    <section className="flex flex-col gap-2" aria-label={isGame ? "경기 영상" : "영상"}>
      <div className="flex items-center justify-between">
        <h2 className="text-m-title-3">{isGame ? "경기 영상" : "영상"}</h2>
        <ButtonLink href={`/videos/add?schedule=${s.id}` as Route} variant="ghost">
          <Plus aria-hidden className="size-4" />
          영상 추가
        </ButtonLink>
      </div>
      {items.length ? (
        items.map((v) => <VideoRow key={v.id} v={v} />)
      ) : (
        <p className="text-body-sm text-muted-foreground">유튜브 링크로 {isGame ? "경기" : "훈련"} 영상을 남겨 두면 팀원과 함께 볼 수 있어요.</p>
      )}
    </section>
  );
}

function Detail({ s }: { s: Schedule }) {
  const router = useRouter();
  const isTeam = !!s.team_id;
  const rsvps = useRsvps(s.id, isTeam);
  const del = useDeleteSchedule(s.id);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const pageUrl = typeof window === "undefined" ? undefined : window.location.href;
  const missing = (rsvps.data ?? []).filter((r) => !r.status);

  const [sharing, setSharing] = useState<ShareContent | null>(null);
  const counts = isTeam ? ` · 참석 ${s.going_count}/${s.member_count}` : "";
  const base = {
    title: `[${s.team_name ?? "LaxMate"}] ${s.title}`,
    url: pageUrl ?? "",
    button: isTeam ? "참석 응답하기" : "일정 보기",
  };

  function shareContent(): ShareContent {
    return { ...base, description: [eventWhen(s.start_at, s.end_at), s.place_name].filter(Boolean).join(" · ") + counts };
  }
  function share() {
    setSharing(shareContent());
  }

  function remind() {
    const names = missing.map((r) => r.display_name).join(", ");
    const deadline = s.rsvp_deadline ? ` (마감 ${relativeWhen(s.rsvp_deadline)})` : "";
    setSharing({ ...base, description: `참석 여부를 알려 주세요${deadline} · 아직 응답 안 한 분: ${names}` });
  }

  return (
    <TaskPage
      title={s.title}
      step={[s.team_name ?? "개인 일정", TYPE_LABEL[s.type]].join(" · ")}
      back="/schedule"
      action={
        <button type="button" onClick={share} aria-label="공유" className="flex size-11 items-center justify-center rounded-md hover:bg-muted">
          <Share2 aria-hidden className="size-5" />
        </button>
      }
      footer={
        <>
          <a
            href={googleCalendarUrl({ title: s.title, start: s.start_at, end: s.end_at, details: s.memo ?? undefined, location: s.place_name ?? undefined })}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-13 flex-1 items-center justify-center gap-1.5 rounded-md border border-input bg-card px-4 text-[15px] font-bold"
          >
            <CalendarPlus aria-hidden className="size-[18px]" />
            구글 캘린더에 추가
          </a>
          <button
            type="button"
            onClick={() => {
              // KakaoTalk straight away; the share sheet (link copy, phone menu) if it can't open.
              if (!kakaoShareAvailable()) return share();
              shareToKakao(shareContent()).catch(share);
            }}
            className="inline-flex h-13 flex-1 items-center justify-center gap-1.5 rounded-md bg-[#FEE500] px-4 text-[15px] font-bold text-[#191919] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            카카오톡 공유
          </button>
        </>
      }
    >
      <section className="flex flex-col gap-2.5 rounded-lg border border-border bg-card p-4 shadow-card">
        <div className="flex items-center gap-2.5">
          <CalendarDays aria-hidden className="size-5 shrink-0 text-muted-foreground" />
          <span className="text-[15px] leading-[22px]">{eventWhen(s.start_at, s.end_at)}</span>
        </div>
        <PlaceLine s={s} />
        {s.session_id && s.session_title ? (
          <Link
            href={`/training/build?id=${s.session_id}`}
            className="-mx-1 flex items-center gap-2.5 rounded-md px-1 py-1 hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
          >
            <Dumbbell aria-hidden className="size-5 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1 truncate text-[15px] leading-[22px] font-semibold">{s.session_title}</span>
            <ChevronRight aria-hidden className="size-5 shrink-0 text-muted-foreground" />
          </Link>
        ) : null}
        {s.session_id && s.session_title && s.type === "training" ? (
          <ButtonLink href={`/training/run?id=${s.session_id}&schedule=${s.id}` as Route} variant="secondary" className="self-start">
            <Play aria-hidden className="size-4" />
            진행 모드로 훈련 시작
          </ButtonLink>
        ) : null}
        {s.memo ? <p className="text-[13px] leading-[18px] whitespace-pre-line text-muted-foreground">{s.memo}</p> : null}
      </section>

      {isTeam ? <MyAnswer s={s} /> : null}
      {isTeam ? <Attendance s={s} rows={rsvps.data} /> : null}
      {isTeam && s.can_edit && missing.length > 0 ? (
        <Button variant="outline" onClick={remind}>
          미응답 {missing.length}명에게 알림 보내기 · 운영진
        </Button>
      ) : null}
      <ScheduleVideos s={s} />

      {s.can_edit ? (
        <div className="flex gap-2">
          <ButtonLink href={`/schedule/edit?id=${s.id}`} variant="ghost">
            <Pencil aria-hidden className="size-4" />
            수정
          </ButtonLink>
          <Button variant="ghost" className="text-danger" onClick={() => setConfirmDelete(true)}>
            <Trash2 aria-hidden className="size-4" />
            삭제
          </Button>
        </div>
      ) : null}

      {sharing ? <ShareSheet open onClose={() => setSharing(null)} content={sharing} /> : null}
      <Sheet open={confirmDelete} onClose={() => setConfirmDelete(false)} title="일정을 지울까요?">
        <p className="text-body-sm text-muted-foreground">{isTeam ? "팀원들의 참석 응답도 함께 지워져요." : "이 일정이 목록에서 사라져요."}</p>
        <Button
          variant="destructive"
          size="lg"
          busy={del.isPending}
          onClick={async () => {
            await del.mutateAsync();
            router.replace("/schedule");
          }}
        >
          삭제
        </Button>
      </Sheet>
    </TaskPage>
  );
}

function ViewInner() {
  const id = useSearchParams().get("id");
  const s = useSchedule(id);
  if (!id) return <ErrorState error={new ApiError(404, "일정을 찾을 수 없어요")} />;
  if (s.isLoading) return <Loading />;
  if (s.isError || !s.data) return <ErrorState error={s.error} onRetry={() => s.refetch()} />;
  return <Detail s={s.data} />;
}

export default function Page() {
  return (
    <Suspense>
      <ViewInner />
    </Suspense>
  );
}
