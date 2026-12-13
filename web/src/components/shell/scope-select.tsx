"use client";

import { ChevronDown } from "lucide-react";
import type { MyTeam } from "@/lib/api/types";

type Props = {
  teams: MyTeam[];
  current: MyTeam | null;
  onChoose: (teamId: string | null) => void;
};

const roleLabel = (t: MyTeam) => (t.role === "admin" ? "운영진" : "팀원");

/** "학교팀 · 운영진": which team the app works for. A native select keeps it accessible. */
export function ScopeSelect({ teams, current, onChoose }: Props) {
  if (teams.length === 0) return null;
  return (
    <label className="relative flex h-11 items-center gap-1.5 rounded-full border border-input bg-card pr-3 pl-3.5 text-label text-foreground focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring">
      <span aria-hidden className={"size-2 rounded-full " + (current ? "bg-primary" : "bg-muted-foreground")} />
      <span className="max-w-[9rem] truncate">{current ? `${current.name} · ${roleLabel(current)}` : "개인"}</span>
      <ChevronDown aria-hidden className="size-4" />
      <select
        aria-label="작업 범위"
        className="absolute inset-0 cursor-pointer opacity-0"
        value={current?.team_id ?? "personal"}
        onChange={(e) => onChoose(e.target.value === "personal" ? null : e.target.value)}
      >
        {teams.map((t) => (
          <option key={t.team_id} value={t.team_id}>
            {t.name} · {roleLabel(t)}
          </option>
        ))}
        <option value="personal">개인</option>
      </select>
    </label>
  );
}
