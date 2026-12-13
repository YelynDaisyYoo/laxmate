import Link from "next/link";
import type { Schedule } from "@/lib/api/types";
import { relativeWhen, time } from "@/lib/dates";
import { rowBadge, TYPE_LABEL } from "@/lib/schedules";

const TONE = {
  done: "bg-primary text-primary-foreground",
  todo: "bg-highlight text-highlight-foreground",
  muted: "bg-muted text-muted-foreground",
};

export function eventSub(s: Schedule, now = new Date()): string {
  const deadline = s.team_id && !s.my_rsvp && s.rsvp_deadline && new Date(s.rsvp_deadline) > now ? `응답 마감 ${relativeWhen(s.rsvp_deadline, now)}` : null;
  return [s.place_name, deadline ?? s.team_name ?? TYPE_LABEL[s.type]].filter(Boolean).join(" · ");
}

export function EventRow({ s, selected, onSelect }: { s: Schedule; selected?: boolean; onSelect?: () => void }) {
  const badge = rowBadge(s);
  const body = (
    <>
      <span className="w-12 shrink-0 font-display text-[15px] leading-5 font-bold tabular">{time(s.start_at)}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] leading-[22px] font-semibold">{s.title}</span>
        <span className="block truncate text-caption text-muted-foreground">{eventSub(s)}</span>
      </span>
      {badge ? <span className={`shrink-0 rounded-sm px-1.5 py-0.5 text-[11px] leading-[14px] font-bold ${TONE[badge.tone]}`}>{badge.text}</span> : null}
    </>
  );
  const cls =
    "flex w-full items-center gap-3 rounded-md bg-card px-3.5 py-3 text-left shadow-card focus-visible:outline-2 focus-visible:outline-ring " +
    (selected ? "border-2 border-primary" : "border border-border");
  if (onSelect)
    return (
      <button type="button" onClick={onSelect} aria-pressed={selected} className={cls}>
        {body}
      </button>
    );
  return (
    <Link href={`/schedule/view?id=${s.id}`} className={cls}>
      {body}
    </Link>
  );
}
