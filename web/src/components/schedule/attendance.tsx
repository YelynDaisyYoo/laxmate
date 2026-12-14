import type { RsvpRow, Schedule } from "@/lib/api/types";

/** "참석 현황 9 / 14" with a stacked bar: going (navy), not going (red), no answer (grey). */
export function Attendance({ s, rows, bare = false }: { s: Schedule; rows?: RsvpRow[]; bare?: boolean }) {
  const none = Math.max(0, s.member_count - s.going_count - s.maybe_count - s.not_going_count);
  const going = (rows ?? []).filter((r) => r.status === "going");
  const shown = going.slice(0, 7);
  const parts: [number, string][] = [
    [s.going_count, "bg-primary"],
    [s.maybe_count, "bg-warning"],
    [s.not_going_count, "bg-highlight"],
    [none, "bg-border"],
  ];
  return (
    <section className={"flex flex-col gap-2.5 " + (bare ? "" : "rounded-lg border border-border bg-card p-4 shadow-card")} aria-labelledby="attendance-title">
      <div className="flex items-baseline justify-between">
        <h2 id="attendance-title" className="text-m-title-3">
          참석 현황
        </h2>
        <span className="font-display text-[15px] font-bold tabular">
          {s.going_count} / {s.member_count}
        </span>
      </div>
      <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full" aria-hidden>
        {parts.map(([n, cls], i) => (n > 0 ? <span key={i} className={cls} style={{ flex: n }} /> : null))}
      </div>
      <p className="flex flex-wrap gap-x-3.5 text-[13px] leading-[18px]">
        <span>참석 {s.going_count}</span>
        {s.maybe_count ? <span>미정 {s.maybe_count}</span> : null}
        <span>불참 {s.not_going_count}</span>
        <span className="text-muted-foreground">미응답 {none}</span>
      </p>
      {shown.length ? (
        <ul className="flex gap-1" aria-label="참석하는 팀원">
          {shown.map((r) => (
            <li
              key={r.user_id}
              title={r.display_name}
              className="flex size-9 items-center justify-center rounded-full bg-secondary font-display text-[13px] font-bold tabular"
            >
              <span aria-hidden>{r.jersey ?? Array.from(r.display_name)[0]}</span>
              <span className="sr-only">{r.display_name}</span>
            </li>
          ))}
          {going.length > shown.length ? (
            <li className="flex size-9 items-center justify-center rounded-full bg-muted text-[12px] font-semibold text-muted-foreground">
              +{going.length - shown.length}
            </li>
          ) : null}
        </ul>
      ) : null}
    </section>
  );
}
