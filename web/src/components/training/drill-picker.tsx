"use client";

import { Search } from "lucide-react";
import { useMemo, useState } from "react";
import { Sheet } from "@/components/ui/sheet";
import { Loading } from "@/components/ui/states";
import type { DrillCard } from "@/lib/api/types";
import { AREA_LABEL, drillMeta, shortName } from "@/lib/drills";

export function DrillOption({ d, onPick, note }: { d: DrillCard; onPick: () => void; note?: string }) {
  return (
    <button
      type="button"
      onClick={onPick}
      className="flex w-full min-w-0 flex-col items-start gap-0.5 rounded-md border border-border bg-card px-3 py-2.5 text-left focus-visible:outline-2 focus-visible:outline-ring"
    >
      <span className="text-[15px] leading-[22px] font-semibold">
        {shortName(d.name)}
        {d.hand === "left" ? <span className="ml-1.5 rounded-sm bg-secondary px-1 text-[11px] text-secondary-foreground">왼손</span> : null}
        {d.stage !== "standard" ? (
          <span className="ml-1.5 rounded-sm bg-muted px-1 text-[11px] text-muted-foreground">{d.stage === "easy" ? "쉬움" : "어려움"}</span>
        ) : null}
      </span>
      {d.purpose ? <span className="line-clamp-1 text-caption text-muted-foreground">{d.purpose}</span> : null}
      <span className="text-caption text-muted-foreground">
        {[d.area ? AREA_LABEL[d.area] : null, drillMeta(d), note].filter(Boolean).join(" · ")}
      </span>
    </button>
  );
}

/** Pick any drill from the library (직접 선택). Drills already in the plan are left out. */
export function DrillPicker({
  open,
  onClose,
  drills,
  exclude,
  onPick,
  title,
}: {
  open: boolean;
  onClose: () => void;
  drills: DrillCard[] | undefined;
  exclude: Set<string>;
  onPick: (d: DrillCard) => void;
  title: string;
}) {
  const [q, setQ] = useState("");
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase().replace(/\s+/g, "");
    return (drills ?? [])
      .filter((d) => !exclude.has(d.id))
      .filter((d) => {
        if (!s) return !d.base_drill_id;
        return [d.name, d.purpose ?? "", ...d.skills].join("").toLowerCase().replace(/\s+/g, "").includes(s);
      })
      .slice(0, 40);
  }, [drills, exclude, q]);
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <label className="flex h-11 items-center gap-2 rounded-md border border-input bg-card px-3">
        <Search aria-hidden className="size-4 text-muted-foreground" />
        <input
          aria-label="드릴 검색"
          placeholder="이름, 기술 검색"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="min-w-0 flex-1 bg-transparent text-body-sm outline-none"
        />
      </label>
      <div className="flex max-h-[55dvh] flex-col gap-2 overflow-y-auto">
        {!drills ? (
          <Loading />
        ) : rows.length === 0 ? (
          <p className="py-6 text-center text-body-sm text-muted-foreground">찾는 드릴이 없어요</p>
        ) : (
          rows.map((d) => <DrillOption key={d.id} d={d} onPick={() => onPick(d)} />)
        )}
      </div>
    </Sheet>
  );
}
