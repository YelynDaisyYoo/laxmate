import createClient, { type Middleware } from "openapi-fetch";
import { env } from "../env";
import { accessToken } from "../supabase";
import type { paths } from "./schema";

/** An API refusal with the Korean message the server wrote for people to read. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

const auth: Middleware = {
  async onRequest({ request }) {
    const token = await accessToken();
    if (token) request.headers.set("Authorization", `Bearer ${token}`);
    return request;
  },
};

export const api = createClient<paths>({ baseUrl: env.apiUrl });
api.use(auth);

type Result<T> = { data?: T; error?: unknown; response: Response };

/** Unwraps an openapi-fetch result: returns the data or throws an ApiError. */
export async function call<T>(promise: Promise<Result<T>>): Promise<T> {
  let result: Result<T>;
  try {
    result = await promise;
  } catch {
    throw new ApiError(0, "서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요");
  }
  const { data, error, response } = result;
  if (response.ok) return data as T;
  throw new ApiError(response.status, messageOf(error, response.status));
}

export function messageOf(error: unknown, status: number): string {
  const detail = (error as { detail?: unknown } | undefined)?.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) return "입력값을 다시 확인해 주세요";
  if (status === 401) return "다시 로그인해 주세요";
  if (status === 403) return "권한이 없어요";
  if (status === 404) return "찾을 수 없어요";
  if (status >= 500) return "서버에 문제가 생겼어요. 잠시 후 다시 시도해 주세요";
  return "요청을 처리하지 못했어요";
}
