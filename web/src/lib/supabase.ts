import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env } from "./env";

let client: SupabaseClient | null = null;

/** Browser Supabase client. Used for sign-in and the session only: data goes through the API. */
export function supabase(): SupabaseClient {
  if (!client) {
    client = createClient(env.supabaseUrl || "http://localhost", env.supabaseAnonKey || "missing", {
      auth: {
        flowType: "pkce",
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  }
  return client;
}

/** The current access token, refreshed by supabase-js when it is close to expiring. */
export async function accessToken(): Promise<string | null> {
  const { data } = await supabase().auth.getSession();
  return data.session?.access_token ?? null;
}
