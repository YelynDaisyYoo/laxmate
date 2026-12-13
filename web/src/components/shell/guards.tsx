"use client";

import type { Route } from "next";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { useAuth } from "@/lib/auth";
import { useMyProfile } from "@/lib/me";
import { ErrorState, Loading } from "../ui/states";

/** Signed out → /login (and back here afterwards). */
export function RequireSession({ children }: { children: ReactNode }) {
  const { session, ready } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => {
    if (ready && !session) {
      const here = pathname + window.location.search; // keep ?t=… on invite links
      router.replace(`/login?next=${encodeURIComponent(here)}` as Route);
    }
  }, [ready, session, router, pathname]);
  if (!ready || !session) return <Loading />;
  return <>{children}</>;
}

/** Signed in but the profile step is not done → /onboarding/profile. */
export function RequireProfile({ children }: { children: ReactNode }) {
  const me = useMyProfile();
  const router = useRouter();
  const pathname = usePathname();
  const missing = me.isSuccess && !me.data.profile;
  useEffect(() => {
    if (!missing) return;
    // Keep where the user was going (an invite link, for example) for after the profile step.
    const here = pathname + window.location.search;
    const next = here === "/" ? "" : `?next=${encodeURIComponent(here)}`;
    router.replace(`/onboarding/profile${next}` as Route);
  }, [missing, router, pathname]);
  if (me.isError) return <div className="p-4"><ErrorState error={me.error} onRetry={() => me.refetch()} /></div>;
  if (!me.isSuccess || missing) return <Loading />;
  return <>{children}</>;
}
