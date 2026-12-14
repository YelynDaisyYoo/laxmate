"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, call } from "./api/client";
import type { CreatedTeam, Invite, InvitePreview, Joined, Member, MemberPatch, Team, TeamIn, TeamPatch, TeamReport } from "./api/types";
import { meKey } from "./me";

export const teamKeys = {
  team: (id: string) => ["team", id] as const,
  members: (id: string) => ["team", id, "members"] as const,
  invite: (id: string) => ["team", id, "invite"] as const,
  report: (id: string) => ["team", id, "report"] as const,
};

const path = (team_id: string) => ({ params: { path: { team_id } } });

export function useTeam(id: string | null) {
  return useQuery({
    queryKey: teamKeys.team(id ?? ""),
    queryFn: () => call<Team>(api.GET("/teams/{team_id}", path(id!))),
    enabled: !!id,
  });
}

/** Admins only: last four weeks of the team (trainings, attendance, answers, mood, areas). */
export function useTeamReport(id: string | null) {
  return useQuery({
    queryKey: teamKeys.report(id ?? ""),
    queryFn: () => call<TeamReport>(api.GET("/teams/{team_id}/report", { params: { path: { team_id: id! }, query: { weeks: 4 } } })),
    enabled: !!id,
  });
}

export function useMembers(id: string | null) {
  return useQuery({
    queryKey: teamKeys.members(id ?? ""),
    queryFn: () => call<Member[]>(api.GET("/teams/{team_id}/members", path(id!))),
    enabled: !!id,
  });
}

/** Only admins can read the current code; for others the query stays empty. */
export function useInvite(id: string | null, enabled: boolean) {
  return useQuery({
    queryKey: teamKeys.invite(id ?? ""),
    queryFn: () => call<Invite>(api.GET("/teams/{team_id}/invite", path(id!))),
    enabled: !!id && enabled,
  });
}

export function useReissueInvite(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => call<Invite>(api.POST("/teams/{team_id}/invite", path(id))),
    onSuccess: (inv) => qc.setQueryData(teamKeys.invite(id), inv),
  });
}

export function useCreateTeam() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: TeamIn) => call<CreatedTeam>(api.POST("/teams", { body })),
    onSuccess: (team) => {
      qc.setQueryData(teamKeys.team(team.id), team);
      if (team.invite) qc.setQueryData(teamKeys.invite(team.id), team.invite);
      return qc.invalidateQueries({ queryKey: meKey });
    },
  });
}

export function useUpdateTeam(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: TeamPatch) => call<Team>(api.PATCH("/teams/{team_id}", { ...path(id), body })),
    onSuccess: (team) => {
      qc.setQueryData(teamKeys.team(id), team);
      return qc.invalidateQueries({ queryKey: meKey });
    },
  });
}

export function useDeleteTeam(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (confirmName: string) =>
      call(api.DELETE("/teams/{team_id}", { params: { path: { team_id: id }, query: { confirm_name: confirmName } } })),
    onSuccess: () => {
      qc.removeQueries({ queryKey: ["team", id] });
      return qc.invalidateQueries({ queryKey: meKey });
    },
  });
}

export function useUpdateMember(teamId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, body }: { userId: string; body: MemberPatch }) =>
      call(
        api.PATCH("/teams/{team_id}/members/{member_id}", {
          params: { path: { team_id: teamId, member_id: userId } },
          body,
        }),
      ),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: teamKeys.members(teamId) }),
        qc.invalidateQueries({ queryKey: teamKeys.team(teamId) }),
        qc.invalidateQueries({ queryKey: meKey }),
      ]),
  });
}

export function useRemoveMember(teamId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) =>
      call(
        api.DELETE("/teams/{team_id}/members/{member_id}", {
          params: { path: { team_id: teamId, member_id: userId } },
        }),
      ),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: teamKeys.members(teamId) }),
        qc.invalidateQueries({ queryKey: teamKeys.team(teamId) }),
        qc.invalidateQueries({ queryKey: meKey }),
      ]),
  });
}

export function usePreviewInvite() {
  return useMutation({
    mutationFn: (code: string) => call<InvitePreview>(api.POST("/invites/preview", { body: { code } })),
  });
}

export function useJoinTeam() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ code, jersey }: { code: string; jersey: number | null }) =>
      call<Joined>(api.POST("/invites/join", { body: { code, jersey } })),
    onSuccess: () => qc.invalidateQueries({ queryKey: meKey }),
  });
}

export const LEAGUE_LABEL = { women: "여자", men: "남자" } as const;
export const AFFILIATION_LABEL = { school: "학교", club: "클럽" } as const;
export const LEVEL_LABEL = { novice: "입문", beginner: "초급", intermediate: "중급", advanced: "상급" } as const;
export const HAND_LABEL = { right: "오른손", left: "왼손" } as const;

/** "여자 · 학교 · 경기 용인시" */
export function teamMeta(t: { league?: "men" | "women" | null; affiliation?: "school" | "club" | null; region?: string | null }) {
  return [t.league ? LEAGUE_LABEL[t.league] : null, t.affiliation ? AFFILIATION_LABEL[t.affiliation] : null, t.region]
    .filter(Boolean)
    .join(" · ");
}

/** "주장 · 왼손 · 중급", or "골리 · 중급" for goalies. */
export function memberMeta(m: Pick<Member, "title" | "player_role" | "dominant_hand" | "experience">) {
  return [m.title, m.player_role === "goalie" ? "골리" : m.dominant_hand ? HAND_LABEL[m.dominant_hand] : null, LEVEL_LABEL[m.experience]]
    .filter(Boolean)
    .join(" · ");
}

export function inviteLink(token: string): string {
  return `${window.location.origin}/invite?t=${encodeURIComponent(token)}`;
}

/** "LAX-7Q2M": capitals, the prefix added if it was left out. */
export function normalizeCode(input: string): string {
  const raw = input.trim().toUpperCase().replace(/\s+/g, "");
  if (/^[A-HJKMNP-Z2-9]{4}$/.test(raw)) return `LAX-${raw}`;
  return raw;
}
