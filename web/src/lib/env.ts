// Public settings baked into the static build. Missing values fail loudly in development
// and show a setup message in the app instead of a blank screen.
export const env = {
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
  apiUrl: (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/$/, ""),
  kakaoJsKey: process.env.NEXT_PUBLIC_KAKAO_JS_KEY ?? "",
};

export const missingEnv = (
  [
    ["NEXT_PUBLIC_SUPABASE_URL", env.supabaseUrl],
    ["NEXT_PUBLIC_SUPABASE_ANON_KEY", env.supabaseAnonKey],
    ["NEXT_PUBLIC_API_URL", env.apiUrl],
  ] as const
)
  .filter(([, v]) => !v)
  .map(([k]) => k);
