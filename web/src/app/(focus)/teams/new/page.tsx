"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { initialTeamForm, TeamFormFields, teamFormErrors, TeamPreviewCard, type TeamFormState } from "@/components/team/team-form";
import { Button } from "@/components/ui/button";
import { TaskPage } from "@/components/ui/page";
import { ApiError, call, api } from "@/lib/api/client";
import { squareWebp, uploadLogo } from "@/lib/logo";
import { useMyProfile } from "@/lib/me";
import { useTeamScope } from "@/lib/team-scope";
import { useCreateTeam } from "@/lib/teams";

function NewTeam() {
  const router = useRouter();
  const fromOnboarding = useSearchParams().get("from") === "onboarding";
  const me = useMyProfile();
  const scope = useTeamScope(me.data?.teams);
  const create = useCreateTeam();
  const [state, setState] = useState<TeamFormState>(() => initialTeamForm());
  const [showErrors, setShowErrors] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<TeamFormState>) => setState((s) => ({ ...s, ...p }));

  async function submit() {
    setShowErrors(true);
    setError(null);
    if (Object.keys(teamFormErrors(state, true)).length > 0 || !state.league || !state.affiliation) {
      // The messages sit next to each field, often above the screen: say so here and go to the first one.
      setError("빨간 글씨로 표시된 칸을 확인해 주세요");
      requestAnimationFrame(() =>
        document.querySelector('[aria-invalid="true"], [data-field-error]')?.scrollIntoView({ behavior: "smooth", block: "center" }),
      );
      return;
    }
    setBusy(true);
    try {
      const team = await create.mutateAsync({
        name: state.name.trim(),
        league: state.league,
        affiliation: state.affiliation,
        region: state.region.trim() || null,
        description: state.description.trim() || null,
        requires_approval: state.requiresApproval,
        jersey: state.jersey ? Number(state.jersey) : null,
      });
      scope.choose(team.id);
      if (state.homePlace?.kakao_place_id) {
        // The place was picked as my own; the team gets its own copy (same Kakao place, same name).
        try {
          const name = state.homePlace.name;
          const place = await call<{ id: string }>(
            api.POST("/places", { body: { query: name.length >= 2 ? name : `${name} 장소`, kakao_place_id: state.homePlace.kakao_place_id, name, team_id: team.id } }),
          );
          await call(api.PATCH("/teams/{team_id}", { params: { path: { team_id: team.id } }, body: { home_place_id: place.id } }));
        } catch {
          /* the team exists; the place can be set again from 팀 정보 수정 */
        }
      }
      let logoFailed = false;
      if (state.logoFile) {
        try {
          const path = await uploadLogo(team.id, await squareWebp(state.logoFile));
          await call(api.PATCH("/teams/{team_id}", { params: { path: { team_id: team.id } }, body: { logo_path: path } }));
        } catch {
          logoFailed = true; // the team exists; the logo can be added again from 팀 정보 수정
        }
      }
      router.replace(`/teams/manage?id=${team.id}${logoFailed ? "&logo=failed" : ""}&created=1`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "팀을 만들지 못했어요");
      setBusy(false);
    }
  }

  return (
    <TaskPage
      title="팀 만들기"
      back={fromOnboarding ? "/onboarding/team" : "/settings"}
      backIcon="close"
      footer={
        <Button size="lg" className="flex-1" onClick={submit} busy={busy}>
          팀 만들기
        </Button>
      }
    >
      <TeamFormFields state={state} set={set} showJersey showErrors={showErrors} homePlace />
      <TeamPreviewCard state={state} />
      {error ? (
        <p role="alert" className="text-body-sm text-danger">
          {error}
        </p>
      ) : null}
    </TaskPage>
  );
}

export default function NewTeamPage() {
  return (
    <Suspense>
      <NewTeam />
    </Suspense>
  );
}
