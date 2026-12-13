const NAME = /^[가-힣]{2,10}$/;

/** Same rules as the server (ProfileIn) so people see the problem before saving. */
export function validateProfile(name: string, jersey: string): { name?: string; jersey?: string } {
  const errors: { name?: string; jersey?: string } = {};
  if (!NAME.test(name.trim())) errors.name = "한글 본명 2~10자로 적어 주세요";
  if (jersey !== "") {
    const n = Number(jersey);
    if (!Number.isInteger(n) || n < 1 || n > 99) errors.jersey = "1부터 99까지 적을 수 있어요";
  }
  return errors;
}
