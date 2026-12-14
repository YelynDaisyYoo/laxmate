"use client";

import { Bookmark, Check, ChevronRight, ExternalLink } from "lucide-react";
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

function LinkRow({ d, from, kind }: { d: LinkedDrill; from: string | null; kind?: string }) {
  return (
    <Link
      href={`/drills/view?id=${d.id}${from ? `&from=${from}` : ""}` as Route}
      className="flex items-center gap-3 border-t border-border py-2.5 focus-visible:outline-2 focus-visible:outline-ring"
    >
      <span className="min-w-0 flex-1">
        <span className="block truncate font-display text-[15px] leading-5 font-bold">{shortName(d.name)}</span>
        <span className="block truncate text-[12px] leading-4 text-muted-foreground">
          {[kind, d.purpose, `${d.default_minutes}분`].filter(Boolean).join(" · ")}
        </span>
      </span>
      <ChevronRight aria-hidden className="size-[18px] shrink-0 text-muted-foreground" />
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

const UNDERSTOOD = "laxmate.understood";
function readUnderstood(): string[] {
  try {
    return JSON.parse(localStorage.getItem(UNDERSTOOD) ?? "[]") as string[];
  } catch {
    return [];
  }
}

function Card({ title, tone = "card", children }: { title: string; tone?: "card" | "ice"; children: React.ReactNode }) {
  return (
    <section className={"flex flex-col gap-2.5 rounded-lg p-4 " + (tone === "ice" ? "bg-secondary text-secondary-foreground" : "border border-border bg-card")}>
      <h2 className="text-[17px] leading-6 font-bold">{title}</h2>
      {children}
    </section>
  );
}

function Detail({ d, from }: { d: DrillDetail; from: string | null }) {
  const router = useRouter();
  const toggle = useToggleSaved();
  const { draft, update } = useDraft();
  const back: Route = from === "build" ? (draft?.sessionId ? (`/training/build?id=${draft.sessionId}` as Route) : "/training/build") : "/drills";
  const inDraft = !!draft?.items.some((i) => i.drill_id === d.id);
  const [shown, setShown] = useState(0);
  const [understood, setUnderstood] = useState(() => (typeof window === "undefined" ? false : readUnderstood().includes(d.id)));
  const hasDiagram = !!d.animation;

  const facts: [string, string][] = [
    ["인원", players(d)],
    ["시간", `${d.default_minutes}분`],
    ["공간", SPACE_LABEL[d.space_required]],
    ["골리", d.requires_goalie ? "1명 필요" : "없어도 돼요"],
    ["장비", d.equipment.length ? d.equipment.join(" · ") : "없음"],
    ["접촉", CONTACT_LABEL[d.contact_level]],
  ];
  const easy = d.family.find((m) => m.stage === "easy" && m.note);
  const hard = d.family.find((m) => m.stage === "hard" && m.note);

  const addToTraining = () => {
    if (draft && (from === "build" || !draft.sessionId)) {
      if (!inDraft)
        update((x) => ({
          ...x,
          items: [...x.items, { key: itemKey(), drill_id: d.id, phase: "main", minutes: d.default_minutes, coaching_point: null, is_locked: true, source: "picked" }],
        }));
      router.push(draft.sessionId ? (`/training/build?id=${draft.sessionId}` as Route) : "/training/build");
    } else router.push(`/training/new?with=${d.id}` as Route);
  };
  const markUnderstood = () => {
    const ids = readUnderstood();
    const next = understood ? ids.filter((x) => x !== d.id) : [...ids, d.id];
    try {
      localStorage.setItem(UNDERSTOOD, JSON.stringify(next));
    } catch {
      /* private mode: kept for this visit only */
    }
    setUnderstood(!understood);
  };

  return (
    <TaskPage
      title={shortName(d.name)}
      hideTitle
      back={back}
      action={
        <button
          type="button"
          aria-label="드릴 저장"
          aria-pressed={d.saved}
          onClick={() => toggle.mutate({ id: d.id, saved: !d.saved })}
          className="flex size-11 items-center justify-center rounded-md hover:bg-muted"
        >
          <Bookmark aria-hidden className={"size-[22px] " + (d.saved ? "fill-current" : "")} />
        </button>
      }
      footer={
        <>
          <Button variant="outline" size="lg" aria-pressed={understood} onClick={markUnderstood} className="px-4">
            {understood ? <Check aria-hidden className="size-4" /> : null}
            이해됐어요
          </Button>
          <Button size="lg" className="flex-1" onClick={addToTraining} disabled={inDraft && from === "build"}>
            {inDraft ? "이미 훈련에 있어요" : "훈련에 넣기"}
          </Button>
        </>
      }
    >
      <section className="-mx-4 -mt-5 flex flex-col gap-3 bg-card px-4 pt-3 pb-4 lg:mx-0 lg:mt-0 lg:rounded-lg lg:border lg:border-border lg:p-5">
        <div>
          <h2 className="font-display text-[24px] leading-8 font-bold">{shortName(d.name)}</h2>
          {d.purpose ? <p className="mt-0.5 text-[15px] leading-[22px] text-muted-foreground">{d.purpose}</p> : null}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {[d.area ? AREA_LABEL[d.area] : null, d.level ? `난이도 ${d.level}` : null, SCOPE_LABEL[d.gender_scope], d.hand === "left" ? "왼손 변형" : null]
            .filter(Boolean)
            .map((t) => (
              <span key={t} className="rounded-sm bg-secondary px-2.5 py-1.5 text-[12px] leading-4 font-semibold text-secondary-foreground">
                {t}
              </span>
            ))}
        </div>
        {hasDiagram ? <DrillDiagram key={d.id} diagram={d.animation} steps={d.steps} step={shown} onStepChange={setShown} /> : null}
        <Variants d={d} from={from} />
      </section>

      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {facts.map(([k, v]) => (
          <div key={k} className="rounded-md bg-card px-3 py-2.5">
            <dt className="text-[12px] leading-4 text-muted-foreground">{k}</dt>
            <dd className="mt-0.5 text-[15px] leading-[22px] font-semibold">{v}</dd>
          </div>
        ))}
      </dl>

      {d.setup ? (
        <Card title="준비">
          <ul className="flex list-disc flex-col gap-1 pl-5 text-[15px] leading-[23px]">
            {d.setup.split(/[,·]\s*(?=[^)]*(?:\(|$))/).map((x) => x.trim()).filter(Boolean).map((x, n) => (
              <li key={n}>{x}</li>
            ))}
          </ul>
        </Card>
      ) : null}

      {d.steps.length ? (
        <Card title="진행 방법">
          <ol className="flex flex-col gap-3">
            {d.steps.map((st, n) => {
              const on = hasDiagram && n === shown;
              const body = (
                <>
                  <span
                    aria-hidden
                    className={
                      "flex size-7 shrink-0 items-center justify-center rounded-full font-display text-[13px] font-bold " +
                      (on ? "bg-highlight text-highlight-foreground" : "bg-muted text-foreground")
                    }
                  >
                    {n + 1}
                  </span>
                  <span className="text-[15px] leading-[23px]">
                    {st.title ? <strong className="block font-bold">{st.title}</strong> : null}
                    <span className={st.title ? "text-muted-foreground" : ""}>{st.text}</span>
                  </span>
                </>
              );
              return (
                <li key={n}>
                  {hasDiagram ? (
                    <button type="button" aria-current={on ? "step" : undefined} onClick={() => setShown(n)} className="flex w-full items-start gap-3 rounded-md text-left focus-visible:outline-2 focus-visible:outline-ring">
                      {body}
                    </button>
                  ) : (
                    <div className="flex items-start gap-3">{body}</div>
                  )}
                </li>
              );
            })}
          </ol>
        </Card>
      ) : null}

      {d.coaching_points.length ? (
        <Card title="코칭 포인트" tone="ice">
          <ul className="flex list-disc flex-col gap-1 pl-5 text-[15px] leading-[23px]">
            {d.coaching_points.map((x, n) => (
              <li key={n}>{x}</li>
            ))}
          </ul>
        </Card>
      ) : null}

      {d.common_mistakes.length ? (
        <Card title="자주 하는 실수">
          <ul className="flex list-disc flex-col gap-1 pl-5 text-[15px] leading-[23px]">
            {d.common_mistakes.map((x, n) => (
              <li key={n}>{x}</li>
            ))}
          </ul>
        </Card>
      ) : null}

      {easy || hard ? (
        <Card title="난이도 변형">
          {easy ? (
            <p className="text-[15px] leading-[23px]">
              <strong>쉬움</strong> · {easy.note}
            </p>
          ) : null}
          {hard ? (
            <p className="text-[15px] leading-[23px]">
              <strong>어려움</strong> · {hard.note}
            </p>
          ) : null}
        </Card>
      ) : null}

      {d.easier.length || d.harder.length ? (
        <Card title="난이도 이어 가기">
          <div className="-mb-2 flex flex-col">
            {[...d.easier.map((x) => ["더 쉬운 드릴", x] as const), ...d.harder.map((x) => ["더 어려운 드릴", x] as const)].map(([k, x]) => (
              <LinkRow key={x.id} d={x} from={from} kind={k} />
            ))}
          </div>
        </Card>
      ) : null}

      {d.related.length ? (
        <Card title={d.related_kind === "pairs_with" ? "함께 쓰기 좋은 드릴" : "같은 영역의 다른 드릴"}>
          <div className="-mb-2 flex flex-col">
            {d.related.map((x) => (
              <LinkRow key={x.id} d={x} from={from} />
            ))}
          </div>
        </Card>
      ) : null}

      {d.themes.length ? (
        <Card title="근거 자료">
          <p className="text-caption text-muted-foreground">이 드릴은 아래 주제를 다루는 여러 나라 코칭 자료를 바탕으로 만들었어요.</p>
          <div className="flex flex-col gap-3">
            {d.themes.map((t) => (
              <div key={t.key} className="rounded-md bg-muted p-3">
                <p className="text-[15px] font-semibold">{t.name}</p>
                <p className="text-caption text-muted-foreground">{t.description}</p>
                <ul className="mt-2 flex flex-col gap-1">
                  {t.sources.map((src) => (
                    <li key={src.url}>
                      <a href={src.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-caption text-info underline underline-offset-2">
                        {src.country} · {src.org} — {src.title}
                        <ExternalLink aria-hidden className="size-3" />
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </Card>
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
