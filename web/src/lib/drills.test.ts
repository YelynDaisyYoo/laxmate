import { describe, expect, it } from "vitest";
import type { DrillCard } from "./api/types";
import { applyFilter, drillMeta, filterCount, NO_FILTER, shortName } from "./drills";

const base: DrillCard = {
  id: "a",
  slug: "a",
  name: "Outlet Ladder",
  name_ko: "아웃렛 사다리",
  purpose: "골리 아웃렛 패스",
  area: "clear",
  level: 2,
  stage: "standard",
  hand: null,
  base_drill_id: null,
  min_players: 4,
  max_players: 6,
  default_minutes: 10,
  contact_level: "none",
  requires_goalie: true,
  space_required: "half",
  gender_scope: "common",
  skills: ["패스·캐치"],
  saved: false,
};
const left: DrillCard = { ...base, id: "b", name: "Outlet Ladder (Left Hand)", hand: "left", base_drill_id: "a" };
const ride: DrillCard = { ...base, id: "c", name: "Ride the Box", purpose: "박스 라이드 압박", skills: ["라이드"], area: "ride", level: 4, min_players: 6, max_players: 6, requires_goalie: false, saved: true };
const rows = [base, left, ride];

describe("drill filter", () => {
  it("hides variants unless asked or searching", () => {
    expect(applyFilter(rows, NO_FILTER).map((d) => d.id)).toEqual(["a", "c"]);
    expect(applyFilter(rows, { ...NO_FILTER, variants: true })).toHaveLength(3);
    expect(applyFilter(rows, { ...NO_FILTER, q: "outlet" }).map((d) => d.id)).toEqual(["a", "b"]);
  });
  it("filters by area, people, level, goalie and saved", () => {
    expect(applyFilter(rows, { ...NO_FILTER, area: "ride" }).map((d) => d.id)).toEqual(["c"]);
    expect(applyFilter(rows, { ...NO_FILTER, people: 5 }).map((d) => d.id)).toEqual(["a"]);
    expect(applyFilter(rows, { ...NO_FILTER, levels: [4] }).map((d) => d.id)).toEqual(["c"]);
    expect(applyFilter(rows, { ...NO_FILTER, noGoalie: true }).map((d) => d.id)).toEqual(["c"]);
    expect(applyFilter(rows, { ...NO_FILTER, savedOnly: true }).map((d) => d.id)).toEqual(["c"]);
  });
  it("searches Korean purpose and skills, ignoring spaces", () => {
    expect(applyFilter(rows, { ...NO_FILTER, q: "아웃렛 패스" }).map((d) => d.id)).toEqual(["a", "b"]);
    expect(applyFilter(rows, { ...NO_FILTER, q: "클리어" }).map((d) => d.id)).toEqual(["a", "b"]);
  });
  it("counts filters and writes meta", () => {
    expect(filterCount({ ...NO_FILTER, people: 6, noGoalie: true })).toBe(2);
    expect(drillMeta(base)).toBe("4–6명 · 10분 · 난이도 2");
    expect(drillMeta(ride)).toBe("6명 · 10분 · 난이도 4");
    expect(shortName("Outlet Ladder (Left Hand)")).toBe("Outlet Ladder");
    expect(shortName("Catch and Feed (Hard)")).toBe("Catch and Feed");
  });
});
