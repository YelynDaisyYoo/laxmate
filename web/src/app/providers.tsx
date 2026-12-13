"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, type ReactNode } from "react";
import { AuthProvider, useAuth } from "@/lib/auth";
import { missingEnv } from "@/lib/env";
import { listenForInstall } from "@/lib/install";
import { logKeys } from "@/lib/logs";
import { OutboxSync } from "@/lib/outbox";
import { QueryProvider } from "@/lib/query";

/** Signed in: send records waiting from offline runs. Always: the offline service worker. */
function Background() {
  const { session } = useAuth();
  const qc = useQueryClient();
  const onSent = useCallback(() => void qc.invalidateQueries({ queryKey: logKeys.all }), [qc]);
  useEffect(() => listenForInstall(), []);
  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        /* no offline support in this browser; the app still works online */
      });
    }
  }, []);
  return session ? <OutboxSync onSent={onSent} /> : null;
}

export function Providers({ children }: { children: ReactNode }) {
  if (missingEnv.length > 0) {
    return (
      <main className="mx-auto max-w-md p-6">
        <h1 className="text-m-title-2">설정이 비어 있어요</h1>
        <p className="mt-2 text-body-sm text-muted-foreground">
          web/.env.local에 아래 값을 넣고 다시 실행해 주세요: {missingEnv.join(", ")}
        </p>
      </main>
    );
  }
  return (
    <QueryProvider>
      <AuthProvider>
        <Background />
        {children}
      </AuthProvider>
    </QueryProvider>
  );
}
