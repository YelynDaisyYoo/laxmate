// Dates for schedules. The teams are in Korea, so days and times are always Seoul time,
// whatever the device's time zone is set to.
export const TZ = "Asia/Seoul";
const DAY = 86_400_000;
const KST_OFFSET = 9 * 3_600_000; // Korea has no daylight saving time

/** "YYYY-MM-DD" of the Seoul calendar day an instant falls on. */
export function dayKey(d: Date | string): string {
  const t = new Date(d).getTime() + KST_OFFSET;
  return new Date(t).toISOString().slice(0, 10);
}

/** Midnight in Seoul at the start of the day "YYYY-MM-DD", as a Date. */
export function startOfDay(key: string): Date {
  return new Date(Date.parse(`${key}T00:00:00Z`) - KST_OFFSET);
}

export function addDays(key: string, n: number): string {
  return dayKey(new Date(startOfDay(key).getTime() + n * DAY));
}

/** Monday of the week the day belongs to. */
export function weekStart(key: string): string {
  const dow = new Date(`${key}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(key, -((dow + 6) % 7));
}

export function weekDays(key: string): string[] {
  const mon = weekStart(key);
  return Array.from({ length: 7 }, (_, i) => addDays(mon, i));
}

/** The 6×7 (or 5×7) Monday-first grid for a month; days outside the month are null. */
export function monthGrid(year: number, month: number): (string | null)[] {
  const first = `${year}-${String(month).padStart(2, "0")}-01`;
  const lead = (new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const cells: (string | null)[] = Array.from({ length: lead }, () => null);
  for (let d = 1; d <= days; d++) cells.push(`${first.slice(0, 8)}${String(d).padStart(2, "0")}`);
  while (cells.length % 7) cells.push(null);
  return cells;
}

const fmt = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("ko-KR", { timeZone: TZ, ...opts });
const hm = fmt({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const wd = fmt({ weekday: "short" });
const mdLong = fmt({ month: "long", day: "numeric", weekday: "long" });

export const time = (d: Date | string) => hm.format(new Date(d));
export const weekday = (key: string) => wd.format(startOfDay(key));
export const dayNumber = (key: string) => Number(key.slice(8));

/** "12월 14일 월요일", with " · 오늘" when it is today. */
export function dayHeading(key: string, today = dayKey(new Date())): string {
  return mdLong.format(startOfDay(key)) + (key === today ? " · 오늘" : "");
}

/** "12월 14일 (월) 14:00 – 16:00" */
export function eventWhen(start: string, end?: string | null): string {
  const k = dayKey(start);
  const head = `${Number(k.slice(5, 7))}월 ${dayNumber(k)}일 (${weekday(k)}) ${time(start)}`;
  return end ? `${head} – ${time(end)}` : head;
}

/** "오늘 18:00", "내일 18:00", "12/19 18:00" */
export function relativeWhen(iso: string, now = new Date()): string {
  const k = dayKey(iso);
  const today = dayKey(now);
  if (k === today) return `오늘 ${time(iso)}`;
  if (k === addDays(today, 1)) return `내일 ${time(iso)}`;
  return `${Number(k.slice(5, 7))}/${dayNumber(k)} ${time(iso)}`;
}

/** "12월 2주차": the week holding the 1st of the month is week 1. */
export function weekLabel(key: string): string {
  const firstWeekMon = weekStart(`${key.slice(0, 8)}01`);
  const n = Math.round((startOfDay(weekStart(key)).getTime() - startOfDay(firstWeekMon).getTime()) / (7 * DAY)) + 1;
  return `${Number(key.slice(5, 7))}월 ${n}주차`;
}

/** <input type="date"> and <input type="time"> values in Seoul time, and back. */
export function toInputs(iso: string): { date: string; time: string } {
  return { date: dayKey(iso), time: time(iso) };
}
export function fromInputs(date: string, hhmm: string): string {
  return new Date(Date.parse(`${date}T${hhmm}:00Z`) - KST_OFFSET).toISOString();
}

/** Google Calendar "add event" link (no API, no key). */
export function googleCalendarUrl(e: { title: string; start: string; end?: string | null; details?: string; location?: string }) {
  const stamp = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const end = e.end ?? new Date(new Date(e.start).getTime() + 2 * 3_600_000).toISOString();
  const q = new URLSearchParams({ action: "TEMPLATE", text: e.title, dates: `${stamp(e.start)}/${stamp(end)}`, ctz: TZ });
  if (e.details) q.set("details", e.details);
  if (e.location) q.set("location", e.location);
  return `https://calendar.google.com/calendar/render?${q.toString()}`;
}
