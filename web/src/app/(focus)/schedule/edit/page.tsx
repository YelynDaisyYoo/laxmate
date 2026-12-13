"use client";

import { ChevronRight, MapPin, X } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { PlacePicker } from "@/components/schedule/place-picker";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { Section, TaskPage } from "@/components/ui/page";
import { Segmented } from "@/components/ui/segmented";
import { ErrorState, Loading } from "@/components/ui/states";
import { TextArea } from "@/components/ui/textarea";
import { ApiError } from "@/lib/api/client";
import type { Schedule } from "@/lib/api/types";
import { dayKey, toInputs } from "@/lib/dates";
import { useMyProfile } from "@/lib/me";
import { emptyScheduleForm, scheduleErrors, toScheduleBody, type Kind, type ScheduleForm } from "@/lib/schedule-form";
import { useSaveSchedule, useSchedule } from "@/lib/schedules";
import { useSessions } from "@/lib/sessions";
import { useTeamScope } from "@/lib/team-scope";

function fromSchedule(s: Schedule): ScheduleForm {
  const start = toInputs(s.start_at);
  const deadline = s.rsvp_deadline ? toInputs(s.rsvp_deadline) : null;
  return {
    type: s.type,
    title: s.title,
    date: start.date,
    start: start.time,
    end: s.end_at ? toInputs(s.end_at).time : "",
    memo: s.memo ?? "",
    deadlineDate: deadline?.date ?? "",
    deadlineTime: deadline?.time ?? "18:00",
    place: s.place_id ? { id: s.place_id, name: s.place_name ?? "장소", kakao_place_id: s.kakao_place_id } : null,
    sessionId: s.session_id,
  };
}

function Form({ existing, date }: { existing: Schedule | null; date: string }) {
  const router = useRouter();
  const me = useMyProfile();
  const scope = useTeamScope(me.data?.teams);
  // A new schedule belongs to the chosen team when I am its admin; otherwise it is personal.
  const admin = scope.current?.role === "admin" ? scope.current : null;
  const teamId = existing ? existing.team_id : (admin?.team_id ?? null);
  const teamName = existing ? existing.team_name : (admin?.name ?? null);
  const save = useSaveSchedule(existing?.id ?? null);
  const sessions = useSessions(teamId);
  const [f, setF] = useState<ScheduleForm>(() => {
    if (existing) return fromSchedule(existing);
    const form = emptyScheduleForm(date);
    if (admin?.home_place_id && admin.home_place_name)
      form.place = { id: admin.home_place_id, name: admin.home_place_name, kakao_place_id: null };
    return form;
  });
  const [picking, setPicking] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const set = (p: Partial<ScheduleForm>) => setF((x) => ({ ...x, ...p }));
  const errors = showErrors ? scheduleErrors(f, !!teamId) : {};

  async function submit() {
    setShowErrors(true);
    if (Object.keys(scheduleErrors(f, !!teamId)).length) return;
    const saved = await save.mutateAsync(toScheduleBody(f, teamId));
    router.replace(`/schedule/view?id=${saved.id}`);
  }

  return (
    <TaskPage
      title={existing ? "일정 수정" : "일정 만들기"}
      step={teamName ?? "개인 일정"}
      back={existing ? `/schedule/view?id=${existing.id}` : "/schedule"}
      backIcon="close"
      footer={
        <Button size="lg" className="flex-1" onClick={submit} busy={save.isPending}>
          저장
        </Button>
      }
    >
      {!existing && scope.current && !admin ? (
        <p className="rounded-md bg-secondary px-4 py-3 text-body-sm">
          {scope.current.name} 일정은 운영진만 만들 수 있어요. 이 일정은 나만 보는 개인 일정으로 저장돼요.
        </p>
      ) : null}
      <Segmented<Kind>
        label="일정 종류"
        look="pill"
        value={f.type}
        onChange={(type) => set({ type })}
        options={[
          { value: "training", label: teamId ? "팀 훈련" : "훈련" },
          { value: "friendly", label: "친선전" },
          { value: "match", label: "공식 경기" },
          { value: "etc", label: "기타" },
        ]}
      />
      <TextField label="제목" placeholder="팀원에게 보일 이름" maxLength={60} value={f.title} onChange={(e) => set({ title: e.target.value })} error={errors.title} />
      <TextField label="날짜" type="date" value={f.date} onChange={(e) => set({ date: e.target.value })} error={errors.date} />
      <div className="grid grid-cols-2 gap-2">
        <TextField label="시작" type="time" value={f.start} onChange={(e) => set({ start: e.target.value })} error={errors.start} />
        <TextField label="종료 (선택)" type="time" value={f.end} onChange={(e) => set({ end: e.target.value })} error={errors.end} />
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="text-label">장소 (선택)</span>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setPicking(true)}
            className="flex h-12 min-w-0 flex-1 items-center gap-2 rounded-md border border-input bg-card px-3.5 text-left text-body focus-visible:outline-2 focus-visible:outline-ring"
          >
            <MapPin aria-hidden className="size-[18px] shrink-0 text-muted-foreground" />
            <span className={"flex-1 truncate " + (f.place ? "" : "text-muted-foreground")}>{f.place ? f.place.name : "카카오맵에서 장소 찾기"}</span>
            <ChevronRight aria-hidden className="size-[18px] text-muted-foreground" />
          </button>
          {f.place ? (
            <button type="button" aria-label="장소 지우기" onClick={() => set({ place: null })} className="flex size-12 items-center justify-center rounded-md border border-input bg-card">
              <X aria-hidden className="size-5" />
            </button>
          ) : null}
        </div>
      </div>

      {f.type === "training" ? (
        <label className="flex flex-col gap-1.5">
          <span className="text-label">연결할 훈련 (선택)</span>
          <select
            value={f.sessionId ?? ""}
            onChange={(e) => set({ sessionId: e.target.value || null })}
            className="h-12 rounded-md border border-input bg-card px-3 text-body"
          >
            <option value="">연결하지 않음</option>
            {(sessions.data ?? []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.title} · {s.total_minutes}분 · 드릴 {s.drill_count}개
              </option>
            ))}
            {f.sessionId && sessions.data && !sessions.data.some((s) => s.id === f.sessionId) ? (
              <option value={f.sessionId}>{existing?.session_title ?? "연결된 훈련"}</option>
            ) : null}
          </select>
          <span className="text-caption text-muted-foreground">
            {teamId ? "팀원은 일정에서 이 훈련의 드릴 순서를 볼 수 있어요." : "일정에서 바로 훈련을 열 수 있어요."}
          </span>
        </label>
      ) : null}
      <TextArea label="준비물·메모 (선택)" placeholder="팀원에게 알릴 내용" maxLength={500} value={f.memo} onChange={(e) => set({ memo: e.target.value })} />

      {teamId ? (
        <Section title="응답 마감" aside="선택">
          <div className="grid grid-cols-2 gap-2">
            <TextField label="날짜" type="date" value={f.deadlineDate} onChange={(e) => set({ deadlineDate: e.target.value })} />
            <TextField label="시각" type="time" value={f.deadlineTime} onChange={(e) => set({ deadlineTime: e.target.value })} />
          </div>
          <p className="text-caption text-muted-foreground">비워 두면 일정이 시작할 때까지 참석 여부를 바꿀 수 있어요.</p>
          {errors.deadline ? (
            <p role="alert" className="text-caption text-danger">
              {errors.deadline}
            </p>
          ) : null}
        </Section>
      ) : null}

      {save.isError ? (
        <p role="alert" className="text-body-sm text-danger">
          {save.error instanceof ApiError ? save.error.message : "저장하지 못했어요"}
        </p>
      ) : null}

      {picking ? (
        <PlacePicker
          teamId={teamId}
          onClose={() => setPicking(false)}
          onPick={(place) => {
            set({ place });
            setPicking(false);
          }}
        />
      ) : null}
    </TaskPage>
  );
}

function EditInner() {
  const params = useSearchParams();
  const id = params.get("id");
  const date = params.get("date") ?? dayKey(new Date());
  const existing = useSchedule(id);
  if (!id) return <Form existing={null} date={date} />;
  if (existing.isLoading) return <Loading />;
  if (existing.isError || !existing.data) return <ErrorState error={existing.error} onRetry={() => existing.refetch()} />;
  if (!existing.data.can_edit) return <ErrorState error={new ApiError(403, "이 일정은 만든 사람이나 운영진만 고칠 수 있어요")} />;
  return <Form existing={existing.data} date={date} />;
}

export default function Page() {
  return (
    <Suspense>
      <EditInner />
    </Suspense>
  );
}
