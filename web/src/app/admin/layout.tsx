"use client";

import { ArrowLeft, ClipboardCheck } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { RequireProfile, RequireSession } from "@/components/shell/guards";
import { EmptyState, Loading } from "@/components/ui/states";
import { useIsAdmin } from "@/lib/admin";

function Gate({ children }: { children: ReactNode }) {
  const admin = useIsAdmin();
  if (admin.isPending) return <Loading />;
  if (!admin.data?.is_admin)
    return (
      <div className="mx-auto max-w-md p-4">
        <EmptyState title="관리자만 볼 수 있어요" body="드릴 검수는 서비스 관리자에게만 열려 있어요." action={<Link href="/" className="font-semibold underline">홈으로</Link>} />
      </div>
    );
  return <>{children}</>;
}

/** Service admin screens: a dark sidebar of their own, apart from the team/personal menus. */
export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <RequireSession>
      <RequireProfile>
        <Gate>
          <div className="min-h-dvh bg-background lg:flex">
            <aside aria-label="관리 메뉴" className="sticky top-0 hidden h-dvh w-[var(--sidebar-width)] shrink-0 flex-col gap-4 bg-[#14213D] p-5 text-white lg:flex">
              <span className="w-fit rounded-sm bg-highlight px-2 py-0.5 text-[12px] font-bold text-highlight-foreground">관리자</span>
              <nav className="flex flex-col gap-1">
                <Link href="/admin/drills" aria-current="page" className="flex h-11 items-center gap-2.5 rounded-md bg-[#B8DDF2] px-3 text-[15px] font-bold text-[#14213D]">
                  <ClipboardCheck aria-hidden className="size-5" />
                  드릴 검수
                </Link>
                <Link href="/settings" className="flex h-11 items-center gap-2.5 rounded-md px-3 text-[15px] font-semibold text-[#C9D3E3] hover:bg-white/10">
                  <ArrowLeft aria-hidden className="size-5" />
                  서비스로 돌아가기
                </Link>
              </nav>
            </aside>
            <div className="min-w-0 flex-1">{children}</div>
          </div>
        </Gate>
      </RequireProfile>
    </RequireSession>
  );
}
