"use client";

import { CalendarPlus } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useState } from "react";
import { Attendance } from "@/components/schedule/attendance";
import { PlaceLine } from "@/components/schedule/place-line";
import { Button, ButtonLink } from "@/components/ui/button";
import { ShareSheet } from "@/components/ui/share-sheet";
import type { Schedule } from "@/lib/api/types";
import { eventWhen, googleCalendarUrl, relativeWhen } from "@/lib/dates";
import { kakaoShareAvailable, type ShareContent, shareToKakao } from "@/lib/kakao-share";
import { RSVP_LABEL, useRsvps } from "@/lib/schedules";

const SHOWN = 4;

/** PC schedule: the selected event beside the month, with the answers and the same actions as its page. */
export function SchedulePanel({ s }: { s: Schedule }) {
  const isTeam = !!s.team_id;
  const rsvps = useRsvps(s.id, isTeam);
  const [sharing, setSharing] = useState<ShareContent | null>(null);
  const rows = rsvps.data ?? [];
  const missing = rows.filter((r) => !r.status);
  const url = typeof window === "undefined" ? "" : `${window.location.origin}/schedule/view?id=${s.id}`;
  const base = { title: `[${s.team_name ?? "LaxMate"}] ${s.title}`, url, button: isTeam ? "참석 응답하기" : "일정 보기" };
  const content = (): ShareContent => ({
    ...base,
    description:
      [eventWhen(s.start_at, s.end_at), s.place_name].filter(Boolean).join(" · ") + (isTeam ? ` · 참석 ${s.going_count}/${s.member_count}` : ""),
  });
  const remind = () =>
    setSharing({
      ...base,
      description: `참석 여부를 알려 주세요${s.rsvp_deadline ? ` (마감 ${relativeWhen(s.rsvp_deadline)})` : ""} · 아직 응답 안 한 분: ${missing.map((r) => r.display_name).join(", ")}`,
    });

  return (
    <div className="flex flex-col gap-3.5">
      <p className="text-caption text-muted-foreground">{eventWhen(s.start_at, s.end_at)}</p>
      <h2 className="text-title-2">{s.title}</h2>
      <PlaceLine s={s} />
      {s.rsvp_deadline ? <p className="text-caption text-muted-foreground">응답 마감 {relativeWhen(s.rsvp_deadline)}</p> : null}
      {isTeam ? <Attendance s={s} bare /> : null}
      {isTeam && rows.length ? (
        <ul className="flex flex-col" aria-label="팀원 응답">
          {rows.slice(0, SHOWN).map((r) => (
            <li key={r.user_id} className="flex min-h-10 items-center gap-2.5">
              <span aria-hidden className="flex size-8 items-center justify-center rounded-full bg-secondary font-display text-[12px] font-bold tabular">
                {r.jersey ?? Array.from(r.display_name)[0]}
              </span>
              <span className="min-w-0 flex-1 truncate text-body-sm">{r.display_name}</span>
              <span className={"text-caption font-semibold " + (r.status === "going" ? "text-success" : r.status === "not_going" ? "text-danger" : "text-muted-foreground")}>
                {r.status ? RSVP_LABEL[r.status] : "미응답"}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {isTeam && rows.length > SHOWN ? (
        <Link href={`/schedule/view?id=${s.id}` as Route} className="flex h-10 items-center text-body-sm font-semibold underline underline-offset-2">
          전체 {rows.length}명 보기
        </Link>
      ) : null}
      <div className="grid grid-cols-2 gap-2">
        {isTeam && s.can_edit && missing.length ? (
          <Button variant="outline" onClick={remind}>
            미응답자 알림
          </Button>
        ) : (
          <ButtonLink href={`/schedule/view?id=${s.id}` as Route} variant="outline">
            {isTeam ? "응답하기" : "자세히 보기"}
          </ButtonLink>
        )}
        <Button
          variant="kakao"
          onClick={() => {
            if (!kakaoShareAvailable()) return setSharing(content());
            shareToKakao(content()).catch(() => setSharing(content()));
          }}
        >
          카카오톡 공유
        </Button>
      </div>
      <a
        href={googleCalendarUrl({ title: s.title, start: s.start_at, end: s.end_at, details: s.memo ?? undefined, location: s.place_name ?? undefined })}
        target="_blank"
        rel="noreferrer"
        className="inline-flex h-11 items-center justify-center gap-1.5 rounded-md border border-input bg-card px-4 text-[14px] font-semibold"
      >
        <CalendarPlus aria-hidden className="size-4" />
        구글 캘린더에 추가
      </a>
      {isTeam && s.can_edit && missing.length ? (
        <Link href={`/schedule/view?id=${s.id}` as Route} className="flex h-10 items-center justify-center text-body-sm font-semibold text-muted-foreground underline-offset-2 hover:underline">
          자세히 보기·응답하기
        </Link>
      ) : null}
      {sharing ? <ShareSheet open onClose={() => setSharing(null)} content={sharing} /> : null}
    </div>
  );
}
