"use client";

import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import { RequireSession } from "@/components/shell/guards";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { Segmented } from "@/components/ui/segmented";
import { ErrorState, Loading } from "@/components/ui/states";
import { ApiError } from "@/lib/api/client";
import type { Profile, ProfileIn } from "@/lib/api/types";
import { safeNext } from "@/lib/auth";
import { useMyProfile, useSaveProfile } from "@/lib/me";
import { validateProfile } from "@/lib/profile";

type Gender = ProfileIn["gender"];
type Level = ProfileIn["experience"];
type Role = NonNullable<ProfileIn["player_role"]>;
type Hand = NonNullable<ProfileIn["dominant_hand"]>;

function ProfileForm() {
  const me = useMyProfile();
  if (me.isLoading) return <Loading />;
  if (me.isError) return <ErrorState error={me.error} onRetry={() => me.refetch()} />;
  // Editing later starts from what is saved; the first time starts empty.
  return <ProfileFields initial={me.data?.profile ?? null} />;
}

function ProfileFields({ initial: existing }: { initial: Profile | null }) {
  const save = useSaveProfile();
  const router = useRouter();
  const next = useSearchParams().get("next");

  const [name, setName] = useState(existing?.name ?? "");
  const [jersey, setJersey] = useState(existing?.default_jersey ? String(existing.default_jersey) : "");
  const [gender, setGender] = useState<Gender | null>(existing?.gender ?? null);
  const [level, setLevel] = useState<Level | null>(existing?.experience ?? null);
  const [role, setRole] = useState<Role>(existing?.player_role ?? "field");
  const [hand, setHand] = useState<Hand | null>(existing?.dominant_hand ?? null);
  const [touched, setTouched] = useState(false);

  const errors = validateProfile(name, jersey);
  const complete = gender !== null && level !== null && Object.keys(errors).length === 0;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (!complete || !gender || !level) return;
    const saved = await save.mutateAsync({
      name: name.trim(),
      gender,
      experience: level,
      player_role: role,
      default_jersey: jersey ? Number(jersey) : null,
      dominant_hand: hand,
    });
    const hasTeam = saved.teams.length > 0;
    if (next) router.replace(safeNext(next));
    else router.replace(existing || hasTeam ? "/" : "/onboarding/team");
  }

  return (
    <form onSubmit={submit} noValidate className="flex min-h-dvh flex-col">
      <header className="flex items-center gap-1 border-b border-border bg-card py-2.5 pr-2 pl-1">
        <Link href={existing ? "/settings" : "/login"} aria-label="뒤로" className="flex size-11 items-center justify-center rounded-md">
          <ChevronLeft aria-hidden className="size-6" />
        </Link>
        <div>
          <h1 className="text-m-title-3">프로필 설정</h1>
          {existing ? null : <p className="text-caption text-muted-foreground">2 / 3 단계</p>}
        </div>
      </header>
      {existing ? null : (
        <div className="h-1 bg-muted" aria-hidden>
          <div className="h-full w-2/3 bg-primary" />
        </div>
      )}

      <main className="flex flex-1 flex-col gap-5 px-4 py-5">
        <TextField
          label="이름"
          placeholder="한글 본명"
          autoComplete="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => setTouched(true)}
          error={touched ? errors.name : null}
        />
        <TextField
          label="등번호 (선택)"
          placeholder="1–99"
          inputMode="numeric"
          maxLength={2}
          value={jersey}
          onChange={(e) => setJersey(e.target.value.replace(/\D/g, ""))}
          helper="팀마다 바꿀 수 있어요."
          error={touched ? errors.jersey : null}
        />
        <Segmented<Gender>
          label="리그"
          value={gender}
          onChange={setGender}
          options={[
            { value: "women", label: "여자" },
            { value: "men", label: "남자" },
          ]}
        />
        <Segmented<Level>
          label="실력 수준"
          look="pill"
          value={level}
          onChange={setLevel}
          options={[
            { value: "novice", label: "입문" },
            { value: "beginner", label: "초급" },
            { value: "intermediate", label: "중급" },
            { value: "advanced", label: "상급" },
          ]}
        />
        <Segmented<Role>
          label="포지션"
          value={role}
          onChange={setRole}
          options={[
            { value: "field", label: "필드" },
            { value: "goalie", label: "골리" },
          ]}
        />
        <Segmented<Hand>
          label="주로 쓰는 손 (선택)"
          value={hand}
          onChange={setHand}
          options={[
            { value: "right", label: "오른손" },
            { value: "left", label: "왼손" },
          ]}
        />
        {touched && (gender === null || level === null) ? (
          <p role="alert" className="text-caption text-danger">
            리그와 실력 수준을 골라 주세요
          </p>
        ) : null}
        {save.isError ? (
          <p role="alert" className="text-body-sm text-danger">
            {save.error instanceof ApiError ? save.error.message : "저장하지 못했어요"}
          </p>
        ) : null}
      </main>

      <div className="sticky bottom-0 border-t border-border bg-card px-4 pt-3 pb-[calc(20px+env(safe-area-inset-bottom))]">
        <Button type="submit" size="lg" className="w-full" busy={save.isPending}>
          {existing ? "저장" : "다음"}
        </Button>
      </div>
    </form>
  );
}

export default function ProfilePage() {
  return (
    <RequireSession>
      <div className="mx-auto max-w-md bg-background">
        <Suspense>
          <ProfileForm />
        </Suspense>
      </div>
    </RequireSession>
  );
}
