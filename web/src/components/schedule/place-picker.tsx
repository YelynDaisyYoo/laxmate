"use client";

import { ChevronLeft, ClipboardPaste, ExternalLink, MapPin, Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { Loading } from "@/components/ui/states";
import { ApiError } from "@/lib/api/client";
import type { LivePlace } from "@/lib/api/types";
import { placePageUrl, usePlaceSearch, useSavedPlaces, useSavePlace } from "@/lib/places";

export type PickedPlace = { id: string; name: string; kakao_place_id: string | null };

function Option({ selected, title, sub, tag, onSelect }: { selected: boolean; title: string; sub?: string | null; tag?: string | null; onSelect: () => void }) {
  return (
    <button
      type="button"
      role="option"
      aria-selected={selected}
      onClick={onSelect}
      className={
        "flex w-full items-start gap-2.5 rounded-md bg-card px-3.5 py-3 text-left focus-visible:outline-2 focus-visible:outline-ring " +
        (selected ? "border-2 border-primary" : "border border-border")
      }
    >
      <MapPin aria-hidden className="mt-0.5 size-[18px] shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] leading-[22px] font-semibold">{title}</span>
        {sub ? <span className="block text-caption text-muted-foreground">{sub}</span> : null}
      </span>
      {tag ? <span className="shrink-0 rounded-sm bg-muted px-1.5 py-0.5 text-[11px] leading-[14px] font-semibold text-muted-foreground">{tag}</span> : null}
    </button>
  );
}

const lastCategory = (c: string | null) => (c ? (c.split(">").pop()?.trim() ?? null) : null);

/**
 * Full-screen place chooser. Saved places come first; a new place is found with Kakao search,
 * named by the team, and saved (only the Kakao id, the search words and the team's name).
 */
export function PlacePicker({ teamId, onPick, onClose }: { teamId: string | null; onPick: (p: PickedPlace) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [chosen, setChosen] = useState<LivePlace | null>(null);
  const [name, setName] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);
  const saved = useSavedPlaces(teamId);
  const search = usePlaceSearch(q);
  const save = useSavePlace();
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    input.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const searching = q.trim().length >= 2;

  async function confirm() {
    if (!chosen) return;
    if (!name.trim()) {
      setNameError("팀에서 부르는 이름을 적어 주세요");
      return;
    }
    const place = await save.mutateAsync({ query: q.trim(), kakao_place_id: chosen.kakao_place_id, name: name.trim(), team_id: teamId });
    onPick({ id: place.id, name: place.name, kakao_place_id: place.kakao_place_id });
  }

  async function paste() {
    try {
      const text = await navigator.clipboard.readText();
      if (text) setQ(text.trim().slice(0, 80));
    } catch {
      input.current?.focus(); // the browser said no; typing still works
    }
  }

  return (
    <div role="dialog" aria-modal="true" aria-label="장소 선택" className="fixed inset-0 z-50 flex flex-col bg-background">
      <header className="flex items-center gap-1 border-b border-border bg-card py-2.5 pr-2 pl-1">
        <button type="button" onClick={onClose} aria-label="뒤로" className="flex size-11 items-center justify-center rounded-md">
          <ChevronLeft aria-hidden className="size-6" />
        </button>
        <h1 className="text-m-title-3">장소 선택</h1>
      </header>
      <div className="border-b border-border bg-card px-4 py-3">
        <label className="flex h-12 items-center gap-2 rounded-md border-2 border-primary pr-1.5 pl-3">
          <Search aria-hidden className="size-[18px] text-muted-foreground" />
          <input
            ref={input}
            aria-label="장소 검색"
            placeholder="장소 이름 또는 주소"
            value={q}
            maxLength={80}
            onChange={(e) => {
              setQ(e.target.value);
              setChosen(null);
            }}
            className="min-w-0 flex-1 bg-transparent text-body outline-none"
          />
          <Button variant="outline" className="h-10 px-2.5 text-[13px]" onClick={paste}>
            <ClipboardPaste aria-hidden className="size-4" />
            붙여넣기
          </Button>
        </label>
        <p className="mt-1.5 text-caption text-muted-foreground">카카오맵에서 찾아요. 검색 결과에서 고른 장소만 저장돼요</p>
      </div>

      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-3 overflow-y-auto px-4 py-3">
        {!searching ? (
          <>
            <h2 className="text-label text-muted-foreground">{teamId ? "팀 장소" : "내 장소"}</h2>
            {saved.isLoading ? <Loading /> : null}
            {saved.data?.length === 0 ? <p className="text-body-sm text-muted-foreground">저장한 장소가 없어요. 위에서 검색해 주세요.</p> : null}
            <div role="listbox" aria-label="저장한 장소" className="flex flex-col gap-2">
              {saved.data?.map((p) => (
                <Option key={p.id} selected={false} title={p.name} tag="저장됨" onSelect={() => onPick({ id: p.id, name: p.name, kakao_place_id: p.kakao_place_id })} />
              ))}
            </div>
          </>
        ) : (
          <>
            <h2 className="text-label text-muted-foreground">검색 결과</h2>
            {search.isFetching && !search.data ? <Loading label="찾는 중" /> : null}
            {search.isError ? (
              <p role="alert" className="text-body-sm text-danger">
                {search.error instanceof ApiError ? search.error.message : "검색하지 못했어요"}
              </p>
            ) : null}
            {search.data?.length === 0 ? <p className="text-body-sm text-muted-foreground">찾는 장소가 없어요. 다른 이름이나 주소로 찾아 주세요.</p> : null}
            <div role="listbox" aria-label="검색 결과" className="flex flex-col gap-2">
              {search.data?.map((r) => (
                <Option
                  key={r.kakao_place_id}
                  selected={chosen?.kakao_place_id === r.kakao_place_id}
                  title={r.place_name}
                  sub={r.road_address ?? r.address}
                  tag={lastCategory(r.category)}
                  onSelect={() => {
                    setChosen(r);
                    setNameError(null);
                  }}
                />
              ))}
            </div>
          </>
        )}

        {chosen ? (
          <div className="flex flex-col gap-3 pt-1">
            <a
              href={placePageUrl(chosen.kakao_place_id)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-11 items-center gap-2 self-start text-[14px] font-semibold text-info"
            >
              <ExternalLink aria-hidden className="size-[18px]" />
              카카오맵에서 위치 확인
            </a>
            <TextField
              label="장소 이름 (필수)"
              placeholder="팀에서 부르는 이름"
              maxLength={30}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setNameError(null);
              }}
              helper="팀원에게 이 이름으로 보여요. 주소는 볼 때마다 카카오맵에서 불러와요"
              error={nameError}
            />
            {save.isError ? (
              <p role="alert" className="text-body-sm text-danger">
                {save.error instanceof ApiError ? save.error.message : "장소를 저장하지 못했어요"}
              </p>
            ) : null}
          </div>
        ) : null}
      </main>

      {chosen ? (
        <div className="border-t border-border bg-card px-4 pt-3 pb-[calc(20px+env(safe-area-inset-bottom))]">
          <Button size="lg" className="w-full" onClick={confirm} busy={save.isPending}>
            이 장소로 정하기
          </Button>
        </div>
      ) : null}
    </div>
  );
}
