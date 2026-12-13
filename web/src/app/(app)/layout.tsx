"use client";

import type { ReactNode } from "react";
import { AppShell } from "@/components/shell/app-shell";
import { RequireProfile, RequireSession } from "@/components/shell/guards";

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <RequireSession>
      <RequireProfile>
        <AppShell>{children}</AppShell>
      </RequireProfile>
    </RequireSession>
  );
}
