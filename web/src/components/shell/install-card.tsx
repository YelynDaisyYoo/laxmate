"use client";

import { Smartphone, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useInstall } from "@/lib/install";

/** "홈 화면에 LaxMate 추가": shown until installed or dismissed. */
export function InstallCard() {
  const { state, install, dismiss } = useInstall();
  if (state === "hidden") return null;
  return (
    <section aria-label="앱 설치" className="relative flex flex-col gap-2 rounded-lg border border-border bg-card p-4 shadow-card">
      <button type="button" aria-label="닫기" onClick={dismiss} className="absolute top-1 right-1 flex size-11 items-center justify-center rounded-md">
        <X aria-hidden className="size-4" />
      </button>
      <div className="flex items-center gap-3 pr-8">
        <Smartphone aria-hidden className="size-6 shrink-0 text-primary" />
        <div>
          <h2 className="text-[15px] font-bold">홈 화면에 LaxMate 추가</h2>
          <p className="text-caption text-muted-foreground">전파가 약한 운동장에서도 진행 모드를 쓰고, 진행 중엔 화면이 꺼지지 않아요.</p>
        </div>
      </div>
      {state === "android" ? (
        <Button onClick={() => void install()}>설치하기</Button>
      ) : (
        <p className="rounded-md bg-secondary px-3 py-2 text-caption">Safari 아래쪽 공유 버튼 → ‘홈 화면에 추가’를 눌러 주세요.</p>
      )}
    </section>
  );
}
