"use client";

import type { ReactNode } from "react";
import { RequireSession } from "@/components/shell/guards";

/** Run mode and the record right after it: signed in, but no profile check, so they open with no signal on the field. */
export default function RunLayout({ children }: { children: ReactNode }) {
  return <RequireSession>{children}</RequireSession>;
}
