import { addDays, dayHeading, dayKey, eventWhen, fromInputs, googleCalendarUrl, monthGrid, relativeWhen, toInputs, weekDays, weekLabel, weekStart } from "./dates";

describe("Seoul days", () => {
  it("puts late-evening UTC instants on the next Seoul day", () => {
    expect(dayKey("2026-12-13T15:30:00Z")).toBe("2026-12-14"); // 00:30 KST
    expect(dayKey("2026-12-13T14:59:00Z")).toBe("2026-12-13");
  });
  it("starts weeks on Monday", () => {
    expect(weekStart("2026-12-13")).toBe("2026-12-07"); // Sunday → Monday before
    expect(weekStart("2026-12-14")).toBe("2026-12-14");
    expect(weekDays("2026-12-16")).toEqual(["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"]);
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });
  it("numbers weeks within the month", () => {
    expect(weekLabel("2026-12-12")).toBe("12월 2주차");
    expect(weekLabel("2026-12-01")).toBe("12월 1주차"); // Dec 2026 starts on Tuesday: its Monday is Nov 30
  });
  it("builds a Monday-first month grid", () => {
    const g = monthGrid(2026, 12);
    expect(g[0]).toBeNull(); // Monday Nov 30
    expect(g[1]).toBe("2026-12-01");
    expect(g.length % 7).toBe(0);
    expect(g.filter(Boolean)).toHaveLength(31);
  });
});

describe("labels", () => {
  it("formats event times in Seoul", () => {
    expect(eventWhen("2026-12-14T05:00:00Z", "2026-12-14T07:00:00Z")).toBe("12월 14일 (월) 14:00 – 16:00");
    expect(dayHeading("2026-12-12", "2026-12-12")).toBe("12월 12일 토요일 · 오늘");
  });
  it("says today and tomorrow", () => {
    const now = new Date("2026-12-13T03:00:00Z");
    expect(relativeWhen("2026-12-13T09:00:00Z", now)).toBe("오늘 18:00");
    expect(relativeWhen("2026-12-14T09:00:00Z", now)).toBe("내일 18:00");
    expect(relativeWhen("2026-12-19T09:00:00Z", now)).toBe("12/19 18:00");
  });
  it("round-trips form inputs", () => {
    const iso = fromInputs("2026-12-14", "19:30");
    expect(iso).toBe("2026-12-14T10:30:00.000Z");
    expect(toInputs(iso)).toEqual({ date: "2026-12-14", time: "19:30" });
  });
  it("builds a Google Calendar link", () => {
    const url = googleCalendarUrl({ title: "팀 훈련", start: "2026-12-14T10:00:00Z" });
    expect(url).toContain("dates=20261214T100000Z%2F20261214T120000Z");
    expect(url).toContain("text=%ED%8C%80");
  });
});
