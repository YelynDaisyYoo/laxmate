import { fromInputs } from "./dates";

export type Kind = "training" | "friendly" | "match" | "etc";

export type ScheduleForm = {
  type: Kind;
  title: string;
  date: string;
  start: string;
  end: string;
  memo: string;
  deadlineDate: string;
  deadlineTime: string;
  place: { id: string; name: string; kakao_place_id: string | null } | null;
  /** the training plan this schedule runs (팀 훈련·훈련만) */
  sessionId: string | null;
};

export const emptyScheduleForm = (date: string): ScheduleForm => ({
  type: "training",
  title: "",
  date,
  start: "19:00",
  end: "21:00",
  memo: "",
  deadlineDate: "",
  deadlineTime: "18:00",
  place: null,
  sessionId: null,
});

/** Same rules as the server, plus the deadline must come before the start. */
export function scheduleErrors(f: ScheduleForm, isTeam: boolean): Record<string, string> {
  const e: Record<string, string> = {};
  if (!f.title.trim()) e.title = "제목을 적어 주세요";
  if (!f.date) e.date = "날짜를 골라 주세요";
  if (!f.start) e.start = "시작 시각을 골라 주세요";
  if (f.date && f.start && f.end && f.end < f.start) e.end = "끝나는 시각이 시작보다 빨라요";
  if (isTeam && f.deadlineDate && f.date && f.start) {
    const deadline = fromInputs(f.deadlineDate, f.deadlineTime || "23:59");
    if (deadline > fromInputs(f.date, f.start)) e.deadline = "응답 마감은 일정 시작 전이어야 해요";
  }
  return e;
}

export function toScheduleBody(f: ScheduleForm, teamId: string | null) {
  return {
    team_id: teamId,
    type: f.type,
    title: f.title.trim(),
    start_at: fromInputs(f.date, f.start),
    end_at: f.end ? fromInputs(f.date, f.end) : null,
    place_id: f.place?.id ?? null,
    memo: f.memo.trim() || null,
    rsvp_deadline: teamId && f.deadlineDate ? fromInputs(f.deadlineDate, f.deadlineTime || "23:59") : null,
    session_id: f.type === "training" ? f.sessionId : null,
  };
}
