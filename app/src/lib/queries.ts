import { useQuery } from "@tanstack/react-query";
import { useGlobalSearchParams } from "expo-router";

import { api, type DashboardQuery } from "./api";

export const keys = {
  teams: ["teams"] as const,
  team: (id: string) => ["team", id] as const,
  players: (teamId: string) => ["team", teamId, "players"] as const,
  matches: (teamId: string) => ["team", teamId, "matches"] as const,
  rules: (teamId: string) => ["team", teamId, "rules"] as const,
  ruleVersions: (teamId: string) => ["team", teamId, "rules", "versions"] as const,
  dashboard: (teamId: string, q: DashboardQuery) => ["team", teamId, "dashboard", q] as const,
  match: (id: string) => ["match", id] as const,
  fieldSheet: (id: string) => ["match", id, "field-sheet"] as const,
  history: (playerId: string) => ["player", playerId, "history"] as const,
  invite: (token: string) => ["invite", token] as const,
};

/** Team id from the route; every screen under /team/[teamId] has it. */
export function useTeamId(): string {
  const { teamId } = useGlobalSearchParams<{ teamId: string }>();
  return String(teamId);
}

export function useTeam() {
  const teamId = useTeamId();
  const q = useQuery({ queryKey: keys.team(teamId), queryFn: () => api.team(teamId) });
  return { ...q, teamId, isAdmin: q.data?.my_role === "admin" };
}

export const useTeams = () => useQuery({ queryKey: keys.teams, queryFn: api.teams });
export const usePlayers = (teamId: string) =>
  useQuery({ queryKey: keys.players(teamId), queryFn: () => api.players(teamId) });
export const useMatches = (teamId: string) =>
  useQuery({ queryKey: keys.matches(teamId), queryFn: () => api.matches(teamId) });
export const useMatch = (matchId: string) =>
  useQuery({ queryKey: keys.match(matchId), queryFn: () => api.match(matchId) });
export const useRules = (teamId: string) =>
  useQuery({ queryKey: keys.rules(teamId), queryFn: () => api.rules(teamId) });
