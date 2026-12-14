"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import { RequireProfile, RequireSession } from "@/components/shell/guards";
import { InviteCard, JerseyField, JoinError, RequestSent, useJoinFlow } from "@/components/team/join-team";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { ApiError } from "@/lib/api/client";
import { useTeamScope } from "@/lib/team-scope";
import { useMyProfile } from "@/lib/me";
import { normalizeCode, usePreviewInvite } from "@/lib/teams";

type Choice = "code" | "none";

function Dot({ on }: { on: boolean }) {
  return (
    <span aria-hidden className={"flex size-[22px] shrink-0 items-center justify-center rounded-full border-2 " + (on ? "border-primary" : "border-input")}>
      {on ? <span className="size-2.5 rounded-full bg-primary" /> : null}
    </span>
  );
}

function Radio({ on, label, sub, onPick }: { on: boolean; label: string; sub?: string; onPick: () => void }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={onPick}
      className={
        "flex w-full items-center gap-3 rounded-[16px] border bg-card px-4 py-3.5 text-left focus-visible:outline-2 focus-visible:outline-ring " +
        (on ? "border-2 border-primary px-[15px] py-[13px]" : "border-border")
      }
    >
      <Dot on={on} />
      <span>
        <span className="block text-[16px] leading-[22px] font-semibold">{label}</span>
        {sub ? <span className="block text-[13px] leading-[18px] text-muted-foreground">{sub}</span> : null}
      </span>
    </button>
  );
}

// A full code (LAX-XXXX) is looked up as soon as it is typed or pasted.
const FULL_CODE = /^LAX-[A-HJKMNP-Z2-9]{4}$/;

function TeamStep() {
  const router = useRouter();
  const fromSettings = useSearchParams().get("from") === "settings";
  const me = useMyProfile();
  const scope = useTeamScope(me.data?.teams);
  const preview = usePreviewInvite();
  const [choice, setChoice] = useState<Choice>("code");
  const [code, setCode] = useState("");
  const flow = useJoinFlow(code);

  function changeCode(value: string) {
    setCode(value);
    preview.reset();
    const norm = normalizeCode(value);
    if (FULL_CODE.test(norm)) preview.mutate(norm);
  }

  function lookUp(e: FormEvent) {
    e.preventDefault();
    if (code.trim()) preview.mutate(normalizeCode(code));
  }

  const found = choice === "code" ? preview.data : undefined;

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col bg-background">
      <header className="flex items-center gap-1 border-b border-border bg-card py-2.5 pr-2 pl-1">
        <Link href={fromSettings ? "/settings" : "/onboarding/profile"} aria-label="뒤로" className="flex size-11 items-center justify-center rounded-md">
          <ChevronLeft aria-hidden className="size-6" />
        </Link>
        <div>
          <h1 className="text-m-title-3">{fromSettings ? "팀 참여·만들기" : "소속 팀"}</h1>
          {fromSettings ? null : <p className="text-caption text-muted-foreground">3 / 3 단계</p>}
        </div>
      </header>
      {fromSettings ? null : (
        <div className="h-1 bg-muted" aria-hidden>
          <div className="h-full w-full bg-primary" />
        </div>
      )}

      <main className="flex flex-1 flex-col gap-3 px-4 py-5">
        <div role="radiogroup" aria-label="소속 팀" className="flex flex-col gap-2.5">
          {choice === "code" ? (
            <div className="flex flex-col gap-3 rounded-[16px] border-2 border-primary bg-card px-[15px] py-[13px]">
              <button type="button" role="radio" aria-checked className="-my-[11px] flex min-h-11 items-center gap-3 text-left" onClick={() => setChoice("code")}>
                <Dot on />
                <span className="text-[16px] leading-[22px] font-semibold">초대 코드로 참여</span>
              </button>
              {flow.pendingSent && found ? (
                <RequestSent preview={found} />
              ) : (
                <>
                  <form onSubmit={lookUp} className="flex items-end gap-2">
                    <div className="min-w-0 flex-1">
                      <TextField
                        label="초대 코드"
                        placeholder="LAX-0000"
                        autoCapitalize="characters"
                        autoComplete="off"
                        className="text-[18px] font-bold tracking-[0.08em] uppercase tabular"
                        value={code}
                        onChange={(e) => changeCode(e.target.value)}
                      />
                    </div>
                    {!found && code.trim() && !FULL_CODE.test(normalizeCode(code)) ? (
                      <Button type="submit" variant="secondary" className="h-12" busy={preview.isPending}>
                        확인
                      </Button>
                    ) : null}
                  </form>
                  {preview.isPending ? <p className="text-caption text-muted-foreground">팀을 찾고 있어요…</p> : null}
                  {preview.isError ? (
                    <p role="alert" className="text-body-sm text-danger">
                      {preview.error instanceof ApiError ? preview.error.message : "코드를 확인하지 못했어요"}
                    </p>
                  ) : null}
                  {found ? (
                    <>
                      <InviteCard preview={found} inset />
                      <JerseyField flow={flow} compact />
                      <JoinError flow={flow} />
                    </>
                  ) : null}
                </>
              )}
            </div>
          ) : (
            <Radio on={false} label="초대 코드로 참여" sub="운영진에게 받은 코드를 넣어요" onPick={() => setChoice("code")} />
          )}
          <Link
            href="/teams/new?from=onboarding"
            className="flex items-center gap-3 rounded-[16px] border border-border bg-card px-4 py-3.5 focus-visible:outline-2 focus-visible:outline-ring"
          >
            <Dot on={false} />
            <span className="flex-1">
              <span className="block text-[16px] leading-[22px] font-semibold">새 팀 만들기</span>
              <span className="block text-[13px] leading-[18px] text-muted-foreground">내가 운영진이 돼요</span>
            </span>
            <ChevronRight aria-hidden className="size-5 text-muted-foreground" />
          </Link>
          {fromSettings ? null : (
            <Radio on={choice === "none"} label="팀 없이 시작" sub="나중에 참여할 수 있어요" onPick={() => setChoice("none")} />
          )}
        </div>
        <p className="text-[13px] leading-[19px] text-muted-foreground">여러 팀에 함께 속할 수 있어요.</p>
      </main>

      {choice === "none" || (found && !flow.pendingSent) ? (
        <div className="sticky bottom-0 border-t border-border bg-card px-4 pt-3 pb-[calc(20px+env(safe-area-inset-bottom))]">
          {choice === "none" ? (
            <Button
              size="lg"
              className="w-full"
              onClick={() => {
                scope.choose(null);
                router.replace("/");
              }}
            >
              개인 모드로 시작
            </Button>
          ) : (
            <Button size="lg" className="w-full" onClick={flow.submit} busy={flow.join.isPending}>
              {found?.requires_approval ? "가입 요청 보내기" : "팀에 참여하기"}
            </Button>
          )}
        </div>
      ) : null}
    </div>
  );
}

export default function OnboardingTeamPage() {
  return (
    <RequireSession>
      <RequireProfile>
        <Suspense>
          <TeamStep />
        </Suspense>
      </RequireProfile>
    </RequireSession>
  );
}
