"use client";

import { PageHeader } from "@/components/shell/page-header";
import { ChevronRight, ClipboardCheck, LogOut, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { TeamAvatar } from "@/components/team/team-avatar";
import { Button } from "@/components/ui/button";
import { Section } from "@/components/ui/page";
import { Segmented } from "@/components/ui/segmented";
import { useIsAdmin } from "@/lib/admin";
import { useAuth } from "@/lib/auth";
import { useMyProfile } from "@/lib/me";
import { HAND_LABEL, LEVEL_LABEL, teamMeta } from "@/lib/teams";
import { useTheme, type ThemeChoice } from "@/lib/theme";

export default function SettingsPage() {
  const me = useMyProfile();
  const { signOut } = useAuth();
  const router = useRouter();
  const [theme, setTheme] = useTheme();
  const admin = useIsAdmin();
  const p = me.data?.profile;
  const teams = me.data?.teams ?? [];

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="내 정보" />

      {p ? (
        <Link
          href="/onboarding/profile"
          className="flex items-center gap-3 rounded-lg border border-border bg-card p-4 shadow-card focus-visible:outline-2 focus-visible:outline-ring"
        >
          <span aria-hidden className="flex size-12 items-center justify-center rounded-full bg-secondary font-display text-[18px] font-bold">
            {p.default_jersey ?? Array.from(p.name)[0]}
          </span>
          <span className="flex-1">
            <span className="block text-m-title-3">
              {p.name} {p.default_jersey ? <span className="text-muted-foreground">#{p.default_jersey}</span> : null}
            </span>
            <span className="block text-caption text-muted-foreground">
              {[p.player_role === "goalie" ? "골리" : "필드", p.dominant_hand ? HAND_LABEL[p.dominant_hand] : null, LEVEL_LABEL[p.experience]]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </span>
          <span className="text-label text-info">프로필 수정</span>
        </Link>
      ) : null}

      <Section title="내 팀" aside={`${teams.length}개`}>
        {teams.length === 0 ? <p className="text-body-sm text-muted-foreground">아직 속한 팀이 없어요.</p> : null}
        <ul className="flex flex-col divide-y divide-border">
          {teams.map((t) => (
            <li key={t.team_id}>
              <Link href={`/teams/manage?id=${t.team_id}`} className="flex items-center gap-3 py-2.5">
                <TeamAvatar name={t.name} logoPath={t.logo_path} size="md" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] leading-[22px] font-semibold">{t.name}</span>
                  <span className="block text-caption text-muted-foreground">{teamMeta(t)}</span>
                </span>
                <span
                  className={
                    "rounded-sm px-1.5 py-0.5 text-[11px] leading-[14px] font-bold " +
                    (t.status === "pending"
                      ? "bg-warning-subtle text-warning"
                      : t.role === "admin"
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted text-muted-foreground")
                  }
                >
                  {t.status === "pending" ? "승인 대기" : t.role === "admin" ? "운영진" : "팀원"}
                </span>
                <ChevronRight aria-hidden className="size-5 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/onboarding/team?from=settings"
            className="inline-flex h-11 items-center gap-1.5 rounded-md border border-input bg-card px-4 text-[14px] font-semibold"
          >
            초대 코드로 참여
          </Link>
          <Link
            href="/teams/new"
            className="inline-flex h-11 items-center gap-1.5 rounded-md bg-secondary px-4 text-[14px] font-semibold text-secondary-foreground"
          >
            <Plus aria-hidden className="size-4" />새 팀 만들기
          </Link>
        </div>
      </Section>

      <Section title="화면">
        <Segmented<ThemeChoice>
          label="테마"
          value={theme}
          onChange={setTheme}
          options={[
            { value: "system", label: "기기 설정" },
            { value: "light", label: "밝게" },
            { value: "dark", label: "어둡게" },
          ]}
        />
      </Section>

      {admin.data?.is_admin ? (
        <Section title="관리자">
          <Link href="/admin/drills" className="flex min-h-12 items-center justify-between gap-3 rounded-md border border-border bg-card px-4">
            <span className="flex items-center gap-2 text-[15px] font-semibold">
              <ClipboardCheck aria-hidden className="size-5" />
              드릴 검수
            </span>
            <ChevronRight aria-hidden className="size-5 text-muted-foreground" />
          </Link>
        </Section>
      ) : null}

      <Button
        variant="ghost"
        className="self-start text-muted-foreground"
        onClick={async () => {
          await signOut();
          router.replace("/login");
        }}
      >
        <LogOut aria-hidden className="size-4" />
        로그아웃
      </Button>
    </div>
  );
}
