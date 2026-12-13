import { CalendarDays, ChartNoAxesColumn, ClipboardList, House, Shapes, type LucideIcon } from "lucide-react";

export type NavItem = { href: "/" | "/training" | "/drills" | "/schedule" | "/records"; label: string; icon: LucideIcon };

export const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "홈", icon: House },
  { href: "/training", label: "훈련", icon: ClipboardList },
  { href: "/drills", label: "드릴", icon: Shapes },
  { href: "/schedule", label: "일정", icon: CalendarDays },
  { href: "/records", label: "기록", icon: ChartNoAxesColumn },
];

export function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(href);
}
