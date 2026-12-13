import { describe, expect, it } from "vitest";
import { advance, back, currentSeconds, finish, minutesLeft, pause, resume, type Run, toLogBody } from "./run";

const d = (id: string, minutes: number) => ({ drill_id: id, name: id, phase: "main" as const, minutes, meta: "", steps: [], coaching_points: [], note: null });
const T0 = 1_000_000;
const base: Run = {
  key: "abcdefabcdef",
  sessionId: "s",
  scheduleId: null,
  title: "t",
  teamName: null,
  drills: [d("a", 10), d("b", 5), d("c", 5)],
  index: 0,
  startedAt: T0,
  spent: [0, 0, 0],
  done: [false, false, false],
  runningSince: T0,
  finishedAt: null,
};

describe("run clock", () => {
  it("counts only while running", () => {
    expect(currentSeconds(base, T0 + 60_000)).toBe(60);
    const p = pause(base, T0 + 60_000);
    expect(currentSeconds(p, T0 + 600_000)).toBe(60);
    const r = resume(p, T0 + 600_000);
    expect(currentSeconds(r, T0 + 630_000)).toBe(90);
  });
  it("moves on, marks done or skipped, and finishes after the last drill", () => {
    let r = advance(base, true, T0 + 600_000);
    expect(r.index).toBe(1);
    expect(r.spent[0]).toBe(600);
    r = advance(r, false, T0 + 660_000);
    expect(r.done).toEqual([true, false, false]);
    expect(back(r, T0 + 670_000).index).toBe(1);
    r = advance(r, true, T0 + 900_000);
    expect(r.finishedAt).toBe(T0 + 900_000);
    expect(r.done).toEqual([true, false, true]);
  });
  it("counts the minutes left and builds the record", () => {
    expect(minutesLeft(base, T0 + 120_000)).toBe(18);
    const r = finish(advance(base, true, T0 + 600_000), T0 + 700_000);
    const body = toLogBody(r);
    expect(body.duration_seconds).toBe(700);
    expect(body.drills.map((x) => [x.completed, x.actual_seconds])).toEqual([
      [true, 600],
      [false, 100],
      [false, 0],
    ]);
  });
});
