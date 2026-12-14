"use client";

import { ChevronRight, Info, MapPin } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { PlacePicker } from "@/components/schedule/place-picker";
import { initialTeamForm, TeamFormFields, teamFormErrors, type TeamFormState } from "@/components/team/team-form";
import { Button, ButtonLink } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { Section, TaskPage } from "@/components/ui/page";
import { Sheet } from "@/components/ui/sheet";
import { ErrorState, Loading } from "@/components/ui/states";
import { ApiError } from "@/lib/api/client";
import type { Team, TeamPatch } from "@/lib/api/types";
import { removeLogo, squareWebp, uploadLogo } from "@/lib/logo";
import { useMyProfile } from "@/lib/me";
import { useTeamScope } from "@/lib/team-scope";
import { useDeleteTeam, useMembers, useRemoveMember, useTeam, useUpdateTeam } from "@/lib/teams";

const errorText = (e: unknown) => (e instanceof ApiError ? e.message : "처리하지 못했어요");

function LeaveAndDelete({ team, isAdmin }: { team: Team; isAdmin: boolean }) {
  const router = useRouter();
  const me = useMyProfile();
  const scope = useTeamScope(me.data?.teams);
  const members = useMembers(team.id);
  const leave = useRemoveMember(team.id);
  const del = useDeleteTeam(team.id);
  const [leaving, setLeaving] = useState(false);
  const [confirmName, setConfirmName] = useState("");
  const admins = (members.data ?? []).filter((m) => m.status === "active" && m.role === "admin");

  async function done() {
    if (scope.current?.team_id === team.id) scope.choose(null);
    router.replace("/settings");
  }

  return (
    <Section title={isAdmin ? "운영진·나가기" : "팀 나가기"}>
      {isAdmin ? (
        <Link href={`/teams/manage?id=${team.id}`} className="flex min-h-11 items-center justify-between gap-3 rounded-md">
          <span>
            <span className="block text-[15px] leading-5 font-semibold">운영진 지정</span>
            <span className="block text-caption text-muted-foreground">
              운영진 {admins.length}명{admins.length ? ` · ${admins.map((a) => a.display_name).join(", ")}` : ""}
            </span>
          </span>
          <ChevronRight aria-hidden className="size-5 text-muted-foreground" />
        </Link>
      ) : null}
      <button type="button" onClick={() => setLeaving(true)} className="flex min-h-11 items-center justify-between gap-3 rounded-md border-t border-border pt-2 text-left">
        <span className="text-[15px] leading-5 font-semibold">팀 나가기</span>
        <ChevronRight aria-hidden className="size-5 text-muted-foreground" />
      </button>
      <Sheet open={leaving} onClose={() => setLeaving(false)} title={`${team.name}에서 나갈까요?`}>
        <p className="text-body-sm text-muted-foreground">팀 일정과 팀 훈련을 더 볼 수 없어요. 개인 기록은 남아요. 다시 들어오려면 초대 코드가 필요해요.</p>
        <Button
          variant="destructive"
          size="lg"
          busy={leave.isPending}
          onClick={async () => {
            if (!me.data) return;
            await leave.mutateAsync(me.data.id);
            await done();
          }}
        >
          나가기
        </Button>
        {leave.isError ? (
          <p role="alert" className="text-caption text-danger">
            {errorText(leave.error)}
          </p>
        ) : null}
      </Sheet>

      {isAdmin ? (
        <div className="flex flex-col gap-3 rounded-md border border-danger/40 bg-danger-subtle p-4">
          <p className="text-[15px] leading-5 font-bold text-danger">팀 삭제</p>
          <p className="text-body-sm">일정·팀 훈련·초대 코드·팀 영상 연결이 모두 지워져요. 팀원 개인 기록은 남아요.</p>
          <TextField
            label="확인을 위해 팀 이름을 입력해 주세요"
            placeholder="팀 이름"
            value={confirmName}
            onChange={(e) => setConfirmName(e.target.value)}
          />
          <Button
            variant="destructive"
            disabled={confirmName.trim() !== team.name}
            busy={del.isPending}
            onClick={async () => {
              await del.mutateAsync(confirmName.trim());
              if (team.logo_path) await removeLogo(team.logo_path).catch(() => undefined);
              await done();
            }}
          >
            팀 삭제
          </Button>
          {del.isError ? (
            <p role="alert" className="text-caption text-danger">
              {errorText(del.error)}
            </p>
          ) : null}
        </div>
      ) : null}
    </Section>
  );
}

function HomePlace({ team }: { team: Team }) {
  const update = useUpdateTeam(team.id);
  const [picking, setPicking] = useState(false);
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-label">기본 훈련 장소 (선택)</span>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setPicking(true)}
          className="flex h-12 min-w-0 flex-1 items-center gap-2 rounded-md border border-input bg-card px-3.5 text-left text-body focus-visible:outline-2 focus-visible:outline-ring"
        >
          <MapPin aria-hidden className="size-[18px] shrink-0 text-muted-foreground" />
          <span className={"flex-1 truncate " + (team.home_place_name ? "" : "text-muted-foreground")}>{team.home_place_name ?? "카카오맵에서 장소 찾기"}</span>
          <span className="text-label text-info">{team.home_place_name ? "변경" : "선택"}</span>
        </button>
      </div>
      <p className="text-caption text-muted-foreground">팀 일정을 만들 때 이 장소가 먼저 들어가요. 바로 저장돼요.</p>
      {update.isError ? (
        <p role="alert" className="text-caption text-danger">
          {errorText(update.error)}
        </p>
      ) : null}
      {picking ? (
        <PlacePicker
          teamId={team.id}
          onClose={() => setPicking(false)}
          onPick={async (place) => {
            setPicking(false);
            await update.mutateAsync({ home_place_id: place.id });
          }}
        />
      ) : null}
    </div>
  );
}

function EditForm({ team }: { team: Team }) {
  const router = useRouter();
  const update = useUpdateTeam(team.id);
  const [state, setState] = useState<TeamFormState>(() => initialTeamForm(team));
  const [showErrors, setShowErrors] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<TeamFormState>) => setState((s) => ({ ...s, ...p }));

  async function save() {
    setShowErrors(true);
    setError(null);
    if (Object.keys(teamFormErrors(state, false)).length > 0 || !state.league || !state.affiliation) return;
    setBusy(true);
    try {
      const body: TeamPatch = {
        name: state.name.trim(),
        league: state.league,
        affiliation: state.affiliation,
        region: state.region.trim() || null,
        description: state.description.trim() || null,
        requires_approval: state.requiresApproval,
      };
      const oldLogo = team.logo_path;
      if (state.logoFile) body.logo_path = await uploadLogo(team.id, await squareWebp(state.logoFile));
      else if (state.logoRemoved) body.logo_path = null;
      await update.mutateAsync(body);
      if (oldLogo && body.logo_path !== undefined && body.logo_path !== oldLogo) await removeLogo(oldLogo).catch(() => undefined);
      router.replace(`/teams/manage?id=${team.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : errorText(e));
      setBusy(false);
    }
  }

  return (
    <TaskPage
      title="팀 정보 수정"
      back={`/teams/manage?id=${team.id}`}
      backIcon="close"
      footer={
        <>
          <ButtonLink href={`/teams/manage?id=${team.id}`} variant="outline" size="lg">
            취소
          </ButtonLink>
          <Button size="lg" className="flex-1" onClick={save} busy={busy}>
            저장
          </Button>
        </>
      }
    >
      <TeamFormFields
        state={state}
        set={set}
        savedLogoPath={team.logo_path}
        showJersey={false}
        showErrors={showErrors}
        approvalNote={team.pending_count ? `승인 대기 ${team.pending_count}명` : undefined}
        placeSlot={<HomePlace team={team} />}
      />
      {state.league !== team.league ? (
        <p className="flex items-center gap-1.5 rounded-md bg-warning-subtle px-3 py-2 text-caption text-warning">
          <Info aria-hidden className="size-4" />
          리그를 바꾸면 드릴의 접촉 규칙 표시가 바뀌어요
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-body-sm text-danger">
          {error}
        </p>
      ) : null}
      <LeaveAndDelete team={team} isAdmin />
    </TaskPage>
  );
}

function Edit() {
  const id = useSearchParams().get("id");
  const team = useTeam(id);
  if (!id) return <ErrorState error={new ApiError(404, "팀을 찾을 수 없어요")} />;
  if (team.isLoading) return <Loading />;
  if (team.isError || !team.data) return <ErrorState error={team.error} onRetry={() => team.refetch()} />;
  const t = team.data;
  if (t.my_role === "admin" && t.my_status === "active") return <EditForm team={t} />;
  return (
    <TaskPage title="팀 나가기" back={`/teams/manage?id=${t.id}`}>
      <LeaveAndDelete team={t} isAdmin={false} />
    </TaskPage>
  );
}

export default function Page() {
  return (
    <Suspense>
      <Edit />
    </Suspense>
  );
}
