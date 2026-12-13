import { validateProfile } from "./profile";

describe("validateProfile", () => {
  it("accepts a Korean name and an empty or valid jersey", () => {
    expect(validateProfile("유예린", "")).toEqual({});
    expect(validateProfile(" 김지수 ", "7")).toEqual({});
  });
  it("asks for a Korean real name", () => {
    expect(validateProfile("Kim", "").name).toBeDefined();
    expect(validateProfile("김", "").name).toBeDefined();
  });
  it("keeps jersey numbers between 1 and 99", () => {
    expect(validateProfile("유예린", "0").jersey).toBeDefined();
    expect(validateProfile("유예린", "100").jersey).toBeDefined();
  });
});
