import { describe, expect, it } from "vitest";
import { byPhase, type DraftItem, draftProblems, moveItem, placeItem, shiftItem, toSavedItems, totalMinutes } from "./training-draft";

const item = (key: string, phase: DraftItem["phase"], drill = key, minutes = 10): DraftItem => ({
  key,
  drill_id: drill,
  phase,
  minutes,
  coaching_point: null,
  is_locked: false,
  source: "generated",
});

const plan = [item("w1", "warmup"), item("m1", "main"), item("m2", "main"), item("m3", "main"), item("c1", "cooldown")];

describe("training draft", () => {
  it("moves items only inside their phase", () => {
    expect(moveItem(plan, "m2", -1).map((i) => i.key)).toEqual(["w1", "m2", "m1", "m3", "c1"]);
    expect(moveItem(plan, "m1", -1)).toBe(plan); // already first in main: unchanged
    expect(moveItem(plan, "m3", 1)).toBe(plan);
  });
  it("shifts items across phase edges", () => {
    const keys = (xs: DraftItem[]) => xs.map((i) => `${i.key}:${i.phase[0]}`);
    expect(keys(shiftItem(plan, "m1", -1))).toEqual(["w1:w", "m1:w", "m2:m", "m3:m", "c1:c"]);
    expect(keys(shiftItem(plan, "m3", 1))).toEqual(["w1:w", "m1:m", "m2:m", "m3:c", "c1:c"]);
    expect(keys(shiftItem(plan, "m2", 1))).toEqual(["w1:w", "m1:m", "m3:m", "m2:m", "c1:c"]);
    expect(shiftItem(plan, "w1", -1)).toBe(plan);
  });
  it("drops an item before another one or at the end of a phase", () => {
    const keys = (xs: DraftItem[]) => xs.map((i) => `${i.key}:${i.phase[0]}`);
    expect(keys(placeItem(plan, "c1", { before: "m2" }))).toEqual(["w1:w", "m1:m", "c1:m", "m2:m", "m3:m"]);
    expect(keys(placeItem(plan, "w1", { endOf: "main" }))).toEqual(["m1:m", "m2:m", "m3:m", "w1:m", "c1:c"]);
  });
  it("puts items back in phase order", () => {
    const mixed = [item("c1", "cooldown"), item("m1", "main"), item("w1", "warmup")];
    expect(byPhase(mixed).map((g) => g.items.map((i) => i.key))).toEqual([["w1"], ["m1"], ["c1"]]);
  });
  it("reports what the server would refuse", () => {
    expect(draftProblems(plan)).toEqual([]);
    expect(draftProblems(plan.filter((i) => i.phase !== "cooldown"))).toContain("워밍업·메인·쿨다운에 드릴이 하나 이상 있어야 해요");
    expect(draftProblems([...plan, item("x", "main", "m1")])).toContain("같은 드릴이 두 번 들어 있어요");
  });
  it("sums minutes and drops local keys for the API", () => {
    expect(totalMinutes(plan)).toBe(50);
    expect(toSavedItems(plan)[0]).toEqual({ drill_id: "w1", phase: "warmup", minutes: 10, coaching_point: null, is_locked: false, source: "generated" });
  });
});
