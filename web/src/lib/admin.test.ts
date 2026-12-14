import { describe, expect, it } from "vitest";
import type { AdminDrill } from "./api/types";
import { drillsCsv, variantText } from "./admin";

const base: AdminDrill = {
  id: "1",
  name: "Ride the Box",
  purpose: "",
  area: "ride",
  level: 4,
  stage: "standard",
  hand: null,
  base_drill_id: null,
  gender_scope: "common",
  min_players: 6,
  max_players: 6,
  review_status: "in_review",
  reviewer_name: null,
  reviewed_at: null,
  coaching_points: [],
  animation: null,
  variants: [
    { stage: "easy", hand: null },
    { stage: "standard", hand: null },
    { stage: "hard", hand: null },
    { stage: "standard", hand: "left" },
  ],
  similar: [],
  last_note: null,
};

describe("admin drill helpers", () => {
  it("says what a drill comes in", () => {
    expect(variantText(base)).toBe("쉬움·기본·어려움 / 오른·왼");
    expect(variantText({ ...base, variants: [{ stage: "standard", hand: null }], gender_scope: "women" })).toBe("여자 규칙");
    expect(variantText({ ...base, base_drill_id: "0", stage: "hard" })).toBe("변형 · 어려움");
  });
  it("writes a CSV that quotes commas", () => {
    const csv = drillsCsv([{ ...base, name: "Box, Ride" }]);
    expect(csv.startsWith("﻿id,name")).toBe(true);
    expect(csv).toContain('"Box, Ride"');
  });
});
