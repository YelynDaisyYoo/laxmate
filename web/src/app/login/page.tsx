"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { Logo } from "@/components/shell/logo";
import { Button } from "@/components/ui/button";
import { safeNext, useAuth } from "@/lib/auth";

function KakaoMark() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="#191919" aria-hidden="true">
      <path d="M12 4C6.5 4 2 7.4 2 11.6c0 2.7 1.8 5 4.6 6.4l-1 3.6 4.1-2.7c.8.1 1.5.2 2.3.2 5.5 0 10-3.4 10-7.5S17.5 4 12 4z" />
    </svg>
  );
}

function LoginInner() {
  const { session, ready, signInWithKakao } = useAuth();
  const router = useRouter();
  const next = safeNext(useSearchParams().get("next"));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (ready && session) router.replace(next);
  }, [ready, session, next, router]);

  async function start() {
    setBusy(true);
    setError(null);
    try {
      await signInWithKakao(next);
    } catch {
      setError("카카오 로그인을 시작하지 못했어요. 잠시 후 다시 시도해 주세요");
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col bg-card px-6">
      <main className="flex flex-1 items-center justify-center">
        <h1 className="sr-only">LaxMate 로그인</h1>
        <Logo slogan className="w-full max-w-[280px]" />
      </main>
      <div className="flex flex-col gap-3 pb-[calc(32px+env(safe-area-inset-bottom))]">
        {error ? (
          <p role="alert" className="text-center text-body-sm text-danger">
            {error}
          </p>
        ) : null}
        <Button variant="kakao" size="lg" onClick={start} busy={busy} className="w-full">
          {busy ? null : <KakaoMark />}
          카카오로 시작하기
        </Button>
        <p className="text-center text-caption text-muted-foreground">
          시작하면{" "}
          <Link href="/terms" className="underline underline-offset-2">
            이용약관
          </Link>
          과{" "}
          <Link href="/privacy" className="underline underline-offset-2">
            개인정보처리방침
          </Link>
          에 동의하게 돼요
        </p>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginInner />
    </Suspense>
  );
}
