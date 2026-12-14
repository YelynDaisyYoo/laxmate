import { ChevronLeft, X } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

/** Full-screen task page (forms, management): its own header, no tab bar. */
export function TaskPage({
  title,
  step,
  back,
  backIcon = "back",
  children,
  footer,
  action,
  wide = false,
  hideTitle = false,
}: {
  title: string;
  step?: string;
  back: Route;
  backIcon?: "back" | "close";
  children: ReactNode;
  footer?: ReactNode;
  /** a button on the right of the header (share, more) */
  action?: ReactNode;
  /** desktop: room for two columns */
  wide?: boolean;
  /** the page shows its own big title: keep the header's title for screen readers only */
  hideTitle?: boolean;
}) {
  const Icon = backIcon === "close" ? X : ChevronLeft;
  return (
    <div className={"mx-auto flex min-h-dvh flex-col bg-background " + (wide ? "max-w-5xl" : "max-w-2xl")}>
      <header className="sticky top-0 z-10 flex items-center gap-1 border-b border-border bg-card py-2.5 pr-2 pl-1">
        <Link
          href={back}
          aria-label={backIcon === "close" ? "닫기" : "뒤로"}
          className="flex size-11 items-center justify-center rounded-md focus-visible:outline-2 focus-visible:outline-ring"
        >
          <Icon aria-hidden className="size-6" />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className={hideTitle ? "sr-only" : "truncate text-m-title-3"}>{title}</h1>
          {step && !hideTitle ? <p className="text-caption text-muted-foreground">{step}</p> : null}
        </div>
        {action}
      </header>
      <main className="flex flex-1 flex-col gap-5 px-4 py-5">{children}</main>
      {footer ? (
        <div className="sticky bottom-0 flex gap-2 border-t border-border bg-card px-4 pt-3 pb-[calc(20px+env(safe-area-inset-bottom))]">
          {footer}
        </div>
      ) : null}
    </div>
  );
}

export function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4 shadow-card">
      <div className="flex items-baseline justify-between">
        <h2 className="text-m-title-3">{title}</h2>
        {aside ? <span className="text-caption text-muted-foreground">{aside}</span> : null}
      </div>
      {children}
    </section>
  );
}
