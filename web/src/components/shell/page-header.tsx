"use client";

import { ChevronLeft } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";

/** Where a tab page puts its title on phones: inside the app's top bar (as in the mockups). */
type Slot = { el: HTMLElement | null; claim: () => () => void };
export const HeaderSlotContext = createContext<Slot>({ el: null, claim: () => () => undefined });

/** The app shell's side: a slot element and whether a page has claimed it. */
export function useHeaderSlot() {
  const [el, setEl] = useState<HTMLElement | null>(null);
  const [claims, setClaims] = useState(0);
  const claim = useCallback(() => {
    setClaims((n) => n + 1);
    return () => setClaims((n) => n - 1);
  }, []);
  const value = useMemo(() => ({ el, claim }), [el, claim]);
  return { attach: setEl, value, claimed: claims > 0 };
}

type Props = {
  title: string;
  /** small line above the title (week, scope) */
  overline?: string;
  /** a small line under a sub page's title */
  sub?: string;
  /** buttons or a scope select on the right */
  right?: ReactNode;
  /** sub page (e.g. 훈련 영상): a back link and a smaller title */
  back?: Route;
};

/**
 * A tab page's heading. On phones it renders into the top bar (title, optional overline and a right
 * slot); on desktop, where there is no top bar, it renders in place at the top of the page.
 */
export function PageHeader({ title, overline, sub, right, back }: Props) {
  const slot = useContext(HeaderSlotContext);
  const { claim } = slot;
  useEffect(() => claim(), [claim]);

  const mobile = back ? (
    <div className="flex min-w-0 flex-1 items-center gap-1">
      <Link href={back} aria-label="뒤로" className="-ml-3 flex size-11 shrink-0 items-center justify-center rounded-md focus-visible:outline-2 focus-visible:outline-ring">
        <ChevronLeft aria-hidden className="size-6" />
      </Link>
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-[17px] leading-6 font-bold">{title}</h1>
        {sub ? <p className="truncate text-[12px] leading-4 text-muted-foreground">{sub}</p> : null}
      </div>
      {right ? <div className="flex shrink-0 items-center gap-1">{right}</div> : null}
    </div>
  ) : (
    <div className="flex min-w-0 flex-1 items-end justify-between gap-2 pt-1.5">
      <div className="min-w-0">
        {overline ? <p className="truncate text-[13px] leading-[18px] text-muted-foreground">{overline}</p> : null}
        <h1 className="text-[24px] leading-8 font-bold tracking-[-0.01em]">{title}</h1>
      </div>
      {right ? <div className="flex shrink-0 items-center gap-1">{right}</div> : null}
    </div>
  );

  return (
    <>
      {slot.el ? createPortal(mobile, slot.el) : null}
      <div className="hidden items-end justify-between gap-3 lg:flex">
        <div>
          {overline ? <p className="text-body-sm text-muted-foreground">{overline}</p> : null}
          <h1 className="text-title-1">{title}</h1>
          {sub ? <p className="text-caption text-muted-foreground">{sub}</p> : null}
        </div>
        {right ? <div className="flex items-center gap-2">{right}</div> : null}
      </div>
    </>
  );
}
