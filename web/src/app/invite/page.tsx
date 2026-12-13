"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect } from "react";
import { RequireProfile, RequireSession } from "@/components/shell/guards";
import { TeamAvatar } from "@/components/team/team-avatar";
import { JoinForm } from "@/components/team/join-team";
import { ButtonLink } from "@/components/ui/button";
import { ErrorState, Loading } from "@/components/ui/states";
import { AFFILIATION_LABEL, LEAGUE_LABEL, usePreviewInvite } from "@/lib/teams";

// /invite?t=<link token> (from 초대 보내기) or /invite?c=LAX-XXXX
function InviteInner() {
  const params = useSearchParams();
  const router = useRouter();
  const code = params.get("t") ?? params.get("c") ?? "";
  const preview = usePreviewInvite();
  const { mutate } = preview;

  useEffect(() => {
    if (code) mutate(code);
  }, [code, mutate]);

  if (!code || preview.isError) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 p-6">
        <h1 className="text-m-title-2">초대를 열 수 없어요</h1>
        {preview.isError ? <ErrorState error={preview.error} /> : null}
        <p className="text-body-sm text-muted-foreground">링크가 만료됐거나 새 코드로 바뀌었을 수 있어요. 운영진에게 새 초대를 받아 주세요.</p>
        <ButtonLink href="/" size="lg">
          홈으로
        </ButtonLink>
      </main>
    );
  }
  const p = preview.data;
  if (!p) return <Loading />;

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col bg-background px-6">
      <main className="flex flex-1 flex-col items-center justify-center gap-4 py-10 text-center">
        <TeamAvatar name={p.team_name} logoPath={p.logo_path} size="xl" />
        {p.inviter_display_name ? <p className="text-body-sm text-muted-foreground">{p.inviter_display_name}님이 초대했어요</p> : null}
        <h1 className="text-m-title-1">{p.team_name}에 함께해요</h1>
        <dl className="grid w-full grid-cols-3 gap-2">
          {[
            [p.league ? LEAGUE_LABEL[p.league] : "–", "리그"],
            [p.affiliation ? AFFILIATION_LABEL[p.affiliation] : "–", "소속"],
            [`${p.member_count}명`, "팀원"],
          ].map(([v, k]) => (
            <div key={k} className="flex flex-col-reverse rounded-md bg-card py-3 shadow-card">
              <dt className="text-caption text-muted-foreground">{k}</dt>
              <dd className="text-[17px] leading-6 font-bold">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="text-caption text-muted-foreground">개인 기록은 팀에 공개되지 않아요.</p>
      </main>
      <div className="pb-[calc(24px+env(safe-area-inset-bottom))]">
        <JoinForm code={code} preview={p} onCancel={() => router.replace("/")} />
      </div>
    </div>
  );
}

export default function InvitePage() {
  return (
    <Suspense>
      <RequireSession>
        <RequireProfile>
          <InviteInner />
        </RequireProfile>
      </RequireSession>
    </Suspense>
  );
}
