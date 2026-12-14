"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { ApiError } from "@/lib/api/client";
import type { InvitePreview } from "@/lib/api/types";
import { useMyProfile } from "@/lib/me";
import { useTeamScope } from "@/lib/team-scope";
import { normalizeCode, teamMeta, useJoinTeam } from "@/lib/teams";
import { TeamAvatar } from "./team-avatar";

const md = (iso: string) => {
  const d = new Date(iso);
  return `${d.getMonth() + 1}월 ${d.getDate()}일`;
};

/** Team preview for an invite. `inset` sits inside another card (onboarding): border only, no shadow. */
export function InviteCard({ preview, inset = false }: { preview: InvitePreview; inset?: boolean }) {
  return (
    <div className={"flex flex-col gap-2.5 border border-border bg-card " + (inset ? "rounded-md p-3" : "rounded-lg p-4 shadow-card")}>
      <div className="flex items-center gap-3">
        <TeamAvatar name={preview.team_name} logoPath={preview.logo_path} size="md" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[16px] leading-[22px] font-bold">{preview.team_name}</p>
          <p className="truncate text-caption text-muted-foreground">
            {[teamMeta(preview), `${preview.member_count}명`].filter(Boolean).join(" · ")}
          </p>
        </div>
        {preview.requires_approval ? (
          <span className="inline-flex h-6 shrink-0 items-center rounded-full bg-warning-subtle px-2 text-[12px] leading-4 font-semibold text-warning">승인 필요</span>
        ) : null}
      </div>
      {preview.description ? <p className="text-[13px] leading-[18px]">{preview.description}</p> : null}
      <p className="text-caption text-muted-foreground">
        {preview.inviter_display_name ? `초대한 사람: ${preview.inviter_display_name} · ` : ""}
        {md(preview.expires_at)}까지 유효
      </p>
    </div>
  );
}

/** Jersey, join call and the "request sent" state, shared by the invite page and the onboarding step. */
export function useJoinFlow(code: string) {
  const router = useRouter();
  const me = useMyProfile();
  const scope = useTeamScope(me.data?.teams);
  const join = useJoinTeam();
  const [jersey, setJersey] = useState(me.data?.profile?.default_jersey ? String(me.data.profile.default_jersey) : "");
  const [pendingSent, setPendingSent] = useState(false);
  const jerseyError = jersey !== "" && (Number(jersey) < 1 || Number(jersey) > 99) ? "1부터 99까지 적을 수 있어요" : null;

  async function submit() {
    if (jerseyError) return;
    let joined;
    try {
      joined = await join.mutateAsync({ code: normalizeCode(code), jersey: jersey ? Number(jersey) : null });
    } catch {
      return; // shown by JoinError
    }
    if (joined.status === "active") {
      scope.choose(joined.team_id);
      router.replace("/");
    } else {
      setPendingSent(true);
    }
  }
  return { jersey, setJersey, jerseyError, join, pendingSent, submit };
}

export function JerseyField({ flow, compact = false }: { flow: ReturnType<typeof useJoinFlow>; compact?: boolean }) {
  return (
    <div className={compact ? "w-[120px]" : undefined}>
      <TextField
        label="이 팀에서 쓰는 등번호"
        placeholder="1–99"
        inputMode="numeric"
        maxLength={2}
        value={flow.jersey}
        onChange={(e) => flow.setJersey(e.target.value.replace(/\D/g, ""))}
        helper={compact ? undefined : "팀마다 다른 번호를 쓸 수 있어요."}
        error={flow.jerseyError}
      />
    </div>
  );
}

export function JoinError({ flow }: { flow: ReturnType<typeof useJoinFlow> }) {
  return flow.join.isError ? (
    <p role="alert" className="text-body-sm text-danger">
      {flow.join.error instanceof ApiError ? flow.join.error.message : "참여하지 못했어요"}
    </p>
  ) : null;
}

export function RequestSent({ preview }: { preview: InvitePreview }) {
  const router = useRouter();
  return (
    <div role="status" className="flex flex-col gap-3 rounded-lg bg-secondary p-4">
      <p className="text-[15px] leading-5 font-semibold">가입 요청을 보냈어요</p>
      <p className="text-body-sm text-muted-foreground">운영진이 승인하면 {preview.team_name}의 일정과 훈련을 볼 수 있어요. 그동안 개인 모드로 쓸 수 있어요.</p>
      <Button onClick={() => router.replace("/")}>시작하기</Button>
    </div>
  );
}

/** Jersey + join button for a previewed invite (invite links). */
export function JoinForm({ code, preview, onCancel }: { code: string; preview: InvitePreview; onCancel?: () => void }) {
  const flow = useJoinFlow(code);
  if (flow.pendingSent) return <RequestSent preview={preview} />;
  return (
    <div className="flex flex-col gap-3">
      <JerseyField flow={flow} />
      <JoinError flow={flow} />
      <div className="flex gap-2">
        {onCancel ? (
          <Button variant="outline" size="lg" onClick={onCancel}>
            다음에
          </Button>
        ) : null}
        <Button size="lg" className="flex-1" onClick={flow.submit} busy={flow.join.isPending}>
          {preview.requires_approval ? "가입 요청 보내기" : "팀에 참여하기"}
        </Button>
      </div>
    </div>
  );
}
