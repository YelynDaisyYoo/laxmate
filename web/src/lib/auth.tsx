"use client";

import type { Session } from "@supabase/supabase-js";
import type { Route } from "next";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { supabase } from "./supabase";

type AuthState = {
  session: Session | null;
  /** false until supabase-js has read the stored session (and finished a sign-in redirect). */
  ready: boolean;
  signInWithKakao: (next?: string) => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const client = supabase();
    client.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setReady(true);
    });
    const { data } = client.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      setReady(true);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const value = useMemo<AuthState>(
    () => ({
      session,
      ready,
      async signInWithKakao(next = "/") {
        const redirectTo = `${window.location.origin}/auth/callback/?next=${encodeURIComponent(safeNext(next))}`;
        const { error } = await supabase().auth.signInWithOAuth({
          provider: "kakao",
          // Only the nickname and profile photo consent items are on; no email.
          options: { redirectTo, scopes: "profile_nickname profile_image" },
        });
        if (error) throw error;
      },
      async signOut() {
        await supabase().auth.signOut();
      },
    }),
    [session, ready],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}

/** Only same-site paths are allowed after sign-in, never another origin. */
export function safeNext(next: string | null | undefined): Route {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return "/";
  return next as Route;
}
