import { emptyScheduleForm, scheduleErrors, toScheduleBody } from "./schedule-form";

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
