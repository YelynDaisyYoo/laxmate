"use client";

import { ArrowDown, ArrowUp, ArrowUpDown, Lock, LockOpen, Play, Plus, RefreshCw, Sparkles, Trash2 } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { DrillOption, DrillPicker } from "@/components/training/drill-picker";
import { Stepper } from "@/components/training/stepper";
import { Button, ButtonLink } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { TaskPage } from "@/components/ui/page";
import { Sheet } from "@/components/ui/sheet";
import { EmptyState, ErrorState, Loading } from "@/components/ui/states";
import { ApiError } from "@/lib/api/client";
import type { DrillCard } from "@/lib/api/types";
import { AREA_LABEL, CONTACT_LABEL, players, shortName, SPACE_LABEL } from "@/lib/drills";
import { useDrills } from "@/lib/drills";
import { PHASE_LABEL, type Phase, useAlternatives, useDeleteSession, useGenerate, useRebuild, useSaveSession, useSession } from "@/lib/sessions";
import {
  byPhase,
  type Draft,
  type DraftItem,
  draftProblems,
  fromSession,
  itemKey,
  moveItem,
  toDraftItems,
  toSavedItems,
  totalMinutes,
  useDraft,
  writeDraft,
} from "@/lib/training-draft";

const PHASE_DOT: Record<Phase, string> = { warmup: "bg-phase-warmup", main: "bg-phase-main", game: "bg-phase-game", cooldown: "bg-phase-cooldown" };
const SOURCE_LABEL = { picked: "직접 선택", swapped: "교체" } as const;

function sourceLabel(i: DraftItem, d: Draft) {
  if (i.source !== "generated") return SOURCE_LABEL[i.source];
  return d.generatedBy === "rule_llm" ? "AI 생성" : "자동 구성";
}

function itemMeta(i: DraftItem, drill: DrillCard | undefined) {
  if (!drill) return `${i.minutes}분`;
  return [
    `${i.minutes}분`,
    players(drill),
    drill.requires_goalie ? "골리 필요" : null,
    drill.contact_level !== "none" ? `접촉 ${CONTACT_LABEL[drill.contact_level]}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

function ItemCard({
  i,
  draft,
  drill,
  open,
  onOpen,
  editable,
  reorder,
  first,
  last,
  onMove,
  onLock,
  onSwap,
  onMinutes,
  onRemove,
}: {
  i: DraftItem;
  draft: Draft;
  drill: DrillCard | undefined;
  open: boolean;
  onOpen: () => void;
  editable: boolean;
  reorder: boolean;
  first: boolean;
  last: boolean;
  onMove: (dir: -1 | 1) => void;
  onLock: () => void;
  onSwap: () => void;
  onMinutes: () => void;
  onRemove: () => void;
}) {
  const name = drill ? shortName(drill.name) : "드릴";
  return (
    <article
      className={
        "flex flex-col gap-2 rounded-md bg-card px-3 py-2.5 shadow-card " +
        (open && editable && !reorder ? "border-2 border-primary" : "border border-border")
      }
    >
      <div className="flex items-start gap-2">
        {i.is_locked ? <Lock aria-label="확정한 드릴" className="mt-1 size-4 shrink-0 text-primary" /> : null}
        <div className="min-w-0 flex-1">
          <Link
            href={`/drills/view?id=${i.drill_id}&from=build`}
            className="block truncate text-[15px] leading-[22px] font-semibold underline-offset-2 hover:underline"
          >
            {name}
            {drill?.hand === "left" ? <span className="ml-1.5 rounded-sm bg-secondary px-1 text-[11px] text-secondary-foreground">왼손</span> : null}
          </Link>
          <p className="truncate text-caption text-muted-foreground">{itemMeta(i, drill)}</p>
          {i.coaching_point ? <p className="mt-0.5 text-caption text-foreground">“{i.coaching_point}”</p> : null}
        </div>
        {reorder ? (
          <div className="flex shrink-0 gap-1">
            <button type="button" aria-label={`${name} 위로`} disabled={first} onClick={() => onMove(-1)} className="flex size-11 items-center justify-center rounded-md border border-input disabled:opacity-30">
              <ArrowUp aria-hidden className="size-4" />
            </button>
            <button type="button" aria-label={`${name} 아래로`} disabled={last} onClick={() => onMove(1)} className="flex size-11 items-center justify-center rounded-md border border-input disabled:opacity-30">
              <ArrowDown aria-hidden className="size-4" />
            </button>
          </div>
        ) : (
          <>
            <span className="shrink-0 rounded-sm bg-muted px-1.5 py-0.5 text-[11px] leading-[14px] font-semibold text-muted-foreground">
              {sourceLabel(i, draft)}
            </span>
            {editable ? (
              <button
                type="button"
                aria-expanded={open}
                aria-label={`${name} 편집`}
                onClick={onOpen}
                className="-my-1 -mr-1 flex size-11 shrink-0 items-center justify-center rounded-md text-[13px] font-bold tabular hover:bg-muted"
              >
                {i.minutes}′
              </button>
            ) : null}
          </>
        )}
      </div>
      {open && editable && !reorder ? (
        <div className="flex flex-wrap gap-2">
          <Button variant={i.is_locked ? "primary" : "outline"} aria-pressed={i.is_locked} onClick={onLock}>
            {i.is_locked ? <Lock aria-hidden className="size-4" /> : <LockOpen aria-hidden className="size-4" />}
            {i.is_locked ? "확정됨" : "확정하기"}
          </Button>
          <Button variant="outline" onClick={onSwap}>
            <RefreshCw aria-hidden className="size-4" />
            비슷한 드릴로 교체
          </Button>
          <Button variant="outline" onClick={onMinutes} aria-label="시간 수정">
            {i.minutes}분
          </Button>
          <Button variant="ghost" onClick={onRemove} aria-label={`${name} 빼기`}>
            <Trash2 aria-hidden className="size-4" />
            빼기
          </Button>
        </div>
      ) : null}
    </article>
  );
}

function Builder({ draft, canEdit, savedId }: { draft: Draft; canEdit: boolean; savedId: string | null }) {
  const router = useRouter();
  const { update } = useDraft();
  const drills = useDrills();
  const byId = useMemo(() => new Map((drills.data ?? []).map((d) => [d.id, d])), [drills.data]);
  const [open, setOpen] = useState<string | null>(null);
  const [reorder, setReorder] = useState(false);
  const [minutesFor, setMinutesFor] = useState<string | null>(null);
  const [swapFor, setSwapFor] = useState<string | null>(null);
  const [addTo, setAddTo] = useState<Phase | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const rebuild = useRebuild();
  const alts = useAlternatives();
  const save = useSaveSession();
  const remove = useDeleteSession();
  const retry = useGenerate();

  const c = draft.conditions;
  const total = totalMinutes(draft.items);
  const problems = draftProblems(draft.items);
  const inPlan = useMemo(() => new Set(draft.items.map((i) => i.drill_id)), [draft.items]);
  const anyLocked = draft.items.some((i) => i.is_locked);
  const setItems = (fn: (items: DraftItem[]) => DraftItem[]) => update((d) => ({ ...d, items: fn(d.items) }));
  const patch = (key: string, p: Partial<DraftItem>) => setItems((items) => items.map((i) => (i.key === key ? { ...i, ...p } : i)));

  const summary = [
    draft.teamName ?? "개인",
    c.session_type === "team" ? `${c.player_count}명` : null,
    `${c.total_minutes}분`,
    `골대 ${c.goals_available}`,
  ]
    .filter(Boolean)
    .join(" · ");
  const chips = [
    ...(c.focus_areas ?? []).map((a) => `집중 · ${AREA_LABEL[a]}`),
    c.max_contact ? `접촉 · ${{ none: "낮음", limited: "중간", full: "높음" }[c.max_contact]}` : null,
    SPACE_LABEL[c.space],
    c.has_goalie ? "골리 있음" : "골리 없음",
    c.include_weak_hand ? "약한 손 포함" : null,
  ].filter(Boolean) as string[];

  const doRebuild = () =>
    rebuild.mutate(
      { conditions: c, items: toSavedItems(draft.items) },
      { onSuccess: (out) => update((d) => ({ ...d, items: toDraftItems(out.items), llmFellBack: false })) },
    );

  const doRetryLlm = () =>
    retry.mutate(
      { conditions: c },
      {
        onSuccess: (out) =>
          update((d) => ({ ...d, items: toDraftItems(out.items), generatedBy: out.generated_by, llmFellBack: out.generated_by === "rule" })),
      },
    );

  const openSwap = (key: string) => {
    setSwapFor(key);
    alts.reset();
    alts.mutate({ conditions: c, items: toSavedItems(draft.items), index: draft.items.findIndex((i) => i.key === key) });
  };

  const doSave = () =>
    save.mutate(
      {
        id: draft.sessionId,
        title: draft.title.trim() || "훈련",
        teamId: draft.teamId,
        conditions: c,
        generatedBy: draft.generatedBy,
        items: toSavedItems(draft.items),
        titleChanged: draft.title.trim() !== draft.savedTitle,
      },
      {
        onSuccess: (saved) => {
          writeDraft(fromSession(saved));
          if (!draft.sessionId) router.replace(`/training/build?id=${saved.id}` as Route);
        },
      },
    );

  const swapItem = draft.items.find((i) => i.key === swapFor);
  const minutesItem = draft.items.find((i) => i.key === minutesFor);
  const busy = rebuild.isPending || save.isPending || retry.isPending;

  const conditionsPanel = (
    <section className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4 shadow-card" aria-label="조건">
      <h2 className="text-m-title-3">조건</h2>
      <p className="text-body-sm text-muted-foreground">{summary}</p>
      <div className="flex flex-wrap gap-1.5">
        {chips.map((t) => (
          <span key={t} className="rounded-full bg-secondary px-2.5 py-1 text-[12px] leading-4 font-semibold text-secondary-foreground">
            {t}
          </span>
        ))}
      </div>
      {canEdit ? (
        <>
          <Button variant="outline" onClick={doRebuild} busy={rebuild.isPending} disabled={busy}>
            {anyLocked ? "확정한 드릴 빼고 다시 만들기" : "다시 만들기"}
          </Button>
          <p className="text-caption text-muted-foreground">조건을 바꾸려면 새 훈련을 만들어 주세요.</p>
        </>
      ) : null}
    </section>
  );

  return (
    <TaskPage
      wide
      title={savedId ? (canEdit ? "훈련 편집" : "훈련") : "새 훈련"}
      step={summary}
      back="/training"
      action={
        savedId && canEdit ? (
          <button type="button" aria-label="훈련 삭제" onClick={() => setConfirmDelete(true)} className="flex size-11 items-center justify-center rounded-md hover:bg-muted">
            <Trash2 aria-hidden className="size-5" />
          </button>
        ) : null
      }
      footer={
        canEdit ? (
          <div className="flex w-full flex-col gap-2">
            {problems.length ? (
              <p role="status" className="text-caption text-destructive">
                {problems[0]}
              </p>
            ) : (
              <p className="flex items-center gap-1.5 text-caption text-muted-foreground">
                <Lock aria-hidden className="size-3.5" />
                확정한 드릴은 다시 만들어도 그대로 유지해요.
                {total !== c.total_minutes ? ` 목표 ${c.total_minutes}분 · 지금 ${total}분` : ""}
              </p>
            )}
            <div className="flex gap-2">
              {savedId && !draft.dirty ? (
                <ButtonLink href={`/training/run?id=${savedId}` as Route} size="lg" className="flex-1">
                  <Play aria-hidden className="size-5" />
                  훈련 시작
                </ButtonLink>
              ) : (
                <>
                  <Button variant="outline" size="lg" className="flex-1 lg:hidden" onClick={doRebuild} busy={rebuild.isPending} disabled={busy}>
                    나머지 다시 만들기
                  </Button>
                  <Button size="lg" className="flex-1" onClick={doSave} busy={save.isPending} disabled={busy || problems.length > 0}>
                    저장
                  </Button>
                </>
              )}
            </div>
          </div>
        ) : savedId ? (
          <ButtonLink href={`/training/run?id=${savedId}` as Route} size="lg" className="flex-1">
            <Play aria-hidden className="size-5" />
            이 훈련으로 개인 기록 남기기
          </ButtonLink>
        ) : null
      }
    >
      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[300px_1fr] lg:items-start lg:gap-6">
        <div className="flex flex-col gap-4 lg:sticky lg:top-20">
          {canEdit ? (
            <TextField
              label="훈련 이름"
              value={draft.title}
              maxLength={60}
              onChange={(e) => update((d) => ({ ...d, title: e.target.value }))}
            />
          ) : (
            <h2 className="text-m-title-2">{draft.title}</h2>
          )}
          <div className="hidden lg:block">{conditionsPanel}</div>
          <div className="flex flex-wrap gap-1.5 lg:hidden">
            {chips.map((t) => (
              <span key={t} className="rounded-full bg-secondary px-2.5 py-1 text-[12px] leading-4 font-semibold text-secondary-foreground">
                {t}
              </span>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-4">
          {draft.llmFellBack && canEdit ? (
            <div role="status" className="flex items-start gap-3 rounded-lg bg-warning-subtle p-3">
              <Sparkles aria-hidden className="mt-0.5 size-5 shrink-0" />
              <div className="flex flex-1 flex-col gap-2">
                <p className="text-body-sm">AI 응답을 받지 못해서 규칙으로 구성했어요. 그대로 써도 조건은 모두 맞아요.</p>
                {!anyLocked ? (
                  <Button variant="outline" className="self-start" onClick={doRetryLlm} busy={retry.isPending} disabled={busy}>
                    AI로 다시 시도
                  </Button>
                ) : null}
              </div>
            </div>
          ) : null}
          {[rebuild.error, retry.error, save.error, remove.error].map((e, n) => (e ? <ErrorState key={n} error={e} /> : null))}

          {canEdit ? (
            <Button variant="ghost" className="self-start" aria-pressed={reorder} onClick={() => setReorder((r) => !r)}>
              <ArrowUpDown aria-hidden className="size-4" />
              {reorder ? "순서 바꾸기 끝내기" : "순서 바꾸기"}
            </Button>
          ) : null}

          {byPhase(draft.items).map((g) => (
            <section key={g.phase} className="flex flex-col gap-2" aria-label={PHASE_LABEL[g.phase]}>
              <h2 className="flex items-center gap-2 text-label text-muted-foreground">
                <span aria-hidden className={"size-2 rounded-full " + PHASE_DOT[g.phase]} />
                {PHASE_LABEL[g.phase]} · {totalMinutes(g.items)}분
              </h2>
              {g.items.map((i, n) => (
                <ItemCard
                  first={n === 0}
                  last={n === g.items.length - 1}
                  key={i.key}
                  i={i}
                  draft={draft}
                  drill={byId.get(i.drill_id)}
                  open={open === i.key}
                  onOpen={() => setOpen((o) => (o === i.key ? null : i.key))}
                  editable={canEdit}
                  reorder={reorder}
                  onMove={(dir) => setItems((items) => moveItem(items, i.key, dir))}
                  onLock={() => patch(i.key, { is_locked: !i.is_locked })}
                  onSwap={() => openSwap(i.key)}
                  onMinutes={() => setMinutesFor(i.key)}
                  onRemove={() => {
                    setOpen(null);
                    setItems((items) => items.filter((x) => x.key !== i.key));
                  }}
                />
              ))}
              {canEdit && !reorder ? (
                <button
                  type="button"
                  onClick={() => setAddTo(g.phase)}
                  className="flex h-11 items-center justify-center gap-1.5 rounded-md border border-dashed border-border text-[14px] font-semibold text-muted-foreground hover:bg-muted"
                >
                  <Plus aria-hidden className="size-4" />
                  {PHASE_LABEL[g.phase]}에 드릴 추가
                </button>
              ) : null}
            </section>
          ))}
        </div>
      </div>

      <Sheet open={!!minutesItem} onClose={() => setMinutesFor(null)} title="드릴 시간">
        {minutesItem ? (
          <>
            <Stepper label="시간" unit="분" value={minutesItem.minutes} min={2} max={90} onChange={(v) => patch(minutesItem.key, { minutes: v })} />
            <Button onClick={() => setMinutesFor(null)}>완료</Button>
          </>
        ) : null}
      </Sheet>

      <Sheet open={!!swapItem} onClose={() => setSwapFor(null)} title="비슷한 드릴로 교체">
        {alts.isPending ? (
          <Loading label="같은 조건의 드릴을 찾는 중" />
        ) : alts.isError ? (
          <ErrorState error={alts.error} />
        ) : alts.data && alts.data.length === 0 ? (
          <p className="py-6 text-center text-body-sm text-muted-foreground">이 조건에서 바꿀 수 있는 드릴이 없어요</p>
        ) : (
          <div className="flex max-h-[55dvh] flex-col gap-2 overflow-y-auto">
            {(alts.data ?? []).map((id) => {
              const d = byId.get(id);
              if (!d || !swapItem) return null;
              return (
                <DrillOption
                  key={id}
                  d={d}
                  note={`${swapItem.minutes}분으로`}
                  onPick={() => {
                    patch(swapItem.key, { drill_id: id, source: "swapped", is_locked: false, coaching_point: null });
                    setSwapFor(null);
                  }}
                />
              );
            })}
          </div>
        )}
      </Sheet>

      <DrillPicker
        open={!!addTo}
        onClose={() => setAddTo(null)}
        drills={drills.data}
        exclude={inPlan}
        title={addTo ? `${PHASE_LABEL[addTo]}에 드릴 추가` : "드릴 추가"}
        onPick={(d) => {
          const phase = addTo!;
          setItems((items) => [
            ...items,
            { key: itemKey(), drill_id: d.id, phase, minutes: d.default_minutes, coaching_point: null, is_locked: true, source: "picked" },
          ]);
          setAddTo(null);
        }}
      />

      <Sheet open={confirmDelete} onClose={() => setConfirmDelete(false)} title="훈련 삭제">
        <p className="text-body-sm">
          ‘{draft.savedTitle ?? draft.title}’ 훈련을 지울까요? 이 훈련을 연결한 일정은 남고, 연결만 풀려요.
        </p>
        <Button
          variant="destructive"
          busy={remove.isPending}
          onClick={() =>
            remove.mutate(savedId!, {
              onSuccess: () => {
                writeDraft(null);
                router.replace("/training");
              },
              onSettled: () => setConfirmDelete(false),
            })
          }
        >
          삭제
        </Button>
      </Sheet>
    </TaskPage>
  );
}

function BuildPage() {
  const id = useSearchParams().get("id");
  const { draft } = useDraft();
  const session = useSession(id);

  // Opening a saved session starts a fresh edit, unless this tab already holds unsaved changes to it.
  useEffect(() => {
    if (!session.data) return;
    if (draft?.sessionId === session.data.id && draft.dirty) return;
    if (draft?.sessionId === session.data.id && !draft.dirty && draft.savedTitle === session.data.title) return;
    writeDraft(fromSession(session.data));
  }, [session.data, draft]);

  if (id) {
    if (session.isPending)
      return (
        <TaskPage title="훈련" back="/training">
          <Loading />
        </TaskPage>
      );
    if (session.isError)
      return (
        <TaskPage title="훈련" back="/training">
          <ErrorState error={session.error} onRetry={session.error instanceof ApiError && session.error.status === 404 ? undefined : () => void session.refetch()} />
        </TaskPage>
      );
    if (!draft || draft.sessionId !== id)
      return (
        <TaskPage title="훈련" back="/training">
          <Loading />
        </TaskPage>
      );
    return <Builder draft={draft} canEdit={session.data.can_edit} savedId={id} />;
  }

  if (!draft || draft.sessionId)
    return (
      <TaskPage title="새 훈련" back="/training">
        <EmptyState
          title="만들고 있는 훈련이 없어요"
          body="조건을 알려 주면 드릴을 골라 훈련을 짜 드려요."
          action={<ButtonLink href="/training/new">훈련 만들기</ButtonLink>}
        />
      </TaskPage>
    );
  return <Builder draft={draft} canEdit savedId={null} />;
}

export default function Page() {
  return (
    <Suspense>
      <BuildPage />
    </Suspense>
  );
}
