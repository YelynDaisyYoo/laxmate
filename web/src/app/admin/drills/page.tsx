"use client";

import { Download, ExternalLink, Search, Sparkles } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useMemo, useState } from "react";
import { DrillDiagram } from "@/components/drills/drill-diagram";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { ErrorState, Loading } from "@/components/ui/states";
import { TextArea } from "@/components/ui/textarea";
import { drillsCsv, REVIEW_LABEL, useAdminDrills, useReview, variantText } from "@/lib/admin";
import type { AdminDrill, AdminDrills, Area } from "@/lib/api/types";
import { AREA_LABEL } from "@/lib/drills";

type Filter = "all" | AdminDrill["review_status"];

const BADGE: Record<AdminDrill["review_status"], string> = {
  approved: "bg-success/12 text-success",
  in_review: "bg-warning-subtle text-warning",
  draft: "bg-muted text-muted-foreground",
};

function Badge({ s }: { s: AdminDrill["review_status"] }) {
  return <span className={"inline-flex h-6 items-center rounded-sm px-1.5 text-[12px] font-bold whitespace-nowrap " + BADGE[s]}>{REVIEW_LABEL[s]}</span>;
}

function Progress({ s }: { s: AdminDrills["summary"] }) {
  const of = Math.max(s.target, s.total);
  const w = (n: number) => `${(n / of) * 100}%`;
  return (
    <section aria-label="검수 진행" className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4 shadow-card lg:flex-row lg:items-center lg:gap-6">
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-label">1차 목표 {s.target}개</p>
          <p className="text-caption text-muted-foreground">
            승인 {s.approved} · 검수 중 {s.in_review} · 초안 {s.draft}
          </p>
        </div>
        <div className="flex h-2.5 overflow-hidden rounded-full bg-muted" role="img" aria-label={`승인 ${s.approved}, 검수 중 ${s.in_review}, 초안 ${s.draft}, 목표 ${s.target}`}>
          <span className="bg-success" style={{ width: w(s.approved) }} />
          <span className="bg-warning" style={{ width: w(s.in_review) }} />
          <span className="bg-muted-foreground/40" style={{ width: w(s.draft) }} />
        </div>
      </div>
      <div className="flex gap-6">
        <p className="flex flex-col">
          <span className="font-display text-[24px] leading-7 font-bold tabular">{s.total ? Math.round((s.approved / s.total) * 100) : 0}%</span>
          <span className="text-caption text-muted-foreground">승인율</span>
        </p>
        <p className="flex flex-col">
          <span className="font-display text-[24px] leading-7 font-bold tabular">{s.solo}</span>
          <span className="text-caption text-muted-foreground">1인 드릴</span>
        </p>
      </div>
    </section>
  );
}

function Editor({ d, onDone }: { d: AdminDrill; onDone?: () => void }) {
  const review = useReview();
  const [min, setMin] = useState(String(d.min_players));
  const [max, setMax] = useState(String(d.max_players));
  const [level, setLevel] = useState(d.level ?? 3);
  const [points, setPoints] = useState(d.coaching_points.join("\n"));
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState("");
  const minN = Number(min);
  const maxN = Number(max);
  const bad = !(minN >= 1 && maxN >= minN && maxN <= 30);
  const send = (status: AdminDrill["review_status"]) =>
    review.mutate(
      {
        id: d.id,
        body: {
          status,
          note: status === "in_review" ? note.trim() : null,
          min_players: minN,
          max_players: maxN,
          level,
          coaching_points: points.split("\n").map((p) => p.trim()).filter(Boolean),
        },
      },
      {
        onSuccess: () => {
          setAsking(false);
          setNote("");
          onDone?.();
        },
      },
    );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-[18px] leading-6 font-bold">{d.name}</h2>
          <p className="text-caption text-muted-foreground">
            {d.area ? AREA_LABEL[d.area as Area] : "영역 없음"} · {variantText(d)}
          </p>
        </div>
        <Badge s={d.review_status} />
      </div>
      {d.animation ? <DrillDiagram diagram={d.animation} steps={[]} compact /> : <p className="rounded-md bg-muted p-3 text-caption text-muted-foreground">그림 데이터가 없어요.</p>}
      <p className="text-body-sm">{d.purpose}</p>
      <div className="grid grid-cols-3 gap-2">
        <label className="flex flex-col gap-1.5 text-label">
          최소 인원
          <input inputMode="numeric" value={min} onChange={(e) => setMin(e.target.value.replace(/\D/g, ""))} className="h-11 rounded-md border border-input bg-card px-3 text-body font-normal" />
        </label>
        <label className="flex flex-col gap-1.5 text-label">
          최대 인원
          <input inputMode="numeric" value={max} onChange={(e) => setMax(e.target.value.replace(/\D/g, ""))} className="h-11 rounded-md border border-input bg-card px-3 text-body font-normal" />
        </label>
        <label className="flex flex-col gap-1.5 text-label">
          난이도
          <select value={level} onChange={(e) => setLevel(Number(e.target.value))} className="h-11 rounded-md border border-input bg-card px-2 text-body font-normal">
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
      </div>
      {bad ? <p className="text-caption text-danger">인원은 1~30명, 최소가 최대보다 크지 않게 적어 주세요.</p> : null}
      <TextArea label="코칭 포인트 (한 줄에 하나)" maxLength={600} value={points} onChange={(e) => setPoints(e.target.value)} />
      {d.similar.length ? (
        <p className="rounded-md bg-warning-subtle px-3 py-2 text-caption text-warning">
          비슷한 드릴 {d.similar.length}개가 있어요:{" "}
          {d.similar.map((x, i) => (
            <span key={x.id}>
              {i ? ", " : ""}
              <Link href={`/drills/view?id=${x.id}` as Route} className="underline">
                {x.name}
              </Link>
            </span>
          ))}
        </p>
      ) : null}
      {d.last_note ? (
        <p className="rounded-md bg-muted px-3 py-2 text-caption">
          <strong>지난 수정 요청</strong> · {d.last_note}
        </p>
      ) : null}
      {d.reviewer_name ? <p className="text-caption text-muted-foreground">마지막 검수: {d.reviewer_name}</p> : null}
      <Link href={`/drills/view?id=${d.id}` as Route} className="flex h-10 items-center gap-1.5 text-body-sm font-semibold underline-offset-2 hover:underline">
        <ExternalLink aria-hidden className="size-4" />
        사용자 화면으로 보기
      </Link>
      {asking ? (
        <div className="flex flex-col gap-2">
          <TextArea label="무엇을 고칠지 적어 주세요" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
          <div className="flex gap-2">
            <Button variant="outline" className="flex-1" onClick={() => setAsking(false)}>
              취소
            </Button>
            <Button className="flex-1" disabled={!note.trim() || bad} busy={review.isPending} onClick={() => send("in_review")}>
              수정 요청 보내기
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex gap-2">
          <Button variant="outline" className="flex-1" onClick={() => setAsking(true)}>
            수정 요청
          </Button>
          <Button className="flex-1" disabled={bad} busy={review.isPending} onClick={() => send("approved")}>
            {d.review_status === "approved" ? "고친 내용 저장" : "승인"}
          </Button>
        </div>
      )}
      {review.isError ? <ErrorState error={review.error} /> : null}
      <p className="text-caption text-muted-foreground">승인한 드릴만 훈련 생성에 쓰여요. 수정 요청을 보내면 다시 승인할 때까지 훈련 생성과 드릴 목록에서 빠져요.</p>
    </div>
  );
}

export default function DrillReviewPage() {
  const q = useAdminDrills(true);
  const [filter, setFilter] = useState<Filter>("in_review");
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const [sheet, setSheet] = useState(false);
  const [aiInfo, setAiInfo] = useState(false);
  const rows = useMemo(() => {
    const all = q.data?.drills ?? [];
    const t = text.trim().toLowerCase();
    return all.filter((d) => (filter === "all" || d.review_status === filter) && (!t || d.name.toLowerCase().includes(t) || (d.area && AREA_LABEL[d.area as Area].includes(t))));
  }, [q.data, filter, text]);
  const current = q.data?.drills.find((d) => d.id === picked) ?? rows[0] ?? null;

  if (q.isPending) return <Loading />;
  if (q.isError) return <div className="p-4"><ErrorState error={q.error} onRetry={() => void q.refetch()} /></div>;
  const s = q.data.summary;

  const download = () => {
    const blob = new Blob([drillsCsv(rows)], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `laxmate-drills-${filter}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const chips: [Filter, string][] = [
    ["all", `전체 ${s.total}`],
    ["in_review", `검수 중 ${s.in_review}`],
    ["draft", `초안 ${s.draft}`],
    ["approved", `승인 ${s.approved}`],
  ];

  return (
    <div className="mx-auto flex max-w-[1180px] flex-col gap-4 px-4 py-5 lg:px-8 lg:py-7">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href="/settings" className="mb-1 inline-flex h-8 items-center text-caption text-muted-foreground lg:hidden">
            ← 서비스로 돌아가기
          </Link>
          <h1 className="text-[24px] leading-8 font-bold">드릴 검수</h1>
          <p className="text-body-sm text-muted-foreground">승인된 드릴만 훈련 생성에 쓰여요</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={download}>
            <Download aria-hidden className="size-4" />
            CSV 내보내기
          </Button>
          <Button onClick={() => setAiInfo(true)}>
            <Sparkles aria-hidden className="size-4" />
            AI로 초안 만들기
          </Button>
        </div>
      </div>

      <Progress s={s} />

      <div className="grid gap-4 lg:grid-cols-[1fr_380px] lg:items-start">
        <section aria-label="드릴 목록" className="flex min-w-0 flex-col gap-3 rounded-lg border border-border bg-card p-3 shadow-card">
          <div className="flex flex-wrap items-center gap-2">
            <div role="group" aria-label="상태" className="-mx-3 flex gap-2 overflow-x-auto px-3 [scrollbar-width:none]">
              {chips.map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={filter === k}
                  onClick={() => {
                    setFilter(k);
                    setPicked(null);
                  }}
                  className={
                    "h-10 shrink-0 rounded-full border px-3.5 text-[14px] whitespace-nowrap " +
                    (filter === k ? "border-primary bg-primary font-bold text-primary-foreground" : "border-input bg-card font-semibold")
                  }
                >
                  {label}
                </button>
              ))}
            </div>
            <label className="relative ml-auto w-full sm:w-56">
              <span className="sr-only">드릴 찾기</span>
              <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <input value={text} onChange={(e) => setText(e.target.value)} placeholder="이름, 영역" className="h-10 w-full rounded-md border border-input bg-card pr-3 pl-9 text-body-sm" />
            </label>
          </div>
          {rows.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-body-sm">
                <thead className="text-caption text-muted-foreground">
                  <tr className="border-b border-border">
                    <th className="py-2 pr-3 font-semibold">드릴</th>
                    <th className="py-2 pr-3 font-semibold">영역</th>
                    <th className="py-2 pr-3 font-semibold">상태</th>
                    <th className="py-2 pr-3 font-semibold">변형</th>
                    <th className="py-2 font-semibold">검수자</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((d) => {
                    const on = current?.id === d.id;
                    return (
                      <tr key={d.id} className={"border-b border-border last:border-0 " + (on ? "bg-secondary" : "")}>
                        <td className="py-0 pr-3">
                          <button
                            type="button"
                            aria-current={on ? "true" : undefined}
                            onClick={() => {
                              setPicked(d.id);
                              // Phones edit in a sheet; on a wide screen the panel is beside the table.
                              if (!window.matchMedia("(min-width: 1024px)").matches) setSheet(true);
                            }}
                            className={"flex min-h-11 w-full items-center text-left font-semibold " + (d.base_drill_id ? "pl-4 font-medium text-muted-foreground" : "")}
                          >
                            {d.name}
                          </button>
                        </td>
                        <td className="py-2 pr-3 whitespace-nowrap">{d.area ? AREA_LABEL[d.area as Area] : "—"}</td>
                        <td className="py-2 pr-3">
                          <Badge s={d.review_status} />
                        </td>
                        <td className="py-2 pr-3 whitespace-nowrap text-muted-foreground">{variantText(d)}</td>
                        <td className="py-2 whitespace-nowrap text-muted-foreground">{d.reviewer_name ?? "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="px-1 py-6 text-center text-body-sm text-muted-foreground">이 조건에 맞는 드릴이 없어요.</p>
          )}
        </section>

        <aside aria-label="선택한 드릴" className="hidden rounded-lg border border-border bg-card p-4 shadow-card lg:sticky lg:top-6 lg:block">
          {current ? <Editor key={current.id} d={current} /> : <p className="text-body-sm text-muted-foreground">왼쪽에서 드릴을 고르세요.</p>}
        </aside>
      </div>

      {current ? (
        <div className="lg:hidden">
          <Sheet open={sheet} onClose={() => setSheet(false)} title="드릴 검수">
            <Editor key={current.id} d={current} onDone={() => setSheet(false)} />
          </Sheet>
        </div>
      ) : null}

      <Sheet open={aiInfo} onClose={() => setAiInfo(false)} title="AI로 초안 만들기">
        <p className="text-body-sm">
          아직 준비 중이에요. Anthropic API 키를 등록한 뒤에 붙일 예정이에요. 그때도 AI가 만든 드릴은 &lsquo;초안&rsquo;으로 들어가고, 검수해서 승인해야 훈련 생성에 쓰여요.
        </p>
        <Button variant="outline" onClick={() => setAiInfo(false)}>
          확인
        </Button>
      </Sheet>
    </div>
  );
}
