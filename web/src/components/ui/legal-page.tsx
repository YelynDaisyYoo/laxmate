import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronLeft } from "lucide-react";

/** Plain reading page for the terms and the privacy notice (no sign-in needed). */
export function LegalPage({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-2xl flex-col bg-card">
      <header className="sticky top-0 flex items-center gap-1 border-b border-border bg-card py-2.5 pr-2 pl-1">
        <Link href="/login" aria-label="뒤로" className="flex size-11 items-center justify-center rounded-md">
          <ChevronLeft aria-hidden className="size-6" />
        </Link>
        <h1 className="text-m-title-3">{title}</h1>
      </header>
      <main className="flex flex-col gap-5 px-5 py-6 text-[15px] leading-[24px] [&_h2]:text-[17px] [&_h2]:font-bold [&_li]:ml-5 [&_li]:list-disc">
        <p className="rounded-md bg-warning-subtle px-3 py-2 text-body-sm">
          초안이에요({updated}). 서비스를 널리 공개하기 전에 정식 문서로 바꿔 게시해요.
        </p>
        {children}
      </main>
    </div>
  );
}
