"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect } from "react";
import { ButtonLink } from "@/components/ui/button";
import { Loading } from "@/components/ui/states";
import { safeNext, useAuth } from "@/lib/auth";

// Kakao sends the browser back here with ?code=…; supabase-js (detectSessionInUrl, PKCE)
// exchanges it for a session on load. Then we continue to where the user was going.
function CallbackInner() {
  const params = useSearchParams();
  const { session, ready } = useAuth();
  const router = useRouter();
  const next = safeNext(params.get("next"));
  // getSession() waits for the code exchange, so "ready without a session" means it failed.
  const failed = params.get("error") !== null || (ready && !session);

  useEffect(() => {
    if (ready && session) router.replace(next);
  }, [ready, session, next, router]);

  if (failed) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 p-6">
        <h1 className="text-m-title-2">로그인하지 못했어요</h1>
        <p className="text-body-sm text-muted-foreground">카카오 로그인 중에 문제가 생겼어요. 다시 시도해 주세요.</p>
        <ButtonLink href="/login" variant="primary" size="lg">
          다시 로그인
        </ButtonLink>
      </main>
    );
  }
  return <Loading label="로그인하는 중" />;
}

export default function CallbackPage() {
  return (
    <Suspense>
      <CallbackInner />
    </Suspense>
  );
}
