import { checkLogoFile } from "./logo";
import { memberMeta, normalizeCode, teamMeta } from "./teams";
import { initialTeamForm, teamFormErrors } from "@/components/team/team-form";

describe("normalizeCode", () => {
  it("adds the prefix and capitals", () => {
    expect(normalizeCode(" 7q2m ")).toBe("LAX-7Q2M");
    expect(normalizeCode("lax-7q2m")).toBe("LAX-7Q2M");
  });
  it("leaves link tokens alone apart from case", () => {
    expect(normalizeCode("abcdefghijklmnopqrstuv")).toBe("ABCDEFGHIJKLMNOPQRSTUV");
  });
});

describe("labels", () => {
  it("joins the team card line", () => {
    expect(teamMeta({ league: "women", affiliation: "school", region: "경기 용인시" })).toBe("여자 · 학교 · 경기 용인시");
    expect(teamMeta({ league: null, affiliation: "club", region: null })).toBe("클럽");
  });
  it("shows 골리 instead of a hand for goalies", () => {
    expect(memberMeta({ title: "주장", player_role: "field", dominant_hand: "left", experience: "intermediate" })).toBe("주장 · 왼손 · 중급");
    expect(memberMeta({ title: null, player_role: "goalie", dominant_hand: "right", experience: "advanced" })).toBe("골리 · 상급");
  });
});

describe("logo files", () => {
  it("accepts PNG, JPG and WebP up to 2MB", () => {
    expect(checkLogoFile({ type: "image/webp", size: 500_000 })).toBeNull();
    expect(checkLogoFile({ type: "image/svg+xml", size: 1000 })).toContain("PNG");
    expect(checkLogoFile({ type: "image/png", size: 3 * 1024 * 1024 })).toContain("2MB");
  });
});

describe("team form", () => {
  it("needs a name, league and affiliation", () => {
    const e = teamFormErrors(initialTeamForm(), false);
    expect(Object.keys(e).sort()).toEqual(["affiliation", "league", "name"]);
  });
  it("checks my jersey only when creating", () => {
    const f = { ...initialTeamForm(), name: "학교팀", league: "women" as const, affiliation: "school" as const, jersey: "120" };
    expect(teamFormErrors(f, true).jersey).toBeDefined();
    expect(teamFormErrors(f, false)).toEqual({});
  });
});
