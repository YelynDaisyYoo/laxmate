"use client";

import type { ReactNode } from "react";
import { Sidebar } from "@/components/shell/app-shell";
import { RequireProfile, RequireSession } from "@/components/shell/guards";

/** Task screens (forms, management): signed in with a profile, no tab bar. On desktop they open
 * next to the same sidebar as the tab screens, so the menu stays in reach. */
export default function FocusLayout({ children }: { children: ReactNode }) {
  return (
    <RequireSession>
      <RequireProfile>
        <div className="min-h-dvh bg-background lg:flex">
          <Sidebar />
          <div className="min-w-0 flex-1">{children}</div>
        </div>
      </RequireProfile>
    </RequireSession>
  );
}
