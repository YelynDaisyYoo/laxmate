"use client";

import { Check } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useRef, useState } from "react";
import { Stepper } from "@/components/training/stepper";
import { Button, Spinner } from "@/components/ui/button";
import { TaskPage } from "@/components/ui/page";
import { Segmented } from "@/components/ui/segmented";
import { ErrorState, Loading } from "@/components/ui/states";
import { Switch } from "@/components/ui/switch";
import type { Area, Conditions, DrillCard, MyTeam, Profile } from "@/lib/api/types";
import { AREA_LABEL, shortName, useDrills } from "@/lib/drills";
import { useMyProfile } from "@/lib/me";
import { useGenerate } from "@/lib/sessions";
import { useTeam } from "@/lib/teams";
import { useTeamScope } from "@/lib/team-scope";
import { itemKey, toDraftItems, writeDraft } from "@/lib/training-draft";
import { dayKey } from "@/lib/dates";

const FOCUS: Area[] = ["fundamentals", "offense", "defense", "clear", "ride", "goalie", "game", "agility", "draw_faceoff"];
type Contact = "none" | "limited" | "full";
// Sixes rules: women's games allow limited contact, mixed sessions none (the server applies the same).
const RULE_MAX: Record<Conditions["gender_mode"], Contact> = { men: "full", women: "limited", mixed: "none" };
const RANK: Record<Contact, number> = { none: 0, limited: 1, full: 2 };

type Form = {
  teamId: string | null;
  players: number;
  minutes: number;
  goals: number;
  balls: number;
  goalie: boolean;
  space: Conditions["space"];
  experience: Conditions["experience"];
  focus: Area[];
  contact: Contact;
  weakHand: boolean;
};

function initial(team: MyTeam | null, members: number | undefined, p: Profile | null | undefined): Form {
  const players = team ? Math.min(30, Math.max(2, members ?? 10)) : 1;
  return {
    teamId: team?.team_id ?? null,
    players,
    minutes: team ? 90 : 45,
    goals: team ? 2 : 1,
    balls: team ? Math.max(10, players * 2) : 5,
    goalie: !!team,
    space: team ? "full" : "small",
    experience: p?.experience ?? "beginner",
    focus: [],
    contact: "limited",
    weakHand: false,
  };
}

function defaultTitle(focus: Area[]) {
  const k = dayKey(new Date());
  const date = `${Number(k.slice(5, 7))}월 ${Number(k.slice(8))}일`;
  return focus.length ? `${focus.map((a) => AREA_LABEL[a]).join("·")} 집중` : `${date} 훈련`;
}

function GenerateProgress({ c, onCancel }: { c: Conditions; onCancel: () => void }) {
  const who = c.session_type === "team" ? `${c.player_count}명` : "개인";
  return (
    <TaskPage title="훈련 만드는 중" back="/training" backIcon="close">
      <section className="flex flex-col gap-4 rounded-lg border border-border bg-card p-5 shadow-card" aria-live="polite">
        <ol className="flex flex-col gap-3 text-body-sm">
          <li className="flex items-center gap-2">
            <span className="flex size-6 items-center justify-center rounded-full bg-primary text-primary-foreground">
              <Check aria-hidden className="size-4" />
            </span>
            조건 확인 · {who}, {c.total_minutes}분, 골대 {c.goals_available}
          </li>
          <li className="flex items-center gap-2 font-semibold">
            <span className="flex size-6 items-center justify-center">
              <Spinner label="구성하는 중" />
            </span>
            조건에 맞는 드릴을 고르고 순서를 맞추는 중
          </li>
        </ol>
        <p className="text-caption text-muted-foreground">보통 10초 안에 끝나요. AI가 늦으면 규칙으로 바로 구성해요.</p>
      </section>
      <div aria-hidden className="flex flex-col gap-2">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-16 animate-pulse rounded-md bg-muted" />
        ))}
      </div>
      <Button variant="outline" onClick={onCancel}>
        취소
      </Button>
    </TaskPage>
  );
}

function NewForm({
  team,
  profile,
  members,
  withDrill,
}: {
  team: MyTeam | null;
  profile: Profile | null | undefined;
  members: number | undefined;
  /** a drill picked from its detail page ("훈련에 넣기") that goes into the new training */
  withDrill?: DrillCard;
}) {
  const router = useRouter();
  const [f, setF] = useState<Form>(() => initial(team, members, profile));
  const gen = useGenerate();
  const run = useRef(0);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }));

  const isTeam = !!team;
  const gender: Conditions["gender_mode"] = team ? team.league : (profile?.gender ?? "mixed");
  const ruleMax = RULE_MAX[gender];
  const hand = isTeam ? "right" : (profile?.dominant_hand ?? "right");
  const weakLabel = hand === "right" ? "왼손" : "오른손";

  const conditions: Conditions = {
    gender_mode: gender,
    session_type: isTeam ? "team" : "individual",
    player_count: isTeam ? f.players : 1,
    total_minutes: f.minutes,
    goals_available: f.goals,
    balls_available: f.balls,
    space: f.space,
    has_goalie: f.goalie,
    experience: f.experience,
    target_skills: [],
    format: "sixes",
    focus_areas: f.focus,
    max_contact: RANK[f.contact] > RANK[ruleMax] ? ruleMax : f.contact,
    include_weak_hand: f.weakHand,
    dominant_hand: hand,
  };

  const submit = () => {
    const mine = ++run.current;
    gen.mutate(
      { conditions },
      {
        onSuccess: (out) => {
          if (mine !== run.current) return; // cancelled
          writeDraft({
            sessionId: null,
            title: defaultTitle(f.focus),
            savedTitle: null,
            teamId: team?.team_id ?? null,
            teamName: team?.name ?? null,
            conditions,
            generatedBy: out.generated_by,
            llmFellBack: out.generated_by === "rule",
            items: withDrill && !out.items.some((i) => i.drill_id === withDrill.id)
              ? [
                  ...toDraftItems(out.items),
                  { key: itemKey(), drill_id: withDrill.id, phase: "main", minutes: withDrill.default_minutes, coaching_point: null, is_locked: true, source: "picked" },
                ]
              : toDraftItems(out.items),
            dirty: true,
          });
          router.replace("/training/build");
        },
      },
    );
  };

  if (gen.isPending)
    return (
      <GenerateProgress
        c={conditions}
        onCancel={() => {
          run.current += 1;
          gen.reset();
        }}
      />
    );

  const toggleFocus = (a: Area) =>
    set("focus", f.focus.includes(a) ? f.focus.filter((x) => x !== a) : f.focus.length >= 2 ? [f.focus[1]!, a] : [...f.focus, a]);

  return (
    <TaskPage
      title="새 훈련"
      step={isTeam ? `${team.name} · 팀 훈련` : "개인 훈련"}
      back="/training"
      backIcon="close"
      footer={
        <Button size="lg" className="flex-1" onClick={submit}>
          훈련 만들기
        </Button>
      }
    >
      {gen.isError ? <ErrorState error={gen.error} /> : null}
      {withDrill ? (
        <p role="status" className="rounded-md bg-secondary px-3 py-2.5 text-body-sm text-secondary-foreground">
          <strong>{shortName(withDrill.name)}</strong> 드릴을 확정해서 메인에 넣어 훈련을 만들어요.
        </p>
      ) : null}

      <section className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4 shadow-card" aria-label="인원과 장비">
        {isTeam ? <Stepper label="인원" value={f.players} unit="명" min={2} max={30} onChange={(v) => set("players", v)} /> : null}
        <Stepper label="시간" value={f.minutes} unit="분" min={15} max={180} step={5} onChange={(v) => set("minutes", v)} />
        <Stepper label="골대" value={f.goals} unit="개" min={0} max={10} onChange={(v) => set("goals", v)} />
        <Stepper label="공" value={f.balls} unit="개" min={0} max={200} step={isTeam ? 5 : 1} onChange={(v) => set("balls", v)} />
        <Switch label="골리 참여" description="골리가 필요한 드릴은 골리가 있을 때만 넣어요" checked={f.goalie} onChange={(v) => set("goalie", v)} />
      </section>

      <Segmented
        label="공간"
        value={f.space}
        onChange={(v) => set("space", v)}
        options={[
          { value: "small", label: "좁은 공간" },
          { value: "half", label: "절반 코트" },
          { value: "full", label: "전체 코트" },
        ]}
      />

      <div className="flex flex-col gap-1.5">
        <span className="text-label">집중 영역 (최대 2개)</span>
        <div role="group" aria-label="집중 영역" className="flex flex-wrap gap-2">
          {FOCUS.map((a) => {
            const on = f.focus.includes(a);
            return (
              <button
                key={a}
                type="button"
                aria-pressed={on}
                onClick={() => toggleFocus(a)}
                className={
                  "h-11 rounded-full border px-4 text-[14px] leading-5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring " +
                  (on ? "border-primary bg-primary font-bold text-primary-foreground" : "border-input bg-card font-semibold")
                }
              >
                {AREA_LABEL[a]}
              </button>
            );
          })}
        </div>
        <p className="text-caption text-muted-foreground">고르지 않으면 영역을 고르게 섞어요. 세 번째를 고르면 가장 먼저 고른 것이 빠져요.</p>
      </div>

      <div className="flex flex-col gap-1.5">
        <Segmented
          label="접촉 수준"
          value={RANK[f.contact] > RANK[ruleMax] ? ruleMax : f.contact}
          onChange={(v) => set("contact", v)}
          options={(["none", "limited", "full"] as const)
            .filter((c) => RANK[c] <= RANK[ruleMax])
            .map((c) => ({ value: c, label: { none: "낮음", limited: "중간", full: "높음" }[c] }))}
        />
        {ruleMax !== "full" ? (
          <p className="text-caption text-muted-foreground">
            {gender === "women" ? "여자 식시즈 규칙에 맞춰 중간 접촉까지만 넣어요." : "혼성 훈련은 접촉 없는 드릴만 넣어요."}
          </p>
        ) : null}
      </div>

      <Segmented
        label={isTeam ? "팀 수준" : "내 수준"}
        value={f.experience}
        onChange={(v) => set("experience", v)}
        options={[
          { value: "novice", label: "입문" },
            { value: "beginner", label: "초급" },
          { value: "intermediate", label: "중급" },
          { value: "advanced", label: "상급" },
        ]}
      />

      <Switch
        label={`약한 손(${weakLabel}) 드릴 포함`}
        description={isTeam ? "오른손잡이 기준으로 왼손 변형 드릴을 하나 이상 넣어요" : `${weakLabel} 변형 드릴을 하나 이상 넣어요`}
        checked={f.weakHand}
        onChange={(v) => set("weakHand", v)}
      />
    </TaskPage>
  );
}

function Page() {
  const withId = useSearchParams().get("with");
  const drills = useDrills();
  const withDrill = withId ? drills.data?.find((d) => d.id === withId) : undefined;
  const me = useMyProfile();
  const scope = useTeamScope(me.data?.teams);
  const teamId = scope.current?.team_id ?? null;
  const team = useTeam(teamId);
  if (me.isPending || (teamId && team.isPending))
    return (
      <TaskPage title="새 훈련" back="/training" backIcon="close">
        <Loading />
      </TaskPage>
    );
  return (
    <NewForm
      key={teamId ?? "personal"}
      team={scope.current}
      profile={me.data?.profile}
      members={team.data?.member_count}
      withDrill={withDrill}
    />
  );
}

export default function NewTrainingPage() {
  return (
    <Suspense>
      <Page />
    </Suspense>
  );
}
