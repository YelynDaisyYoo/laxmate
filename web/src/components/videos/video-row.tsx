import { CalendarDays, ListVideo, Lock } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import type { Video } from "@/lib/api/types";
import { eventWhen } from "@/lib/dates";
import { videoLength } from "@/lib/logs";

/** One video. `flat`: a row inside a month card (no border of its own). */
export function VideoRow({ v, flat = false }: { v: Video; flat?: boolean }) {
  return (
    <Link
      href={`/videos/view?id=${v.id}` as Route}
      className={
        "flex min-w-0 gap-3 focus-visible:outline-2 focus-visible:outline-ring " +
        (flat ? "rounded-sm py-3" : "rounded-md border border-border bg-card p-2 shadow-card")
      }
    >
      <span aria-hidden className="relative h-[68px] w-[120px] shrink-0 overflow-hidden rounded-sm bg-muted">
        {v.thumbnail_url ? (
          // eslint-disable-next-line @next/next/no-img-element -- YouTube thumbnails, static export
          <img src={v.thumbnail_url} alt="" className="size-full object-cover" onError={(e) => (e.currentTarget.style.visibility = "hidden")} loading="lazy" />
        ) : null}
        {v.kind === "playlist" ? (
          <span className="absolute right-1 bottom-1 flex items-center gap-0.5 rounded-sm bg-black/75 px-1 text-[11px] font-semibold text-white">
            <ListVideo className="size-3" />
            {v.item_count ?? ""}
          </span>
        ) : v.duration_seconds != null ? (
          <span className="absolute right-1 bottom-1 rounded-sm bg-black/75 px-1 text-[11px] font-semibold text-white tabular">{videoLength(v.duration_seconds)}</span>
        ) : null}
      </span>
      <span className="flex min-w-0 flex-1 flex-col justify-center gap-0.5">
        <span className="flex items-center gap-1.5">
          <span className="truncate text-[15px] leading-[22px] font-semibold">{v.title}</span>
          {v.visibility === "private" ? (
            <span className="flex shrink-0 items-center gap-0.5 rounded-sm bg-muted px-1 text-[11px] font-semibold text-muted-foreground">
              <Lock className="size-3" />
              나만
            </span>
          ) : null}
        </span>
        <span className="truncate text-caption text-muted-foreground">
          {[v.kind === "playlist" ? "재생목록" : "영상", v.is_mine ? "내가 올림" : v.uploader_display_name].filter(Boolean).join(" · ")}
        </span>
        {v.schedule_title && v.schedule_start_at ? (
          <span className="flex items-center gap-1 truncate text-caption text-muted-foreground">
            <CalendarDays aria-hidden className="size-3.5 shrink-0" />
            {eventWhen(v.schedule_start_at).split(" ").slice(0, 3).join(" ")} {v.schedule_title}
          </span>
        ) : null}
      </span>
    </Link>
  );
}
