"use client";

import { RequireSession } from "@/components/shell/guards";
import { ButtonLink } from "@/components/ui/button";

// Team choice (create / join with a code) arrives in step 2. Until then people can continue
// in personal mode.
export default function OnboardingTeamPage() {
  return (
    <RequireSession>
      <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 p-6">
        <h1 className="text-m-title-2">소속 팀</h1>
        <p className="text-body-sm text-muted-foreground">팀 만들기와 초대 코드로 참여하기는 곧 열려요. 우선 개인 모드로 시작할 수 있어요.</p>
        <ButtonLink href="/" size="lg">
          개인 모드로 시작
        </ButtonLink>
      </main>
    </RequireSession>
  );
}
