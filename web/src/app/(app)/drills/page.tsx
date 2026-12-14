"use client";

import { DiagramThumb } from "@/components/drills/drill-diagram";
import { PageHeader } from "@/components/shell/page-header";
import { Bookmark, Search, SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Stepper } from "@/components/training/stepper";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { EmptyState, ErrorState, Loading } from "@/components/ui/states";
import { Switch } from "@/components/ui/switch";
import type { DrillCard } from "@/lib/api/types";
import { AREA_LABEL, AREAS, applyFilter, type DrillFilter, drillMeta, filterCount, NO_FILTER, shortName, STAGE_LABEL, useDrills, useToggleSaved } from "@/lib/drills";

function DrillRow({ d }: { d: DrillCard }) {
  const toggle = useToggleSaved();
  const name = shortName(d.name);
  return (
    <div className="flex min-w-0 items-center gap-1 bg-card py-1 pr-1 pl-3 lg:rounded-lg lg:border lg:border-border lg:shadow-card">
      <Link href={`/drills/view?id=${d.id}`} className="flex min-w-0 flex-1 items-center gap-3 rounded-md py-2 focus-visible:outline-2 focus-visible:outline-ring">
        <DiagramThumb diagram={d.thumb} className="h-11 w-16 shrink-0" />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="truncate text-[15px] leading-5 font-bold">{name}</span>
            {d.hand === "left" ? <span className="shrink-0 rounded-sm bg-secondary px-1.5 text-[11px] leading-4 font-semibold text-secondary-foreground">왼손</span> : null}
            {d.stage !== "standard" ? (
              <span className="shrink-0 rounded-sm bg-muted px-1.5 text-[11px] leading-4 font-semibold text-muted-foreground">{STAGE_LABEL[d.stage]}</span>
            ) : null}
          </span>
          {d.purpose ? <span className="block truncate text-[13px] leading-[18px]">{d.purpose}</span> : null}
          <span className="block truncate text-[12px] leading-4 text-muted-foreground">{drillMeta(d)}</span>
        </span>
      </Link>
      <button
        type="button"
        aria-label={d.saved ? `${name} 저장 취소` : `${name} 저장`}
        aria-pressed={d.saved}
        onClick={() => toggle.mutate({ id: d.id, saved: !d.saved })}
        className="flex size-11 shrink-0 items-center justify-center rounded-md hover:bg-muted"
      >
        <Bookmark aria-hidden className={"size-5 " + (d.saved ? "fill-current" : "")} />
      </button>
    </div>
  );
}

function FilterSheet({ open, onClose, f, setF }: { open: boolean; onClose: () => void; f: DrillFilter; setF: (f: DrillFilter) => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="필터">
      <Switch label="인원으로 거르기" description="이 인원으로 할 수 있는 드릴만 보여요" checked={!!f.people} onChange={(v) => setF({ ...f, people: v ? 10 : null })} />
      {f.people ? <Stepper label="인원" unit="명" value={f.people} min={1} max={30} onChange={(v) => setF({ ...f, people: v })} /> : null}
      <div className="flex flex-col gap-1.5">
        <span className="text-label">난이도</span>
        <div role="group" aria-label="난이도" className="flex gap-2">
          {[1, 2, 3, 4, 5].map((n) => {
            const on = f.levels.includes(n);
            return (
              <button
                key={n}
                type="button"
                aria-pressed={on}
                onClick={() => setF({ ...f, levels: on ? f.levels.filter((x) => x !== n) : [...f.levels, n] })}
                className={
                  "h-11 flex-1 rounded-md border text-[14px] font-semibold " + (on ? "border-primary bg-primary text-primary-foreground" : "border-input bg-card")
                }
              >
                {n}
              </button>
            );
          })}
        </div>
      </div>
      <Switch label="골리 없이 하는 드릴만" checked={f.noGoalie} onChange={(v) => setF({ ...f, noGoalie: v })} />
      <Switch label="변형 함께 보기" description="쉬움·어려움, 왼손 버전도 목록에 보여요" checked={f.variants} onChange={(v) => setF({ ...f, variants: v })} />
      <div className="flex gap-2">
        <Button variant="outline" className="flex-1" onClick={() => setF({ ...NO_FILTER, q: f.q, area: f.area, savedOnly: f.savedOnly })}>
          초기화
        </Button>
        <Button className="flex-1" onClick={onClose}>
          보기
        </Button>
      </div>
    </Sheet>
  );
}

export default function Page() {
  const drills = useDrills();
  const [f, setF] = useState<DrillFilter>(NO_FILTER);
  const [sheet, setSheet] = useState(false);
  const rows = useMemo(() => drills.data ?? [], [drills.data]);
  const shown = useMemo(() => applyFilter(rows, f), [rows, f]);
  const savedCount = rows.filter((d) => d.saved).length;
  const inScope = useMemo(() => applyFilter(rows, { ...NO_FILTER, area: f.area, savedOnly: f.savedOnly, variants: f.variants }).length, [rows, f.area, f.savedOnly, f.variants]);
  const n = filterCount(f);

  const summary = [
    f.people ? `인원 ${f.people}명` : null,
    f.levels.length ? `난이도 ${[...f.levels].sort().join("·")}` : null,
    f.noGoalie ? "골리 없이" : null,
    f.variants ? "변형 포함" : null,
  ].filter(Boolean);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="드릴" />

      <div className="flex flex-col gap-3">
        <div role="tablist" aria-label="드릴 보기" className="flex rounded-md bg-muted p-0.5 lg:max-w-sm">
          {[
            { saved: false, label: `전체 ${rows.filter((d) => !d.base_drill_id).length || ""}` },
            { saved: true, label: `저장한 드릴 ${savedCount}` },
          ].map((t) => (
            <button
              key={String(t.saved)}
              role="tab"
              type="button"
              aria-selected={f.savedOnly === t.saved}
              onClick={() => setF({ ...f, savedOnly: t.saved, variants: t.saved ? true : f.variants })}
              className={
                "flex h-11 flex-1 items-center justify-center gap-1.5 rounded-sm text-[14px] " +
                (f.savedOnly === t.saved ? "bg-card font-bold shadow-card" : "font-semibold text-muted-foreground")
              }
            >
              {t.saved ? <Bookmark aria-hidden className="size-4" /> : null}
              {t.label.trim()}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <label className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-md border border-input bg-card px-3 lg:max-w-md">
            <Search aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            <input
              aria-label="드릴 검색"
              placeholder="이름, 기술 검색"
              value={f.q}
              onChange={(e) => setF({ ...f, q: e.target.value })}
              className="min-w-0 flex-1 bg-transparent text-body-sm outline-none"
            />
          </label>
          <button
            type="button"
            onClick={() => setSheet(true)}
            aria-label={n ? `필터, ${n}개 적용됨` : "필터"}
            className="flex h-11 shrink-0 items-center gap-1.5 rounded-md border border-input bg-card px-3 text-[14px] font-semibold"
          >
            <SlidersHorizontal aria-hidden className="size-4" />
            필터
            {n ? <span className="rounded-full bg-primary px-1.5 text-[11px] leading-4 text-primary-foreground">{n}</span> : null}
          </button>
        </div>
        <div role="group" aria-label="영역" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:flex-wrap lg:px-0">
          {[null, ...AREAS].map((a) => {
            const on = f.area === a;
            return (
              <button
                key={a ?? "all"}
                type="button"
                aria-pressed={on}
                onClick={() => setF({ ...f, area: a })}
                className={
                  "h-10 shrink-0 rounded-full border px-3.5 text-[13px] leading-5 " +
                  (on ? "border-primary bg-primary font-bold text-primary-foreground" : "border-input bg-card font-semibold")
                }
              >
                {a ? AREA_LABEL[a] : "전체"}
              </button>
            );
          })}
        </div>
      </div>

      {drills.isPending ? (
        <Loading />
      ) : drills.isError ? (
        <ErrorState error={drills.error} onRetry={() => void drills.refetch()} />
      ) : (
        <>
          <p className="text-caption text-muted-foreground" aria-live="polite">
            {f.area ? <strong className="text-foreground">{AREA_LABEL[f.area]} </strong> : null}
            {inScope}개 중 {shown.length}개{summary.length ? ` · ${summary.join(", ")}` : ""}
          </p>
          {shown.length === 0 ? (
            f.savedOnly && savedCount === 0 ? (
              <EmptyState title="저장한 드릴이 없어요" body="드릴 상세에서 책갈피를 누르면 여기에 모여요." />
            ) : (
              <EmptyState
                title="조건에 맞는 드릴이 없어요"
                body="검색어나 필터를 바꿔 보세요."
                action={
                  <Button variant="outline" onClick={() => setF({ ...NO_FILTER, savedOnly: f.savedOnly })}>
                    필터 모두 끄기
                  </Button>
                }
              />
            )
          ) : (
            <div className="-mx-4 grid grid-cols-1 divide-y divide-border border-y border-border lg:mx-0 lg:grid-cols-2 lg:gap-3 lg:divide-y-0 lg:border-0 xl:grid-cols-3">
              {shown.map((d) => (
                <DrillRow key={d.id} d={d} />
              ))}
            </div>
          )}
        </>
      )}
      <FilterSheet open={sheet} onClose={() => setSheet(false)} f={f} setF={setF} />
    </div>
  );
}
