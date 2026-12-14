"use client";

import { Check, ImagePlus } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { Section } from "@/components/ui/page";
import { Segmented } from "@/components/ui/segmented";
import { Switch } from "@/components/ui/switch";
import { TextArea } from "@/components/ui/textarea";
import type { Team } from "@/lib/api/types";
import { checkLogoFile, LOGO_TYPES } from "@/lib/logo";
import { teamMeta } from "@/lib/teams";
import { TeamAvatar } from "./team-avatar";

type League = "women" | "men";
type Affiliation = "school" | "club";

export type TeamFormState = {
  name: string;
  league: League | null;
  affiliation: Affiliation | null;
  region: string;
  description: string;
  requiresApproval: boolean;
  jersey: string;
  /** a new logo picked in this form */
  logoFile: File | null;
  /** true when the saved logo should be removed */
  logoRemoved: boolean;
};

export function initialTeamForm(team?: Team | null): TeamFormState {
  return {
    name: team?.name ?? "",
    league: team?.league ?? null,
    affiliation: team?.affiliation ?? null,
    region: team?.region ?? "",
    description: team?.description ?? "",
    requiresApproval: team?.requires_approval ?? false,
    jersey: "",
    logoFile: null,
    logoRemoved: false,
  };
}

export function teamFormErrors(f: TeamFormState, needJersey: boolean): Record<string, string> {
  const e: Record<string, string> = {};
  if (!f.name.trim()) e.name = "팀 이름을 적어 주세요";
  if (!f.league) e.league = "리그를 골라 주세요";
  if (!f.affiliation) e.affiliation = "소속을 골라 주세요";
  if (needJersey && f.jersey !== "") {
    const n = Number(f.jersey);
    if (!Number.isInteger(n) || n < 1 || n > 99) e.jersey = "1부터 99까지 적을 수 있어요";
  }
  return e;
}

/** A blob: URL for a picked file, released when the file changes or the component goes away. */
function useObjectUrl(file: File | null): string | null {
  const url = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => (url ? URL.revokeObjectURL(url) : undefined), [url]);
  return url;
}

const RULES = ["PNG · JPG · WebP, 2MB 이하", "정사각형 권장, 최소 256×256", "가운데를 기준으로 원 모양으로 잘려요", "SVG · GIF · HEIC는 올릴 수 없어요"];

function LogoSection({
  name,
  savedPath,
  state,
  set,
}: {
  name: string;
  savedPath: string | null;
  state: TeamFormState;
  set: (p: Partial<TeamFormState>) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const preview = useObjectUrl(state.logoFile);

  const shownPath = state.logoRemoved ? null : savedPath;
  const hasLogo = !!preview || !!shownPath;
  const label = name.trim() || "팀";

  return (
    <Section title="팀 로고" aside="선택">
      <div className="flex items-center gap-4">
        <TeamAvatar name={label} logoPath={shownPath} previewUrl={preview} size="xl" />
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => input.current?.click()}>
              <ImagePlus aria-hidden className="size-4" />
              {hasLogo ? "사진 바꾸기" : "사진 선택"}
            </Button>
            {hasLogo ? (
              <Button variant="ghost" onClick={() => set({ logoFile: null, logoRemoved: !!savedPath })}>
                삭제
              </Button>
            ) : null}
          </div>
          {hasLogo ? null : <p className="text-caption text-muted-foreground">없으면 팀 이름 첫 글자로 보여요</p>}
          <div className="flex items-center gap-2" aria-label="크기별 미리보기">
            <TeamAvatar name={label} logoPath={shownPath} previewUrl={preview} size="lg" />
            <TeamAvatar name={label} logoPath={shownPath} previewUrl={preview} size="md" />
            <TeamAvatar name={label} logoPath={shownPath} previewUrl={preview} size="sm" />
          </div>
        </div>
      </div>
      <input
        ref={input}
        type="file"
        accept={LOGO_TYPES.join(",")}
        className="sr-only"
        aria-label="팀 로고 사진 선택"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          const problem = checkLogoFile(file);
          setError(problem);
          if (!problem) set({ logoFile: file, logoRemoved: false });
        }}
      />
      {error ? (
        <p role="alert" className="text-caption text-danger">
          {error}
        </p>
      ) : null}
      <ul className="flex flex-col gap-1">
        {RULES.map((r) => (
          <li key={r} className="flex items-center gap-1.5 text-caption text-muted-foreground">
            <Check aria-hidden className="size-3.5" />
            {r}
          </li>
        ))}
      </ul>
    </Section>
  );
}

export function TeamFormFields({
  state,
  set,
  savedLogoPath = null,
  showJersey,
  showErrors,
  approvalNote,
  extra,
}: {
  state: TeamFormState;
  set: (p: Partial<TeamFormState>) => void;
  savedLogoPath?: string | null;
  showJersey: boolean;
  showErrors: boolean;
  approvalNote?: string;
  extra?: ReactNode;
}) {
  const errors = showErrors ? teamFormErrors(state, showJersey) : {};
  return (
    <>
      <LogoSection name={state.name} savedPath={savedLogoPath} state={state} set={set} />
      <Section title="기본 정보">
        <TextField
          label="팀 이름"
          placeholder="팀원에게 보일 이름"
          maxLength={40}
          value={state.name}
          onChange={(e) => set({ name: e.target.value })}
          error={errors.name}
        />
        <div className="grid grid-cols-2 gap-3">
          <Segmented<League>
            label="리그"
            value={state.league}
            onChange={(league) => set({ league })}
            options={[
              { value: "women", label: "여자" },
              { value: "men", label: "남자" },
            ]}
          />
          <Segmented<Affiliation>
            label="소속"
            value={state.affiliation}
            onChange={(affiliation) => set({ affiliation })}
            options={[
              { value: "school", label: "학교" },
              { value: "club", label: "클럽" },
            ]}
          />
        </div>
        {errors.league || errors.affiliation ? (
          <p data-field-error role="alert" className="text-caption text-danger">
            {errors.league ?? errors.affiliation}
          </p>
        ) : null}
        <TextField
          label="지역 (선택)"
          placeholder="시·군·구"
          maxLength={20}
          value={state.region}
          onChange={(e) => set({ region: e.target.value })}
        />
        <TextArea
          label="팀 소개 (선택)"
          placeholder="팀을 한 줄로 소개해 주세요"
          maxLength={80}
          value={state.description}
          onChange={(e) => set({ description: e.target.value })}
        />
      </Section>
      <Section title="훈련·참여">
        {showJersey ? (
          <TextField
            label="이 팀에서 쓰는 내 등번호"
            placeholder="1–99"
            inputMode="numeric"
            maxLength={2}
            value={state.jersey}
            onChange={(e) => set({ jersey: e.target.value.replace(/\D/g, "") })}
            helper="비워 두면 프로필의 등번호를 써요."
            error={errors.jersey}
          />
        ) : null}
        <Switch
          label="가입 승인 후 참여"
          description={approvalNote ?? "켜면 초대 코드로 들어온 사람을 운영진이 승인해야 해요"}
          checked={state.requiresApproval}
          onChange={(requiresApproval) => set({ requiresApproval })}
        />
      </Section>
      {extra}
    </>
  );
}

/** "만들면 이렇게 보여요" card. */
export function TeamPreviewCard({ state }: { state: TeamFormState }) {
  const preview = useObjectUrl(state.logoFile);
  const name = state.name.trim() || "팀 이름";
  return (
    <Section title="만들면 이렇게 보여요">
      <div className="flex gap-3">
        <TeamAvatar name={name} previewUrl={preview} size="md" />
        <div className="min-w-0">
          <p className="truncate text-[15px] leading-[22px] font-semibold">{name}</p>
          <p className="text-caption text-muted-foreground">{teamMeta({ ...state, region: state.region || null }) || "리그 · 소속"}</p>
          {state.description ? <p className="mt-1 text-body-sm text-muted-foreground">{state.description}</p> : null}
        </div>
      </div>
      <p className="text-caption text-info">만들면 초대 코드가 바로 나와요</p>
    </Section>
  );
}
