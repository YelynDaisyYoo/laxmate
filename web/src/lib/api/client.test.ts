import { ApiError, call, messageOf } from "./client";

const res = (status: number) => new Response(null, { status });

describe("call", () => {
  it("returns data on success", async () => {
    await expect(call(Promise.resolve({ data: { ok: 1 }, response: res(200) }))).resolves.toEqual({ ok: 1 });
  });
  it("throws the server's Korean message", async () => {
    const p = call(Promise.resolve({ error: { detail: "이 팀에서 이미 쓰는 등번호예요" }, response: res(409) }));
    await expect(p).rejects.toMatchObject({ status: 409, message: "이 팀에서 이미 쓰는 등번호예요" });
  });
  it("turns a network failure into status 0", async () => {
    await expect(call(Promise.reject(new TypeError("fetch failed")))).rejects.toBeInstanceOf(ApiError);
  });
});

describe("messageOf", () => {
  it("summarises validation lists", () => {
    expect(messageOf({ detail: [{ loc: ["body", "name"] }] }, 422)).toBe("입력값을 다시 확인해 주세요");
  });
  it("falls back by status", () => {
    expect(messageOf(undefined, 401)).toBe("다시 로그인해 주세요");
    expect(messageOf(undefined, 503)).toContain("서버");
  });
});
