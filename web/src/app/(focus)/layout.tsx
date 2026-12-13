"use client";

import type { ReactNode } from "react";
import { RequireProfile, RequireSession } from "@/components/shell/guards";

/** Task screens (forms, management): signed in with a profile, no tab bar. */
export default function FocusLayout({ children }: { children: ReactNode }) {
  return (
    <RequireSession>
      <RequireProfile>{children}</RequireProfile>
    </RequireSession>
  );
}
