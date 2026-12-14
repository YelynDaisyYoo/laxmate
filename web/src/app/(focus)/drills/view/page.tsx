"use client";

import { Bookmark, ChevronRight, ExternalLink, Plus } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { DrillDiagram } from "@/components/drills/drill-diagram";
import { Button } from "@/components/ui/button";
import { TaskPage } from "@/components/ui/page";
import { ErrorState, Loading } from "@/components/ui/states";
import type { DrillDetail, LinkedDrill } from "@/lib/api/types";
import {
  AREA_LABEL,
  CONTACT_LABEL,
  HAND_LABEL,
  players,
  SCOPE_LABEL,
  shortName,
  SPACE_LABEL,
  STAGE_LABEL,
  useDrill,
  useToggleSaved,
} from "@/lib/drills";
import { itemKey, useDraft } from "@/lib/training-draft";

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-m-title-3">{title}</h2>
      {children}
    </section>
  );
}

function LinkRow({ d, from }: { d: LinkedDrill; from: string | null }) {
  return (
    <Link
      href={`/drills/view?id=${d.id}${from ? `&from=${from}` : ""}` as Route}
      className="flex items-center gap-3 rounded-md border border-border bg-card px-3 py-2.5 focus-visible:outline-2 focus-visible:outline-ring"
    >
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] leading-[22px] font-semibold">{shortName(d.name)}</span>
        <span className="block truncate text-caption text-muted-foreground">
          {[d.purpose, `${d.default_minutes}분`, d.level ? `난이도 ${d.level}` : null].filter(Boolean).join(" · ")}
        </span>
      </span>
      <ChevronRight aria-hidden className="size-5 shrink-0 text-muted-foreground" />
    </Link>
  );
}

/** Switch between this drill's easier/harder and right/left versions. */
function Variants({ d, from }: { d: DrillDetail; from: string | null }) {
  const router = useRouter();
  const stages = (["easy", "standard", "hard"] as const).filter((s) => d.family.some((m) => m.stage === s));
  const hands = d.family.some((m) => m.hand === "left");
  if (stages.length < 2 && !hands) return null;
  const go = (id: string | undefined) => id && id !== d.id && router.replace(`/drills/view?id=${id}${from ? `&from=${from}` : ""}` as Route);
  const pick = (stage: string, hand: string | null) =>
    d.family.find((m) => m.stage === stage && (m.hand ?? "right") === (hand ?? "right")) ?? d.family.find((m) => m.stage === stage);
  const myHand = d.hand ?? "right";
  const cls = (on: boolean) => "h-10 flex-1 rounded-sm text-[14px] " + (on ? "bg-card font-bold shadow-card" : "font-semibold text-muted-foreground");
  return (
    <div className="flex flex-col gap-2 sm:flex-row">
      {stages.length > 1 ? (
        <div role="group" aria-label="난이도 변형" className="flex flex-1 rounded-md bg-muted p-0.5">
          {stages.map((s) => (
            <button key={s} type="button" aria-pressed={d.stage === s} className={cls(d.stage === s)} onClick={() => go(pick(s, myHand)?.id)}>
              {STAGE_LABEL[s]}
            </button>
          ))}
        </div>
      ) : null}
      {hands ? (
        <div role="group" aria-label="손" className="flex flex-1 rounded-md bg-muted p-0.5">
          {(["right", "left"] as const).map((h) => {
            const target = d.family.find((m) => (m.hand ?? "right") === h && m.stage === "standard");
            return (
              <button key={h} type="button" aria-pressed={myHand === h} disabled={!target} className={cls(myHand === h) + " disabled:opacity-40"} onClick={() => go(target?.id)}>
                {HAND_LABEL[h]}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

function Detail({ d, from }: { d: DrillDetail; from: string | null }) {
  const router = useRouter();
  const toggle = useToggleSaved();
  const { draft, update } = useDraft();
  const back: Route = from === "build" ? (draft?.sessionId ? (`/training/build?id=${draft.sessionId}` as Route) : "/training/build") : "/drills";
  const inDraft = !!draft?.items.some((i) => i.drill_id === d.id);
  const [shown, setShown] = useState<number | null>(null);

  const facts: [string, string][] = [
    ["인원", players(d)],
    ["시간", `${d.default_minutes}분`],
    ["공간", SPACE_LABEL[d.space_required]],
    ["골리", d.requires_goalie ? "필요" : "없어도 돼요"],
    ["장비", d.equipment.length ? d.equipment.join(", ") : "없음"],
    ["접촉", CONTACT_LABEL[d.contact_level]],
  ];

  return (
    <TaskPage
      title={shortName(d.name)}
      back={back}
      action={
        <button
          type="button"
          aria-label="드릴 저장"
          aria-pressed={d.saved}
          onClick={() => toggle.mutate({ id: d.id, saved: !d.saved })}
          className="flex size-11 items-center justify-center rounded-md hover:bg-muted"
        >
          <Bookmark aria-hidden className={"size-5 " + (d.saved ? "fill-current text-primary" : "")} />
        </button>
      }
      footer={
        draft && (from === "build" || !draft.sessionId) ? (
          <Button
            size="lg"
            className="flex-1"
            disabled={inDraft}
            onClick={() => {
              update((x) => ({
                ...x,
                items: [
                  ...x.items,
                  { key: itemKey(), drill_id: d.id, phase: "main", minutes: d.default_minutes, coaching_point: null, is_locked: true, source: "picked" },
                ],
              }));
              router.push(draft.sessionId ? (`/training/build?id=${draft.sessionId}` as Route) : "/training/build");
            }}
          >
            {inDraft ? (
              "이미 훈련에 있어요"
            ) : (
              <>
                <Plus aria-hidden className="size-5" />
                만들고 있는 훈련에 넣기
              </>
            )}
          </Button>
        ) : undefined
      }
    >
      <section className="flex flex-col gap-3">
        <div>
          <h2 className="font-display text-[22px] leading-7 font-bold">{d.name}</h2>
          {d.purpose ? <p className="mt-1 text-body text-foreground">{d.purpose}</p> : null}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {[
            d.area ? AREA_LABEL[d.area] : null,
            d.level ? `난이도 ${d.level}` : null,
            SCOPE_LABEL[d.gender_scope],
            d.hand === "left" ? "왼손 변형" : null,
            ...d.skills,
          ]
            .filter(Boolean)
            .map((t) => (
              <span key={t} className="rounded-full bg-secondary px-2.5 py-1 text-[12px] leading-4 font-semibold text-secondary-foreground">
                {t}
              </span>
            ))}
        </div>
        {d.animation ? <DrillDiagram key={d.id} diagram={d.animation} steps={d.steps} onStepChange={setShown} /> : null}
        <Variants d={d} from={from} />
      </section>

      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border sm:grid-cols-3">
        {facts.map(([k, v]) => (
          <div key={k} className="bg-card px-3 py-2.5">
            <dt className="text-caption text-muted-foreground">{k}</dt>
            <dd className="text-[15px] leading-[22px] font-semibold">{v}</dd>
          </div>
        ))}
      </dl>

      {d.setup ? (
        <Block title="준비">
          <p className="text-body">{d.setup}</p>
        </Block>
      ) : null}

      {d.steps.length ? (
        <Block title="진행 방법">
          <ol className="flex flex-col gap-2">
            {d.steps.map((s, n) => (
              <li key={n} className="flex gap-3">
                <span
                  aria-hidden
                  className={
                    "flex size-6 shrink-0 items-center justify-center rounded-full font-display text-[13px] font-bold " +
                    (d.animation && (shown ?? 0) === n ? "bg-highlight text-highlight-foreground" : "bg-primary text-primary-foreground")
                  }
                >
                  {n + 1}
                </span>
                <span className="text-body">
                  {s.title ? <strong className="block font-semibold">{s.title}</strong> : null}
                  {s.text}
                </span>
              </li>
            ))}
          </ol>
        </Block>
      ) : null}

      {d.coaching_points.length ? (
        <Block title="코칭 포인트">
          <ul className="flex list-disc flex-col gap-1 pl-5 text-body">
            {d.coaching_points.map((s, n) => (
              <li key={n}>{s}</li>
            ))}
          </ul>
        </Block>
      ) : null}

      {d.common_mistakes.length ? (
        <Block title="자주 하는 실수">
          <ul className="flex list-disc flex-col gap-1 pl-5 text-body">
            {d.common_mistakes.map((s, n) => (
              <li key={n}>{s}</li>
            ))}
          </ul>
        </Block>
      ) : null}

      {d.easier.length || d.harder.length ? (
        <Block title="난이도 이어 가기">
          {d.easier.map((x) => (
            <div key={x.id} className="flex flex-col gap-1">
              <span className="text-caption text-muted-foreground">더 쉬운 드릴</span>
              <LinkRow d={x} from={from} />
            </div>
          ))}
          {d.harder.map((x) => (
            <div key={x.id} className="flex flex-col gap-1">
              <span className="text-caption text-muted-foreground">더 어려운 드릴</span>
              <LinkRow d={x} from={from} />
            </div>
          ))}
        </Block>
      ) : null}

      {d.related.length ? (
        <Block title={d.related_kind === "pairs_with" ? "함께 쓰기 좋은 드릴" : `같은 영역의 다른 드릴`}>
          {d.related.map((x) => (
            <LinkRow key={x.id} d={x} from={from} />
          ))}
        </Block>
      ) : null}

      {d.themes.length ? (
        <Block title="근거 자료">
          <p className="text-caption text-muted-foreground">이 드릴은 아래 주제를 다루는 여러 나라 코칭 자료를 바탕으로 만들었어요.</p>
          <div className="flex flex-col gap-3">
            {d.themes.map((t) => (
              <div key={t.key} className="rounded-md border border-border bg-card p-3">
                <p className="text-[15px] font-semibold">{t.name}</p>
                <p className="text-caption text-muted-foreground">{t.description}</p>
                <ul className="mt-2 flex flex-col gap-1">
                  {t.sources.map((s) => (
                    <li key={s.url}>
                      <a href={s.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-caption text-info underline underline-offset-2">
                        {s.country} · {s.org} — {s.title}
                        <ExternalLink aria-hidden className="size-3" />
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </Block>
      ) : null}
    </TaskPage>
  );
}

function View() {
  const params = useSearchParams();
  const id = params.get("id");
  const from = params.get("from");
  const drill = useDrill(id);
  if (!id || drill.isError)
    return (
      <TaskPage title="드릴" back="/drills">
        <ErrorState error={drill.error} />
      </TaskPage>
    );
  if (drill.isPending)
    return (
      <TaskPage title="드릴" back="/drills">
        <Loading />
      </TaskPage>
    );
  return <Detail d={drill.data} from={from} />;
}

export default function Page() {
  return (
    <Suspense>
      <View />
    </Suspense>
  );
}
