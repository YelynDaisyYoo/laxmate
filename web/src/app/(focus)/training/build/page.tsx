"use client";

import { ArrowDown, ArrowUp, Lock, Pencil, Play, Plus, Sparkles, Star, Trash2, Undo2 } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { DrillOption, DrillPicker } from "@/components/training/drill-picker";
import { Stepper } from "@/components/training/stepper";
import { Button, ButtonLink } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { TaskPage } from "@/components/ui/page";
import { Sheet } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { EmptyState, ErrorState, Loading } from "@/components/ui/states";
import { ApiError } from "@/lib/api/client";
import type { Area, Conditions, DrillCard } from "@/lib/api/types";
import { Segmented } from "@/components/ui/segmented";
import { AREA_LABEL, CONTACT_LABEL, players, shortName, SPACE_LABEL } from "@/lib/drills";
import { useDrills } from "@/lib/drills";
import { PHASE_LABEL, type Phase, useAlternatives, useDeleteSession, useGenerate, usePatchSession, useRebuild, useSaveSession, useSession } from "@/lib/sessions";
import {
  byPhase,
  type Draft,
  type DraftItem,
  draftProblems,
  fromSession,
  itemKey,
  placeItem,
  shiftItem,
  toDraftItems,
  toSavedItems,
  totalMinutes,
  useDraft,
  writeDraft,
} from "@/lib/training-draft";

const PHASE_DOT: Record<Phase, string> = { warmup: "bg-phase-warmup", main: "bg-phase-main", game: "bg-phase-game", cooldown: "bg-phase-cooldown" };
const SOURCE_LABEL = { picked: "직접 선택", swapped: "교체" } as const;
const LONG_PRESS_MS = 450;

function SourceTag({ i, d }: { i: DraftItem; d: Draft }) {
  if (i.is_locked)
    return (
      <span role="img" aria-label="확정한 드릴" className="flex shrink-0 items-center gap-1 rounded-sm bg-highlight px-2 py-1.5 text-[12px] leading-4 font-bold text-highlight-foreground">
        <Lock aria-hidden className="size-3.5" strokeWidth={2.4} />
        확정
      </span>
    );
  if (i.source === "generated" && d.generatedBy === "rule_llm")
    return (
      <span className="flex shrink-0 items-center gap-1 text-[12px] leading-4 font-semibold text-info">
        <Star aria-hidden className="size-3.5" />
        AI 생성
      </span>
    );
  return <span className="shrink-0 text-[12px] leading-4 font-semibold text-muted-foreground">{i.source === "generated" ? "자동 구성" : SOURCE_LABEL[i.source]}</span>;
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

function Grip() {
  return (
    <svg width="14" height="20" viewBox="0 0 14 20" aria-hidden className="shrink-0 fill-input">
      {[4, 10, 16].flatMap((y) => [4, 10].map((x) => <circle key={`${x}${y}`} cx={x} cy={y} r="1.6" />))}
    </svg>
  );
}

function DrillName({ i, drill, link }: { i: DraftItem; drill: DrillCard | undefined; link: boolean }) {
  const name = drill ? shortName(drill.name) : "드릴";
  const left = drill?.hand === "left" ? <span className="ml-1.5 rounded-sm bg-secondary px-1 align-middle text-[11px] text-secondary-foreground">왼손</span> : null;
  return link ? (
    <Link href={`/drills/view?id=${i.drill_id}&from=build`} className="block truncate text-[16px] leading-[22px] font-bold underline-offset-2 hover:underline">
      {name}
      {left}
    </Link>
  ) : (
    <p className="truncate text-[16px] leading-[22px] font-bold">
      {name}
      {left}
    </p>
  );
}

/** One drill in the plan. Tap to open its actions; press and hold to start reordering. */
function ItemCard({
  i,
  draft,
  drill,
  open,
  editable,
  onOpen,
  onHold,
  onLock,
  onSwap,
  onMinutes,
  onRemove,
}: {
  i: DraftItem;
  draft: Draft;
  drill: DrillCard | undefined;
  open: boolean;
  editable: boolean;
  onOpen: () => void;
  onHold: () => void;
  onLock: () => void;
  onSwap: () => void;
  onMinutes: () => void;
  onRemove: () => void;
}) {
  const hold = useRef<{ t: ReturnType<typeof setTimeout>; x: number; y: number } | null>(null);
  const held = useRef(false);
  const cancel = () => {
    if (hold.current) clearTimeout(hold.current.t);
    hold.current = null;
  };
  const name = drill ? shortName(drill.name) : "드릴";
  const frame = "rounded-lg bg-card " + (i.is_locked ? "border-2 border-highlight p-[11px]" : "border border-border p-3");
  const head = (
    <div className="flex items-center gap-2.5">
      {editable ? <Grip /> : null}
      <div className="min-w-0 flex-1">
        <DrillName i={i} drill={drill} link={open || !editable} />
        <p className="truncate text-[13px] leading-[18px] text-muted-foreground">{itemMeta(i, drill)}</p>
        {i.coaching_point ? <p className="mt-0.5 text-caption text-foreground">“{i.coaching_point}”</p> : null}
      </div>
      <SourceTag i={i} d={draft} />
    </div>
  );
  if (!editable) return <article className={frame}>{head}</article>;
  return (
    <article className={frame + " flex flex-col gap-2.5"} data-item={i.key}>
      {open ? (
        <>
          <button type="button" aria-expanded onClick={onOpen} aria-label={`${name} 접기`} className="sr-only">
            접기
          </button>
          {head}
          <div className="flex gap-1.5">
            <Button variant={i.is_locked ? "primary" : "outline"} aria-pressed={i.is_locked} className="h-11 flex-1 px-2 text-[13px]" onClick={onLock}>
              {i.is_locked ? "확정 풀기" : "확정하기"}
            </Button>
            <Button variant="outline" className="h-11 flex-1 px-2 text-[13px]" onClick={onSwap}>
              비슷한 드릴로 교체
            </Button>
            <Button variant="outline" className="h-11 px-3 text-[13px] tabular" onClick={onMinutes} aria-label={`시간 수정, 지금 ${i.minutes}분`}>
              {i.minutes}′
            </Button>
            <Button variant="ghost" className="size-11 shrink-0 p-0" onClick={onRemove} aria-label={`${name} 빼기`}>
              <Trash2 aria-hidden className="size-4" />
            </Button>
          </div>
        </>
      ) : (
        <button
          type="button"
          aria-expanded={false}
          aria-label={`${name} 편집`}
          className="-m-1 rounded-md p-1 text-left focus-visible:outline-2 focus-visible:outline-ring"
          onPointerDown={(e) => {
            held.current = false;
            hold.current = {
              x: e.clientX,
              y: e.clientY,
              t: setTimeout(() => {
                held.current = true;
                navigator.vibrate?.(15);
                onHold();
              }, LONG_PRESS_MS),
            };
          }}
          onPointerMove={(e) => {
            if (hold.current && Math.hypot(e.clientX - hold.current.x, e.clientY - hold.current.y) > 8) cancel();
          }}
          onPointerUp={cancel}
          onPointerCancel={cancel}
          onContextMenu={(e) => e.preventDefault()}
          onClick={() => {
            if (!held.current) onOpen();
          }}
        >
          {head}
        </button>
      )}
    </article>
  );
}

type DragState = { key: string; y: number; offset: number; height: number; mids: { key: string; phase: Phase; mid: number }[] };

/** Reorder mode: drag a card (or use the up/down buttons) to move it, across phases too. */
function Reorder({
  draft,
  byId,
  selected,
  onSelect,
  onChange,
}: {
  draft: Draft;
  byId: Map<string, DrillCard>;
  selected: string | null;
  onSelect: (k: string) => void;
  onChange: (items: DraftItem[]) => void;
}) {
  const [drag, setDrag] = useState<DragState | null>(null);
  const dragRef = useRef<DragState | null>(null);
  useEffect(() => {
    dragRef.current = drag;
  }, [drag]);
  const listRef = useRef<HTMLDivElement>(null);

  const target = (d: DragState): { before: string } | { endOf: Phase } => {
    const next = d.mids.find((m) => m.mid > d.y);
    return next ? { before: next.key } : { endOf: d.mids.at(-1)?.phase ?? "cooldown" };
  };
  const t = drag ? target(drag) : null;
  const dragged = drag ? draft.items.find((i) => i.key === drag.key) : undefined;

  // The dragged card leaves the list while it moves, so follow the pointer on the window.
  const dragKey = drag?.key;
  useEffect(() => {
    if (!dragKey) return;
    const move = (e: PointerEvent) => setDrag((d) => d && { ...d, y: e.clientY });
    const up = () => {
      const d = dragRef.current;
      setDrag(null);
      if (d) onChange(placeItem(draft.items, d.key, target(d)));
    };
    const cancel = () => setDrag(null);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
    };
  }, [dragKey, draft.items, onChange]);

  const start = (e: React.PointerEvent<HTMLElement>, key: string) => {
    if (e.button !== 0) return;
    const el = e.currentTarget;
    const rect = el.getBoundingClientRect();
    const mids = [...(listRef.current?.querySelectorAll<HTMLElement>("[data-reorder]") ?? [])]
      .filter((n) => n.dataset.reorder !== key)
      .map((n) => {
        const r = n.getBoundingClientRect();
        return { key: n.dataset.reorder!, phase: n.dataset.phase as Phase, mid: r.top + r.height / 2 };
      });
    onSelect(key);
    setDrag({ key, y: e.clientY, offset: e.clientY - rect.top, height: rect.height, mids });
  };

  const placeholder = (
    <div aria-hidden style={{ height: drag?.height }} className="flex items-center justify-center rounded-lg border-2 border-dashed border-input bg-muted text-[13px] text-muted-foreground">
      여기에 놓기
    </div>
  );

  return (
    <div ref={listRef} className="relative flex flex-col gap-2.5">
      {byPhase(draft.items).map((g) => (
        <section key={g.phase} className="flex flex-col gap-2.5" aria-label={PHASE_LABEL[g.phase]}>
          <h2 className="mt-1.5 text-[14px] leading-5 font-bold text-muted-foreground">
            {PHASE_LABEL[g.phase]} · {totalMinutes(g.items)}분
          </h2>
          {g.items.map((i) => {
            const drill = byId.get(i.drill_id);
            const before = t && "before" in t && t.before === i.key ? placeholder : null;
            if (drag?.key === i.key) return before;
            return (
              <div key={i.key} className="flex flex-col gap-2.5">
                {before}
                <article
                  data-reorder={i.key}
                  data-phase={i.phase}
                  aria-current={selected === i.key ? "true" : undefined}
                  aria-label={`${drill ? shortName(drill.name) : "드릴"}, 화살표 키로 옮기기`}
                  tabIndex={0}
                  onFocus={() => onSelect(i.key)}
                  onKeyDown={(e) => {
                    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
                      e.preventDefault();
                      onChange(shiftItem(draft.items, i.key, e.key === "ArrowUp" ? -1 : 1));
                    }
                  }}
                  onPointerDown={(e) => start(e, i.key)}
                  className={
                    "flex touch-none items-center gap-2.5 rounded-lg bg-card select-none focus-visible:outline-2 focus-visible:outline-ring " +
                    (selected === i.key ? "border-2 border-primary p-[11px]" : "border border-border p-3 " + (drag ? "opacity-55" : ""))
                  }
                >
                  <Grip />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[16px] leading-[22px] font-bold">{drill ? shortName(drill.name) : "드릴"}</p>
                    <p className="truncate text-[13px] leading-[18px] text-muted-foreground">{itemMeta(i, drill)}</p>
                  </div>
                  <SourceTag i={i} d={draft} />
                </article>
              </div>
            );
          })}
          {t && "endOf" in t && t.endOf === g.phase ? placeholder : null}
        </section>
      ))}
      {drag && dragged ? (
        <article
          aria-grabbed
          style={{ top: drag.y - drag.offset, height: drag.height }}
          className="pointer-events-none fixed right-4 left-4 z-30 mx-auto flex max-w-[calc(var(--content-max)-32px)] scale-[1.02] items-center gap-2.5 rounded-lg border-2 border-primary bg-card p-[11px] shadow-overlay lg:left-auto lg:w-[600px]"
        >
          <Grip />
          <p className="truncate text-[16px] font-bold">{byId.get(dragged.drill_id) ? shortName(byId.get(dragged.drill_id)!.name) : "드릴"}</p>
        </article>
      ) : null}
      <div className="mt-2 rounded-lg border border-border bg-card px-3.5 py-3">
        <p className="mb-2 text-[13px] leading-[18px] font-bold">순서 조정</p>
        <div className="flex gap-2">
          <Button variant="outline" className="h-11 flex-1 text-[13px]" disabled={!selected} onClick={() => selected && onChange(shiftItem(draft.items, selected, -1))}>
            <ArrowUp aria-hidden className="size-4" />
            위로 이동
          </Button>
          <Button variant="outline" className="h-11 flex-1 text-[13px]" disabled={!selected} onClick={() => selected && onChange(shiftItem(draft.items, selected, 1))}>
            <ArrowDown aria-hidden className="size-4" />
            아래로 이동
          </Button>
        </div>
        {!selected ? <p className="mt-2 text-caption text-muted-foreground">옮길 드릴을 누르거나 끌어 주세요.</p> : null}
      </div>
    </div>
  );
}

const FOCUS_AREAS: Area[] = ["fundamentals", "offense", "defense", "clear", "ride", "goalie", "game", "agility", "draw_faceoff"];
const CONTACT_MAX = { men: "full", women: "limited", mixed: "none" } as const;
const CONTACT_RANK = { none: 0, limited: 1, full: 2 } as const;

/** PC only: change the conditions right here and rebuild, without going back to the form. */
function ConditionsPanel({
  c,
  team,
  onChange,
  onRebuild,
  busy,
  rebuilding,
  anyLocked,
}: {
  c: Conditions;
  team: boolean;
  onChange: (c: Conditions) => void;
  onRebuild: () => void;
  busy: boolean;
  rebuilding: boolean;
  anyLocked: boolean;
}) {
  const set = (p: Partial<Conditions>) => onChange({ ...c, ...p });
  const num = (label: string, value: number, min: number, max: number, apply: (n: number) => void, unit: string) => (
    <label className="flex flex-col gap-1 text-label">
      {label}
      <span className="flex h-10 items-center rounded-md border border-input bg-card pr-3">
        <input
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          value={value}
          onChange={(e) => {
            const n = Number(e.target.value);
            if (Number.isFinite(n)) apply(Math.min(max, Math.max(min, Math.round(n))));
          }}
          className="h-full w-full min-w-0 rounded-md bg-transparent px-3 text-body font-normal tabular outline-none"
        />
        <span className="text-body-sm font-normal text-muted-foreground">{unit}</span>
      </span>
    </label>
  );
  const ruleMax = CONTACT_MAX[c.gender_mode];
  const focus = c.focus_areas ?? [];
  const toggle = (a: Area) => set({ focus_areas: focus.includes(a) ? focus.filter((x) => x !== a) : focus.length >= 2 ? [focus[1]!, a] : [...focus, a] });
  return (
    <section aria-label="조건" className="hidden flex-col gap-3 border-t border-border pt-3 lg:flex">
      <h2 className="text-[15px] font-bold">조건</h2>
      <div className="grid grid-cols-2 gap-2">
        {num("인원", c.player_count, team ? 2 : 1, 30, (n) => set({ player_count: n, session_type: team || n > 1 ? "team" : "individual" }), "명")}
        {num("시간", c.total_minutes, 15, 180, (n) => set({ total_minutes: n }), "분")}
        {num("골대", c.goals_available, 0, 10, (n) => set({ goals_available: n }), "개")}
        {num("공", c.balls_available, 0, 200, (n) => set({ balls_available: n }), "개")}
      </div>
      <label className="flex min-h-10 items-center gap-2 text-body-sm">
        <input type="checkbox" checked={c.has_goalie} onChange={(e) => set({ has_goalie: e.target.checked })} className="size-5 accent-[var(--primary)]" />
        골리 있음
      </label>
      <div className="flex flex-col gap-1.5">
        <span className="text-label">집중 영역</span>
        <div role="group" aria-label="집중 영역" className="flex flex-wrap gap-1.5">
          {FOCUS_AREAS.map((a) => {
            const on = focus.includes(a);
            return (
              <button
                key={a}
                type="button"
                aria-pressed={on}
                onClick={() => toggle(a)}
                className={"h-10 rounded-full border px-3 text-[13px] " + (on ? "border-primary bg-primary font-bold text-primary-foreground" : "border-input bg-card font-semibold")}
              >
                {AREA_LABEL[a]}
              </button>
            );
          })}
        </div>
      </div>
      <Segmented
        label="접촉 수준"
        value={CONTACT_RANK[c.max_contact ?? "limited"] > CONTACT_RANK[ruleMax] ? ruleMax : (c.max_contact ?? "limited")}
        onChange={(v) => set({ max_contact: v })}
        options={(["none", "limited", "full"] as const)
          .filter((x) => CONTACT_RANK[x] <= CONTACT_RANK[ruleMax])
          .map((x) => ({ value: x, label: { none: "낮음", limited: "중간", full: "높음" }[x] }))}
      />
      <label className="flex min-h-10 items-center gap-2 text-body-sm">
        <input type="checkbox" checked={!!c.include_weak_hand} onChange={(e) => set({ include_weak_hand: e.target.checked })} className="size-5 accent-[var(--primary)]" />
        약한 손({c.dominant_hand === "left" ? "오른손" : "왼손"}) 드릴 포함
      </label>
      <Button variant="outline" onClick={onRebuild} busy={rebuilding} disabled={busy}>
        {anyLocked ? "확정한 드릴 빼고 다시 만들기" : "이 조건으로 다시 만들기"}
      </Button>
    </section>
  );
}

function Builder({ draft, canEdit, savedId, isTemplate }: { draft: Draft; canEdit: boolean; savedId: string | null; isTemplate?: boolean }) {
  const router = useRouter();
  const { update } = useDraft();
  const drills = useDrills();
  const byId = useMemo(() => new Map((drills.data ?? []).map((d) => [d.id, d])), [drills.data]);
  const [open, setOpen] = useState<string | null>(null);
  const [reorder, setReorder] = useState<{ before: DraftItem[]; selected: string | null } | null>(null);
  const [minutesFor, setMinutesFor] = useState<string | null>(null);
  const [swapFor, setSwapFor] = useState<string | null>(null);
  const [addTo, setAddTo] = useState<Phase | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [history, setHistory] = useState<DraftItem[][]>([]);
  const rebuild = useRebuild();
  const alts = useAlternatives();
  const save = useSaveSession();
  const remove = useDeleteSession();
  const retry = useGenerate();
  const patchSession = usePatchSession();

  const c = draft.conditions;
  const total = totalMinutes(draft.items);
  const problems = draftProblems(draft.items);
  const inPlan = useMemo(() => new Set(draft.items.map((i) => i.drill_id)), [draft.items]);
  const anyLocked = draft.items.some((i) => i.is_locked);
  // Every change to the plan can be undone, one step at a time.
  const setItems = (fn: (items: DraftItem[]) => DraftItem[]) => {
    setHistory((h) => [...h.slice(-19), draft.items]);
    update((d) => ({ ...d, items: fn(d.items) }));
  };
  const undo = () => {
    const prev = history.at(-1);
    if (!prev) return;
    setHistory((h) => h.slice(0, -1));
    update((d) => ({ ...d, items: prev }));
  };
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
    ...(c.focus_areas ?? []).map((a) => `목표 · ${AREA_LABEL[a]}`),
    c.max_contact ? `접촉 · ${{ none: "낮음", limited: "중간", full: "높음" }[c.max_contact]}` : null,
    SPACE_LABEL[c.space],
    c.has_goalie ? "골리 있음" : "골리 없음",
    c.include_weak_hand ? "약한 손 포함" : null,
  ].filter(Boolean) as string[];

  const doRebuild = () =>
    rebuild.mutate(
      { conditions: c, items: toSavedItems(draft.items) },
      {
        onSuccess: (out) => {
          setHistory((h) => [...h.slice(-19), draft.items]);
          update((d) => ({ ...d, items: toDraftItems(out.items), llmFellBack: false }));
        },
      },
    );

  const doRetryLlm = () =>
    retry.mutate(
      { conditions: c },
      {
        onSuccess: (out) => {
          setHistory((h) => [...h.slice(-19), draft.items]);
          update((d) => ({ ...d, items: toDraftItems(out.items), generatedBy: out.generated_by, llmFellBack: out.generated_by === "rule" }));
        },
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
          setHistory([]);
          if (!draft.sessionId) router.replace(`/training/build?id=${saved.id}` as Route);
        },
      },
    );

  const swapItem = draft.items.find((i) => i.key === swapFor);
  const minutesItem = draft.items.find((i) => i.key === minutesFor);
  const busy = rebuild.isPending || save.isPending || retry.isPending;
  const groups = byPhase(draft.items);
  // Phone: warm-up and main first; the rest folds into one line until asked for (as in the mockup).
  const foldAt = groups.findIndex((g) => g.phase !== "warmup" && g.phase !== "main");
  const folded = canEdit && !showAll && foldAt > 0 ? groups.slice(foldAt) : [];
  const foldText = folded.length
    ? `${folded.map((g) => `${PHASE_LABEL[g.phase]} ${totalMinutes(g.items)}분`).join(" · ")} · 드릴 ${folded.reduce((n, g) => n + g.items.length, 0)}개 더 보기`
    : "";

  const chipRow = (
    <div className="flex flex-wrap gap-2">
      {chips.map((t) => (
        <span key={t} className="rounded-sm bg-secondary px-2.5 py-1.5 text-[12px] leading-4 font-semibold text-secondary-foreground">
          {t}
        </span>
      ))}
    </div>
  );

  const phaseList = (
    <>
      {groups.map((g, n) => (
        <section
          key={g.phase}
          className={"flex flex-col gap-2.5 " + (folded.length && n >= foldAt ? "max-lg:hidden" : "")}
          aria-label={PHASE_LABEL[g.phase]}
        >
          <h2 className="mt-1 flex items-center gap-2 text-[15px] leading-5 font-bold">
            <span aria-hidden className={"size-2.5 rounded-full " + PHASE_DOT[g.phase]} />
            {PHASE_LABEL[g.phase]} · {totalMinutes(g.items)}분
          </h2>
          <div className="flex flex-col gap-2.5 xl:grid xl:grid-cols-2">
          {g.items.map((i) => (
            <ItemCard
              key={i.key}
              i={i}
              draft={draft}
              drill={byId.get(i.drill_id)}
              open={open === i.key}
              editable={canEdit}
              onOpen={() => setOpen((o) => (o === i.key ? null : i.key))}
              onHold={() => {
                setOpen(null);
                setReorder({ before: draft.items, selected: i.key });
              }}
              onLock={() => patch(i.key, { is_locked: !i.is_locked })}
              onSwap={() => openSwap(i.key)}
              onMinutes={() => setMinutesFor(i.key)}
              onRemove={() => {
                setOpen(null);
                setItems((items) => items.filter((x) => x.key !== i.key));
              }}
            />
          ))}
          {canEdit ? (
            <button
              type="button"
              onClick={() => setAddTo(g.phase)}
              className="flex h-11 items-center justify-center gap-1.5 rounded-md text-[14px] font-semibold text-muted-foreground hover:bg-muted"
            >
              <Plus aria-hidden className="size-4" />
              {PHASE_LABEL[g.phase]}에 드릴 추가
            </button>
          ) : null}
          </div>
        </section>
      ))}
      {folded.length ? (
        <button
          type="button"
          onClick={() => setShowAll(true)}
          className="h-11 rounded-md border-2 border-dashed border-input text-[14px] font-semibold text-muted-foreground lg:hidden"
        >
          {foldText}
        </button>
      ) : null}
    </>
  );

  if (reorder)
    return (
      <TaskPage
        wide
        title="훈련 편집"
        back="/training"
        footer={
          <>
            <Button
              variant="outline"
              size="lg"
              className="flex-1"
              onClick={() => {
                update((d) => ({ ...d, items: reorder.before }));
                setReorder(null);
              }}
            >
              취소
            </Button>
            <Button
              size="lg"
              className="flex-1"
              onClick={() => {
                if (reorder.before !== draft.items) setHistory((h) => [...h.slice(-19), reorder.before]);
                setReorder(null);
              }}
            >
              완료
            </Button>
          </>
        }
      >
        <Reorder
          draft={draft}
          byId={byId}
          selected={reorder.selected}
          onSelect={(k) => setReorder((r) => r && { ...r, selected: k })}
          onChange={(items) => update((d) => ({ ...d, items }))}
        />
      </TaskPage>
    );

  return (
    <TaskPage
      wide
      title={savedId ? (canEdit ? "훈련 편집" : "훈련") : "새 훈련"}
      step={summary}
      back="/training"
      action={
        canEdit ? (
          <button
            type="button"
            aria-label="되돌리기"
            disabled={!history.length}
            onClick={undo}
            className="flex size-11 items-center justify-center rounded-md hover:bg-muted disabled:opacity-35"
          >
            <Undo2 aria-hidden className="size-[22px]" />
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
              <p className="flex items-center gap-1.5 text-[13px] leading-[18px] text-muted-foreground">
                <Lock aria-hidden className="size-4 text-highlight" strokeWidth={2.2} />
                확정한 드릴은 그대로 유지해요.
                {total !== c.total_minutes ? ` 목표 ${c.total_minutes}분 · 지금 ${total}분` : ""}
              </p>
            )}
            <div className="flex gap-2">
              <Button variant="outline" size="lg" className="flex-1" onClick={doRebuild} busy={rebuild.isPending} disabled={busy}>
                {anyLocked ? "나머지 다시 만들기" : "다시 만들기"}
              </Button>
              {savedId && !draft.dirty ? (
                <ButtonLink href={`/training/run?id=${savedId}` as Route} size="lg" className="flex-1">
                  <Play aria-hidden className="size-5" fill="currentColor" />
                  훈련 시작
                </ButtonLink>
              ) : (
                <Button size="lg" className="flex-1" onClick={doSave} busy={save.isPending} disabled={busy || problems.length > 0}>
                  저장
                </Button>
              )}
            </div>
          </div>
        ) : savedId ? (
          <ButtonLink href={`/training/run?id=${savedId}` as Route} size="lg" className="flex-1">
            <Play aria-hidden className="size-5" fill="currentColor" />
            이 훈련으로 개인 기록 남기기
          </ButtonLink>
        ) : null
      }
    >
      <div className="-mt-1 flex flex-col gap-3 lg:grid lg:grid-cols-[300px_1fr] lg:items-start lg:gap-6">
        <div className="flex flex-col gap-3 lg:sticky lg:top-20 lg:rounded-lg lg:border lg:border-border lg:bg-card lg:p-4">
          {chipRow}
          <div className="flex items-center gap-1">
            <p className="min-w-0 flex-1 truncate text-[15px] font-semibold">{draft.title}</p>
            {canEdit ? (
              <button type="button" aria-label="훈련 이름 바꾸기" onClick={() => setRenaming(true)} className="flex size-11 items-center justify-center rounded-md text-muted-foreground hover:bg-muted">
                <Pencil aria-hidden className="size-4" />
              </button>
            ) : null}
          </div>
          {canEdit ? (
            <button
              type="button"
              onClick={() => setReorder({ before: draft.items, selected: null })}
              className="-my-1.5 flex min-h-11 items-center gap-1.5 self-start text-[13px] leading-[18px] text-muted-foreground"
            >
              <svg width="10" height="14" viewBox="0 0 14 20" aria-hidden className="fill-input">
                {[4, 10, 16].flatMap((y) => [4, 10].map((x) => <circle key={`${x}${y}`} cx={x} cy={y} r="1.6" />))}
              </svg>
              길게 눌러 순서 바꾸기
            </button>
          ) : null}
          {canEdit ? (
            <ConditionsPanel
              c={c}
              team={!!draft.teamId}
              onChange={(next) => update((d) => ({ ...d, conditions: next }))}
              onRebuild={doRebuild}
              busy={busy}
              rebuilding={rebuild.isPending}
              anyLocked={anyLocked}
            />
          ) : null}
          {savedId && canEdit ? (
            <Switch
              label="템플릿으로 저장"
              description="훈련 목록의 템플릿에 모아 두고 다시 써요"
              checked={!!isTemplate}
              disabled={patchSession.isPending}
              onChange={(v) => patchSession.mutate({ id: savedId, is_template: v })}
            />
          ) : null}
          {savedId && canEdit ? (
            <button type="button" onClick={() => setConfirmDelete(true)} className="hidden min-h-11 items-center gap-1.5 self-start text-[13px] font-semibold text-destructive lg:flex">
              <Trash2 aria-hidden className="size-4" />
              훈련 삭제
            </button>
          ) : null}
        </div>

        <div className="flex flex-col gap-2.5">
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
          {[rebuild.error, retry.error, save.error, remove.error, patchSession.error].map((e, n) => (e ? <ErrorState key={n} error={e} /> : null))}
          {phaseList}
          {savedId && canEdit ? (
            <button type="button" onClick={() => setConfirmDelete(true)} className="mt-2 flex min-h-11 items-center gap-1.5 self-center text-[13px] font-semibold text-destructive lg:hidden">
              <Trash2 aria-hidden className="size-4" />
              훈련 삭제
            </button>
          ) : null}
        </div>
      </div>

      <Sheet open={renaming} onClose={() => setRenaming(false)} title="훈련 이름">
        <TextField label="훈련 이름" value={draft.title} maxLength={60} onChange={(e) => update((d) => ({ ...d, title: e.target.value }))} />
        <Button onClick={() => setRenaming(false)}>완료</Button>
      </Sheet>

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
    return <Builder draft={draft} canEdit={session.data.can_edit} savedId={id} isTemplate={session.data.is_template} />;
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
