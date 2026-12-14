import { deadlineBefore, emptyScheduleForm, presetOf, scheduleErrors, toScheduleBody } from "./schedule-form";

const base = { ...emptyScheduleForm("2026-12-14"), title: "팀 훈련" };

describe("schedule form", () => {
  it("accepts a normal team training", () => {
    expect(scheduleErrors(base, true)).toEqual({});
  });
  it("needs a title and an end after the start", () => {
    expect(scheduleErrors({ ...base, title: " " }, false).title).toBeDefined();
    expect(scheduleErrors({ ...base, start: "20:00", end: "19:00" }, false).end).toBeDefined();
  });
  it("keeps the answer deadline before the start", () => {
    expect(scheduleErrors({ ...base, deadlineDate: "2026-12-15" }, true).deadline).toBeDefined();
    expect(scheduleErrors({ ...base, deadlineDate: "2026-12-13" }, true)).toEqual({});
  });
  it("sends Seoul times as instants and drops the deadline for personal schedules", () => {
    const body = toScheduleBody({ ...base, deadlineDate: "2026-12-13" }, null);
    expect(body.start_at).toBe("2026-12-14T10:00:00.000Z");
    expect(body.end_at).toBe("2026-12-14T12:00:00.000Z");
    expect(body.rsvp_deadline).toBeNull();
    expect(toScheduleBody({ ...base, deadlineDate: "2026-12-13" }, "t1").rsvp_deadline).toBe("2026-12-13T09:00:00.000Z");
  });
});

describe("응답 마감 presets", () => {
  it("counts hours back from the start, across midnight", () => {
    const f = { ...emptyScheduleForm("2026-12-16"), start: "10:00" };
    expect(deadlineBefore(f, 1)).toEqual({ deadlineDate: "2026-12-16", deadlineTime: "09:00" });
    expect(deadlineBefore(f, 24)).toEqual({ deadlineDate: "2026-12-15", deadlineTime: "10:00" });
    expect(deadlineBefore({ date: "", start: "10:00" }, 3).deadlineDate).toBe("");
  });
  it("recognises a saved deadline as a preset, or as custom", () => {
    const f = { ...emptyScheduleForm("2026-12-16"), start: "10:00" };
    expect(presetOf(f)).toBe("none");
    expect(presetOf({ ...f, ...deadlineBefore(f, 3) })).toBe("3");
    expect(presetOf({ ...f, deadlineDate: "2026-12-14", deadlineTime: "08:15" })).toBe("custom");
  });
});
