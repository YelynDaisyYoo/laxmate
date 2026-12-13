"use client";

import { Link2, MessageCircle, Share2 } from "lucide-react";
import { useState } from "react";
import { kakaoShareAvailable, type ShareContent, shareToKakao } from "@/lib/kakao-share";
import { Sheet } from "./sheet";

/** 공유하기: KakaoTalk card, copy link, or the phone's own share menu. */
export function ShareSheet({ open, onClose, content }: { open: boolean; onClose: () => void; content: ShareContent }) {
  const [note, setNote] = useState<string | null>(null);
  const text = `${content.title}\n${content.description}\n${content.url}`;
  const btn = "flex flex-1 flex-col items-center gap-1.5 rounded-md py-3 text-caption font-semibold hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring";
  return (
    <Sheet
      open={open}
      onClose={() => {
        setNote(null);
        onClose();
      }}
      title="공유하기"
    >
      <p className="text-caption text-muted-foreground">미리보기</p>
      <div className="overflow-hidden rounded-lg border border-border bg-card">
        <div className="flex items-center gap-3 p-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- app icon */}
          <img src="/icon-192.png" alt="" className="size-12 rounded-md" />
          <div className="min-w-0">
            <p className="truncate text-[15px] font-semibold">{content.title}</p>
            <p className="line-clamp-2 text-caption text-muted-foreground">{content.description}</p>
          </div>
        </div>
        <div className="border-t border-border py-2.5 text-center text-[14px] font-semibold">{content.button}</div>
      </div>
      <div className="flex gap-1">
        {kakaoShareAvailable() ? (
          <button
            type="button"
            className={btn}
            onClick={() =>
              shareToKakao(content).catch(() => setNote("카카오톡을 열지 못했어요. 링크 복사로 보내 주세요"))
            }
          >
            <span className="flex size-12 items-center justify-center rounded-full bg-[#FEE500] text-[#191919]">
              <MessageCircle aria-hidden className="size-6 fill-current" />
            </span>
            카카오톡
          </button>
        ) : null}
        <button
          type="button"
          className={btn}
          onClick={() =>
            navigator.clipboard
              .writeText(text)
              .then(() => setNote("복사했어요. 단톡방에 붙여 넣어 주세요"))
              .catch(() => setNote("복사하지 못했어요"))
          }
        >
          <span className="flex size-12 items-center justify-center rounded-full bg-secondary">
            <Link2 aria-hidden className="size-6" />
          </span>
          링크 복사
        </button>
        {typeof navigator !== "undefined" && "share" in navigator ? (
          <button
            type="button"
            className={btn}
            onClick={() => void navigator.share({ title: content.title, text: `${content.title}\n${content.description}`, url: content.url }).catch(() => undefined)}
          >
            <span className="flex size-12 items-center justify-center rounded-full bg-secondary">
              <Share2 aria-hidden className="size-6" />
            </span>
            더보기
          </button>
        ) : null}
      </div>
      {note ? (
        <p role="status" className="text-caption text-success">
          {note}
        </p>
      ) : null}
    </Sheet>
  );
}
