"use client";

import { Copy, MoreVertical, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { TeamAvatar } from "@/components/team/team-avatar";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { Section, TaskPage } from "@/components/ui/page";
import { ShareSheet } from "@/components/ui/share-sheet";
import { kakaoShareAvailable, type ShareContent, shareToKakao } from "@/lib/kakao-share";
import { Sheet } from "@/components/ui/sheet";
import { ErrorState, Loading } from "@/components/ui/states";
import { Switch } from "@/components/ui/switch";
import { ApiError } from "@/lib/api/client";
import type { Member, Team } from "@/lib/api/types";
import { useMyProfile } from "@/lib/me";
import {
  inviteLink,
  memberMeta,
  teamMeta,
  useInvite,
  useMembers,
  useReissueInvite,
  useRemoveMember,
  useTeam,
  useUpdateMember,
  useUpdateTeam,
} from "@/lib/teams";

const SHOWN = 4;
const md = (iso: string) => {
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()}`;
};

function errorText(e: unknown) {
  return e instanceof ApiError ? e.message : "처리하지 못했어요";
}

function InviteSection({ team }: { team: Team }) {
  const invite = useInvite(team.id, true);
  const reissue = useReissueInvite(team.id);
  const [note, setNote] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [sharing, setSharing] = useState(false);

  if (invite.isLoading) return <Loading />;
  const inv = invite.data;

  async function copy() {
    if (!inv) return;
    await navigator.clipboard.writeText(inviteLink(inv.token));
    setNote("초대 링크를 복사했어요");
  }
  function share() {
    setSharing(true);
  }
  const inviteContent = (i: NonNullable<typeof inv>): ShareContent => ({
    title: `${team.name}에 함께해요`,
    description: `LaxMate 팀 초대 · 초대 코드 ${i.code}`,
    url: inviteLink(i.token),
    button: "팀 참여하기",
  });

  return (
    <section aria-label="초대 코드" className="flex flex-col gap-3 rounded-[20px] bg-[#14213D] p-4 text-white dark:border dark:border-[#2A3B5E] dark:bg-[#1C2C4F]">
      <div className="flex items-start justify-between gap-2">
        <p className="pt-1 text-[13px] leading-[18px] text-[#B8DDF2]">
          초대 코드{inv ? ` · ${md(inv.expires_at)}까지 · ${inv.max_uses}회 중 ${inv.used_count}회 사용` : ""}
        </p>
        <button
          type="button"
          onClick={() => (inv ? setConfirm(true) : reissue.mutate())}
          disabled={reissue.isPending}
          className="flex h-11 shrink-0 items-center gap-1 rounded-md border border-[#6A80AA] px-3 text-[13px] font-semibold focus-visible:outline-2 focus-visible:outline-white"
        >
          <RefreshCw aria-hidden className="size-3.5" />
          새로 발급
        </button>
      </div>
      {inv ? (
        <p className="font-display text-[32px] leading-9 font-bold tracking-[0.12em] tabular" aria-label={`초대 코드 ${inv.code.split("").join(" ")}`}>
          {inv.code}
        </p>
      ) : (
        <p className="text-body-sm text-[#B8DDF2]">쓸 수 있는 초대 코드가 없어요. 새로 발급해 주세요.</p>
      )}
      {inv ? (
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              if (!kakaoShareAvailable()) return share();
              shareToKakao(inviteContent(inv)).catch(share);
            }}
            className="flex h-12 flex-1 items-center justify-center rounded-md bg-[#FEE500] text-[15px] font-bold text-[#191919] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            카카오톡으로 초대
          </button>
          <button
            type="button"
            onClick={copy}
            className="flex h-12 flex-1 items-center justify-center gap-1.5 rounded-md border border-[#6A80AA] text-[15px] font-semibold focus-visible:outline-2 focus-visible:outline-white"
          >
            <Copy aria-hidden className="size-4" />
            링크 복사
          </button>
        </div>
      ) : null}
      {note ? (
        <p role="status" className="text-caption text-[#B8DDF2]">
          {note}
        </p>
      ) : null}
      {reissue.isError ? (
        <p role="alert" className="text-caption text-[#FF8A9B]">
          {errorText(reissue.error)}
        </p>
      ) : null}
      <Sheet open={confirm} onClose={() => setConfirm(false)} title="초대 코드를 새로 발급할까요?">
        <p className="text-body-sm text-muted-foreground">지금 코드와 링크는 바로 쓸 수 없게 돼요. 이미 보낸 초대가 있다면 새 코드를 다시 보내 주세요.</p>
        <Button
          size="lg"
          busy={reissue.isPending}
          onClick={async () => {
            await reissue.mutateAsync();
            setConfirm(false);
            setNote("새 초대 코드를 발급했어요");
          }}
        >
          새로 발급
        </Button>
      </Sheet>
      {inv && sharing ? <ShareSheet open onClose={() => setSharing(false)} content={inviteContent(inv)} /> : null}
    </section>
  );
}

function MemberSheet({
  team,
  member,
  isMe,
  isAdmin,
  onClose,
}: {
  team: Team;
  member: Member;
  isMe: boolean;
  isAdmin: boolean;
  onClose: () => void;
}) {
  const update = useUpdateMember(team.id);
  const remove = useRemoveMember(team.id);
  const [jersey, setJersey] = useState(member.jersey ? String(member.jersey) : "");
  const [title, setTitle] = useState(member.title ?? "");
  const [confirmRemove, setConfirmRemove] = useState(false);
  const error = update.error ?? remove.error;

  async function save() {
    const body: { jersey?: number | null; title?: string | null } = { jersey: jersey ? Number(jersey) : null };
    if (isAdmin) body.title = title.trim() || null;
    await update.mutateAsync({ userId: member.user_id, body });
    onClose();
  }

  return (
    <Sheet open onClose={onClose} title={member.display_name}>
      <TextField
        label="등번호"
        placeholder="1–99"
        inputMode="numeric"
        maxLength={2}
        value={jersey}
        onChange={(e) => setJersey(e.target.value.replace(/\D/g, ""))}
      />
      {isAdmin ? (
        <TextField label="직함 (선택)" placeholder="주장, 부주장" maxLength={10} value={title} onChange={(e) => setTitle(e.target.value)} />
      ) : null}
      <Button size="lg" onClick={save} busy={update.isPending}>
        저장
      </Button>
      {isAdmin && !isMe ? (
        <Button
          variant="outline"
          busy={update.isPending}
          onClick={async () => {
            await update.mutateAsync({ userId: member.user_id, body: { role: member.role === "admin" ? "member" : "admin" } });
            onClose();
          }}
        >
          {member.role === "admin" ? "팀원으로 바꾸기" : "운영진으로 지정"}
        </Button>
      ) : null}
      {isAdmin && !isMe ? (
        confirmRemove ? (
          <Button
            variant="destructive"
            busy={remove.isPending}
            onClick={async () => {
              await remove.mutateAsync(member.user_id);
              onClose();
            }}
          >
            {member.display_name}님을 팀에서 내보내기
          </Button>
        ) : (
          <Button variant="ghost" className="text-danger" onClick={() => setConfirmRemove(true)}>
            팀에서 내보내기
          </Button>
        )
      ) : null}
      {error ? (
        <p role="alert" className="text-caption text-danger">
          {errorText(error)}
        </p>
      ) : null}
    </Sheet>
  );
}

function PendingSection({ team, pending }: { team: Team; pending: Member[] }) {
  const update = useUpdateMember(team.id);
  const remove = useRemoveMember(team.id);
  if (pending.length === 0) return null;
  return (
    <Section title={`승인 대기 ${pending.length}명`}>
      <ul className="flex flex-col divide-y divide-border">
        {pending.map((m) => (
          <li key={m.user_id} className="flex items-center gap-3 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="text-[15px] leading-[22px] font-semibold">{m.display_name}</p>
              <p className="text-caption text-muted-foreground">
                {memberMeta(m)} · {md(m.joined_at)} 요청
              </p>
            </div>
            <Button variant="ghost" onClick={() => remove.mutate(m.user_id)} aria-label={`${m.display_name} 거절`}>
              거절
            </Button>
            <Button onClick={() => update.mutate({ userId: m.user_id, body: { status: "active" } })} aria-label={`${m.display_name} 승인`}>
              승인
            </Button>
          </li>
        ))}
      </ul>
      {update.isError || remove.isError ? (
        <p role="alert" className="text-caption text-danger">
          {errorText(update.error ?? remove.error)}
        </p>
      ) : null}
    </Section>
  );
}

function Manage({ id }: { id: string }) {
  const params = useSearchParams();
  const me = useMyProfile();
  const team = useTeam(id);
  const members = useMembers(id);
  const updateTeam = useUpdateTeam(id);
  const [selected, setSelected] = useState<Member | null>(null);
  const [showAll, setShowAll] = useState(false);
  // "12/10 가입" for people who joined in the last two weeks, counted from when the page opened.
  const [shownAt] = useState(() => Date.now());

  if (team.isLoading || members.isLoading) return <Loading />;
  if (team.isError) return <ErrorState error={team.error} onRetry={() => team.refetch()} />;
  if (!team.data) return null;
  const t = team.data;
  if (t.my_status === "pending") return <PendingRequest team={t} />;
  const isAdmin = t.my_role === "admin" && t.my_status === "active";
  const all = members.data ?? [];
  const active = all.filter((m) => m.status === "active");
  const pending = all.filter((m) => m.status === "pending");
  const admins = active.filter((m) => m.role === "admin").length;
  const myId = me.data?.id;

  return (
    <>
      {params.get("created") ? (
        <p role="status" className="rounded-md bg-secondary px-4 py-3 text-body-sm">
          팀을 만들었어요. 초대 코드를 팀원에게 보내 주세요.
        </p>
      ) : null}
      {params.get("logo") === "failed" ? (
        <p role="alert" className="rounded-md bg-warning-subtle px-4 py-3 text-body-sm">
          로고를 올리지 못했어요. 팀 정보 수정에서 다시 올려 주세요.
        </p>
      ) : null}

      <section className="flex items-start gap-3.5 rounded-lg border border-border bg-card p-4">
        <TeamAvatar name={t.name} logoPath={t.logo_path} size="md" shape="square" />
        <div className="min-w-0 flex-1">
          <p className="text-[17px] leading-6 font-bold">{t.name}</p>
          <p className="text-[12px] leading-4 text-muted-foreground">{teamMeta(t)}</p>
          {t.description ? <p className="mt-1 text-[14px] leading-5">{t.description}</p> : null}
        </div>
        {isAdmin ? (
          <Link href={`/teams/edit?id=${t.id}`} className="flex min-h-11 items-center px-1 text-[14px] font-semibold text-info underline underline-offset-2">
            수정
          </Link>
        ) : null}
      </section>

      {isAdmin ? <InviteSection team={t} /> : null}

      {isAdmin ? (
        <div className="rounded-lg border border-border bg-card px-4 py-2 shadow-card">
          <Switch
            label="가입 승인 후 참여"
            description={t.requires_approval ? "초대 코드로 들어온 사람은 승인 대기로 들어와요" : "초대 코드만 있으면 바로 들어와요"}
            checked={t.requires_approval}
            disabled={updateTeam.isPending}
            onChange={(v) => updateTeam.mutate({ requires_approval: v })}
          />
        </div>
      ) : null}

      {isAdmin ? <PendingSection team={t} pending={pending} /> : null}

      <section aria-label="팀원" className="flex flex-col gap-2.5">
        <div className="flex items-baseline justify-between">
          <h2 className="text-[17px] leading-6 font-bold">팀원 {active.length}명</h2>
          <span className="text-[13px] text-muted-foreground">
            운영진 {admins} · 팀원 {active.length - admins}
          </span>
        </div>
        {members.isError ? <ErrorState error={members.error} onRetry={() => members.refetch()} /> : null}
        <div className="rounded-lg border border-border bg-card px-4">
          <ul className="flex flex-col divide-y divide-border">
            {(showAll ? active : active.slice(0, SHOWN)).map((m) => {
              const isMe = m.user_id === myId;
              const canManage = isAdmin || isMe;
              const recent = new Date(m.joined_at).getTime() > shownAt - 14 * 86_400_000;
              return (
                <li key={m.user_id} className="flex items-center gap-3 py-2.5">
                  <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-full bg-secondary font-display text-[15px] font-bold tabular">
                    {m.jersey ?? "–"}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[16px] leading-[22px] font-semibold">
                      {m.name} {m.jersey ? <span className="font-normal text-muted-foreground">#{m.jersey}</span> : null}
                      {isMe ? <span className="font-normal text-muted-foreground"> (나)</span> : null}
                    </p>
                    <p className="truncate text-[12px] leading-4 text-muted-foreground">
                      {[memberMeta(m), recent ? `${md(m.joined_at)} 가입` : null].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  <span
                    className={
                      "shrink-0 rounded-sm px-2 py-1 text-[12px] leading-4 font-bold " +
                      (m.role === "admin" ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")
                    }
                  >
                    {m.role === "admin" ? "운영진" : "팀원"}
                  </span>
                  {canManage ? (
                    <button
                      type="button"
                      onClick={() => setSelected(m)}
                      aria-label={`${m.display_name} 관리`}
                      className="-mr-2 flex size-11 shrink-0 items-center justify-center rounded-md hover:bg-muted"
                    >
                      <MoreVertical aria-hidden className="size-5" />
                    </button>
                  ) : null}
                </li>
              );
            })}
          </ul>
          {!showAll && active.length > SHOWN ? (
            <button type="button" onClick={() => setShowAll(true)} className="flex min-h-11 w-full items-center border-t border-border text-[14px] font-semibold text-info underline underline-offset-2">
              팀원 {active.length - SHOWN}명 더 보기
            </button>
          ) : null}
        </div>
      </section>

      {!isAdmin ? (
        <Link href={`/teams/edit?id=${t.id}`} className="self-start text-body-sm text-muted-foreground underline">
          팀 나가기
        </Link>
      ) : null}

      {selected ? (
        <MemberSheet
          key={selected.user_id}
          team={t}
          member={selected}
          isMe={selected.user_id === myId}
          isAdmin={isAdmin}
          onClose={() => setSelected(null)}
        />
      ) : null}
    </>
  );
}

/** I asked to join and wait for an admin. */
function PendingRequest({ team }: { team: Team }) {
  const me = useMyProfile();
  const remove = useRemoveMember(team.id);
  const router = useRouter();
  return (
    <>
      <section className="flex items-start gap-3 rounded-lg border border-border bg-card p-4 shadow-card">
        <TeamAvatar name={team.name} logoPath={team.logo_path} size="lg" />
        <div className="min-w-0 flex-1">
          <p className="text-m-title-3">{team.name}</p>
          <p className="text-caption text-muted-foreground">{teamMeta(team)}</p>
        </div>
      </section>
      <div role="status" className="flex flex-col gap-2 rounded-lg bg-warning-subtle p-4">
        <p className="text-[15px] leading-5 font-semibold">가입 승인을 기다리고 있어요</p>
        <p className="text-body-sm text-muted-foreground">운영진이 승인하면 이 팀의 일정과 훈련을 볼 수 있어요.</p>
      </div>
      <Button
        variant="outline"
        busy={remove.isPending}
        onClick={async () => {
          if (!me.data) return;
          await remove.mutateAsync(me.data.id);
          router.replace("/settings");
        }}
      >
        가입 요청 취소
      </Button>
      {remove.isError ? (
        <p role="alert" className="text-caption text-danger">
          {errorText(remove.error)}
        </p>
      ) : null}
    </>
  );
}

function ManagePage() {
  const id = useSearchParams().get("id");
  return (
    <TaskPage title="팀 관리" back="/settings">
      {id ? <Manage id={id} /> : <ErrorState error={new ApiError(404, "팀을 찾을 수 없어요")} />}
    </TaskPage>
  );
}

export default function Page() {
  return (
    <Suspense>
      <ManagePage />
    </Suspense>
  );
}
