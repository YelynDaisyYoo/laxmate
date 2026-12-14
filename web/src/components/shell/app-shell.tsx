"use client";

import { UserRound } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useMyProfile } from "@/lib/me";
import { useTeamScope } from "@/lib/team-scope";
import { Logo } from "./logo";
import { NAV_ITEMS, isActive } from "./nav-items";
import { HeaderSlotContext, useHeaderSlot } from "./page-header";
import { ScopeSelect } from "./scope-select";

function SettingsLink({ active }: { active: boolean }) {
  return (
    <Link
      href="/settings"
      aria-label="내 정보"
      aria-current={active ? "page" : undefined}
      className={
        "flex size-11 items-center justify-center rounded-full " +
        (active ? "bg-secondary" : "hover:bg-muted")
      }
    >
      <UserRound aria-hidden className="size-6" />
    </Link>
  );
}

/** Desktop left sidebar (logo, scope, menu, 내 정보). Task screens show it too on desktop. */
export function Sidebar() {
  const pathname = usePathname();
  const me = useMyProfile();
  const scope = useTeamScope(me.data?.teams);
  return (
    <aside
        aria-label="사이드바"
        className="sticky top-0 hidden h-dvh w-[var(--sidebar-width)] shrink-0 flex-col gap-6 border-r border-border bg-card p-5 lg:flex"
      >
        <Link href="/" aria-label="LaxMate 홈" className="rounded-sm">
          <Logo className="h-7" />
        </Link>
        <ScopeSelect
          teams={scope.teams}
          current={scope.current}
          onChoose={scope.choose}
        />
        <nav aria-label="주요 메뉴" className="flex flex-col gap-1">
          {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
            const on = isActive(pathname, href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={on ? "page" : undefined}
                className={
                  "flex h-11 items-center gap-3 rounded-md px-3 text-[15px] leading-5 " +
                  (on
                    ? "bg-secondary font-bold text-foreground"
                    : "font-semibold text-muted-foreground hover:bg-muted")
                }
              >
                <Icon aria-hidden className="size-5" />
                {label}
              </Link>
            );
          })}
        </nav>
        <Link
          href="/settings"
          aria-current={pathname.startsWith("/settings") ? "page" : undefined}
          className={
            "mt-auto flex h-11 items-center gap-3 rounded-md px-3 text-[15px] leading-5 " +
            (pathname.startsWith("/settings")
              ? "bg-secondary font-bold"
              : "font-semibold text-muted-foreground hover:bg-muted")
          }
        >
          <UserRound aria-hidden className="size-5" />내 정보
        </Link>
      </aside>
  );
}

/** Mobile: header + bottom tab bar (64px). Desktop (lg): left sidebar (248px) + content up to 1120px. */
export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const me = useMyProfile();
  const scope = useTeamScope(me.data?.teams);
  const { attach, value: slotValue, claimed } = useHeaderSlot();

  return (
    <HeaderSlotContext.Provider value={slotValue}>
      <div className="min-h-dvh bg-background text-foreground lg:flex">
        <Sidebar />

        <div className="flex min-w-0 flex-1 flex-col">
          <header
            className={
              "sticky top-0 z-10 flex items-center justify-between border-b border-border bg-card px-4 lg:hidden " +
              (claimed ? "pt-2.5 pb-3" : "py-2.5")
            }
          >
            {/* A tab page puts its own title here (PageHeader); home shows the logo and scope. */}
            <div ref={attach} className={claimed ? "contents" : "hidden"} />
            {claimed ? null : (
              <>
                <Link href="/" aria-label="LaxMate 홈" className="rounded-sm">
                  <Logo className="h-7" />
                </Link>
                <div className="flex items-center gap-1">
                  <ScopeSelect
                    teams={scope.teams}
                    current={scope.current}
                    onChoose={scope.choose}
                  />
                  <SettingsLink active={pathname.startsWith("/settings")} />
                </div>
              </>
            )}
          </header>

          <main className="mx-auto w-full max-w-[var(--content-max)] flex-1 px-4 pt-4 pb-[calc(var(--nav-height)+24px+env(safe-area-inset-bottom))] lg:px-6 lg:pt-8 lg:pb-12">
            {children}
          </main>

          <nav
            aria-label="주요 메뉴"
            className="fixed inset-x-0 bottom-0 z-10 grid grid-cols-5 border-t border-border bg-card pb-[env(safe-area-inset-bottom)] lg:hidden"
          >
            {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
              const on = isActive(pathname, href);
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={on ? "page" : undefined}
                  className={
                    "flex h-[var(--nav-height)] flex-col items-center justify-center gap-0.5 text-[11px] leading-[14px] " +
                    (on
                      ? "font-bold text-foreground"
                      : "font-semibold text-muted-foreground")
                  }
                >
                  <Icon aria-hidden className="size-6" />
                  {label}
                </Link>
              );
            })}
          </nav>
        </div>
      </div>
    </HeaderSlotContext.Provider>
  );
}
