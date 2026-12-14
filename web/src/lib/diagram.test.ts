import { describe, expect, it } from "vitest";
import { type Diagram, frames, isDiagram, loopPaths, nearestGoal, pathFor } from "./diagram";

const d: Diagram = {
  v: 1,
  court: "half",
  players: [
    { id: "A1", side: "a", at: [30, 20] },
    { id: "A2", side: "a", at: [70, 20] },
  ],
  balls: [[50, 10]],
  ball: "A1",
  steps: [{ moves: [{ who: "A2", to: [70, 30] }], passes: [{ from: "A1", to: "A2" }] }, { shot: { from: "A2" } }, { moves: [{ who: "A1", to: [48, 12] }], scoop: { who: "A1" } }],
  alt: "test",
};

describe("diagram frames", () => {
  it("replays moves, passes, shots and scoops", () => {
    const f = frames(d);
    expect(f).toHaveLength(3);
    expect(f[0]!.at.A2).toEqual([70, 20]);
    expect(f[0]!.end.A2).toEqual([70, 30]);
    // the carried ball goes from A1 to A2; the loose ball stays on the ground
    expect(f[0]!.ballsAt[0]).toEqual([32.4, 17.6]);
    expect(f[0]!.ballsEnd[0]).toEqual([72.4, 27.6]);
    expect(f[0]!.ballsEnd[1]).toEqual([50, 10]);
    // the shot ends in the goal
    expect(f[1]!.ballsEnd[0]).toEqual([50, 47]);
    // A1 picks up the nearest loose ball, not the one in the goal
    expect(f[2]!.ballsEnd[1]).toEqual([50.4, 9.6]);
    expect(f[2]!.ballsEnd[0]).toEqual([50, 47]);
  });

  it("finds the nearest goal and rejects other shapes", () => {
    expect(nearestGoal("full", [80, 20])).toEqual([91, 27]);
    expect(nearestGoal("open", [80, 20])).toBeNull();
    expect(isDiagram(d)).toBe(true);
    expect(isDiagram({ v: 2 })).toBe(false);
    expect(isDiagram(null)).toBe(false);
  });

  it("draws straight, curved, zigzag and out-and-back paths", () => {
    expect(pathFor([0, 0], [100, 0])).toBe("M6 6 L352 6");
    expect(pathFor([0, 0], [100, 0], [50, 27])).toContain("Q");
    expect(pathFor([0, 0], [100, 0], undefined, true).split("L").length).toBeGreaterThan(30);
    expect(pathFor([0, 0], [10, 0], undefined, true).split("L").length).toBeGreaterThanOrEqual(5);
    expect(loopPaths([50, 30], [50, 3])).toHaveLength(2);
  });
});
