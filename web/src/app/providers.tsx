"use client";

import type { ReactNode } from "react";
import { AuthProvider } from "@/lib/auth";
import { missingEnv } from "@/lib/env";
import { QueryProvider } from "@/lib/query";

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
      <AuthProvider>{children}</AuthProvider>
    </QueryProvider>
  );
}
