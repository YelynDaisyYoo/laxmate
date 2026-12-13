import { safeNext } from "./auth";

describe("safeNext", () => {
  it("keeps same-site paths", () => {
    expect(safeNext("/schedule?id=1")).toBe("/schedule?id=1");
  });
  it.each([null, undefined, "", "https://evil.example", "//evil.example", "/\\evil.example", "javascript:alert(1)"])(
    "sends %s home",
    (v) => {
      expect(safeNext(v)).toBe("/");
    },
  );
});
