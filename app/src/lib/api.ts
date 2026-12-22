// Typed client for the CreasePoints API. Every response is parsed with its Zod schema.
import { z } from "zod";

import * as S from "./schemas";

// Set EXPO_PUBLIC_API_URL in app/.env.local. On a phone, use your laptop's LAN IP
// (http://192.168.x.x:8000), not localhost.
export const API_URL = (process.env.EXPO_PUBLIC_API_URL || "http://localhost:8000").replace(/\/$/, "");

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/** FastAPI sends {detail: "text"} or {detail: [{loc, msg}]} for validation errors. */
export function errorMessage(body: unknown, status: number): string {
  const detail = (body as { detail?: unknown } | null)?.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    return detail
      .map((d: { loc?: unknown[]; msg?: string }) => {
        const field = (d.loc || []).filter((p) => p !== "body").join(".");
        return field ? `${field}: ${d.msg}` : d.msg;
      })
      .join("\n");
  }
  if (status === 0) return "Can't reach the server. Check your connection.";
  return `Request failed (${status})`;
}

let token: string | null = null;
let onUnauthorized: (() => void) | null = null;

export function setToken(t: string | null) {
  token = t;
}
export function setUnauthorizedHandler(fn: (() => void) | null) {
  onUnauthorized = fn;
}

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

async function request<T>(method: Method, path: string, schema: z.ZodType<T> | null, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(API_URL + path, {
      method,
      headers: {
        Accept: "application/json",
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, errorMessage(null, 0));
  }
  const text = await res.text();
  const json = text ? safeJson(text) : null;
  if (!res.ok) {
    if (res.status === 401 && token) onUnauthorized?.();
    throw new ApiError(res.status, errorMessage(json, res.status));
  }
  if (!schema) return json as T;
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    console.warn(`Unexpected response from ${method} ${path}`, parsed.error.issues);
    throw new ApiError(res.status, "The server sent something unexpected. Is the app up to date?");
  }
  return parsed.data;
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function qs(params: Record<string, string | boolean | undefined | null>): string {
  const parts = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== "")
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  return parts.length ? `?${parts.join("&")}` : "";
}

export type DashboardQuery = {
  month?: string;
  from_date?: string;
  to_date?: string;
  season?: string;
  include_drafts?: boolean;
};

export const api = {
  // auth
  // team_code / invite_token are needed when the server runs with LOGIN_MODE=team_code.
  otpStart: (phone: string, codes: { team_code?: string; invite_token?: string } = {}) =>
    request("POST", "/auth/otp/start", S.OtpStartOut, { phone, ...codes }),
  otpVerify: (phone: string, code: string, name?: string) =>
    request("POST", "/auth/otp/verify", S.TokenOut, { phone, code, name: name || undefined }),
  me: () => request("GET", "/auth/me", S.User),
  authConfig: () => request("GET", "/auth/config", S.AuthConfig),
  updateMe: (name: string) => request("PATCH", "/auth/me", S.User, { name }),

  // teams
  teams: () => request("GET", "/teams", z.array(S.MyTeam)),
  team: (teamId: string) => request("GET", `/teams/${teamId}`, S.MyTeam),
  createTeam: (body: { name: string; cricheroes_team_name?: string | null }) =>
    request("POST", "/teams", S.MyTeam, body),
  updateTeam: (teamId: string, body: { name?: string; cricheroes_team_name?: string | null }) =>
    request("PATCH", `/teams/${teamId}`, S.Team, body),
  rotateJoinCode: (teamId: string) => request("POST", `/teams/${teamId}/join-code`, S.MyTeam),
  leaveTeam: (teamId: string) => request("POST", `/teams/${teamId}/leave`, null),

  // players
  players: (teamId: string) => request("GET", `/teams/${teamId}/players`, z.array(S.Player)),
  addPlayer: (teamId: string, display_name: string) =>
    request("POST", `/teams/${teamId}/players`, S.Player, { display_name }),
  updatePlayer: (
    playerId: string,
    body: { display_name?: string; role?: S.Role; aliases?: string[]; cricheroes_player_id?: string | null },
  ) => request("PATCH", `/players/${playerId}`, S.Player, body),
  mergePlayers: (teamId: string, from_player_id: string, into_player_id: string) =>
    request("POST", `/teams/${teamId}/players/merge`, S.Player, { from_player_id, into_player_id }),
  claimPlayer: (playerId: string) => request("POST", `/players/${playerId}/claim`, S.Player),
  history: (playerId: string) => request("GET", `/players/${playerId}/history`, S.History),

  // invites
  createInvite: (teamId: string, body: { phone?: string; max_uses?: number; expires_in_hours?: number }) =>
    request("POST", `/teams/${teamId}/invites`, S.Invite, body),
  previewInvite: (token: string) => request("GET", `/invites/${encodeURIComponent(token)}`, S.InvitePreview),
  acceptInvite: (token: string) => request("POST", `/invites/${encodeURIComponent(token)}/accept`, S.MyTeam, {}),
  revokeInvite: (teamId: string, token: string) =>
    request("DELETE", `/teams/${teamId}/invites/${encodeURIComponent(token)}`, null),

  // matches
  matches: (teamId: string) => request("GET", `/teams/${teamId}/matches`, z.array(S.Match)),
  createMatch: (
    teamId: string,
    body: { opponent?: string; played_at?: string; season?: string; source_url?: string },
  ) => request("POST", `/teams/${teamId}/matches`, S.Match, body),
  match: (matchId: string) => request("GET", `/matches/${matchId}`, S.MatchDetail),
  updateMatch: (
    matchId: string,
    body: { opponent?: string | null; played_at?: string | null; season?: string | null; source_url?: string | null },
  ) => request("PATCH", `/matches/${matchId}`, S.Match, body),
  deleteMatch: (matchId: string) => request("DELETE", `/matches/${matchId}`, null),
  ingest: (matchId: string, payload: S.ScorecardPayload, our_team?: string) =>
    request("POST", `/matches/${matchId}/ingest`, S.IngestResult, { payload, our_team: our_team || undefined }),
  capture: (matchId: string, body: { url?: string; title?: string; html: string; extracted?: unknown }) =>
    request("POST", `/matches/${matchId}/capture`, z.object({ saved: z.string() }), body),
  overrideStats: (matchId: string, playerId: string, overrides: Record<string, number | boolean>) =>
    request("PUT", `/matches/${matchId}/stats/${playerId}`, null, { overrides }),
  publish: (matchId: string) => request("POST", `/matches/${matchId}/publish`, S.Match),
  reopen: (matchId: string) => request("POST", `/matches/${matchId}/reopen`, S.Match),
  rescore: (matchId: string, useActiveRules: boolean) =>
    request("POST", `/matches/${matchId}/rescore${qs({ use_active_rules: useActiveRules })}`, S.Match),
  fieldSheet: (matchId: string) => request("GET", `/matches/${matchId}/field-sheet`, S.FieldSheet),
  saveFieldSheet: (matchId: string, counts: Record<string, Record<string, number>>) =>
    request("PUT", `/matches/${matchId}/field-sheet`, S.FieldSheet, { counts }),

  // rules
  rules: (teamId: string) => request("GET", `/teams/${teamId}/rules`, S.Ruleset),
  ruleVersions: (teamId: string) => request("GET", `/teams/${teamId}/rules/versions`, z.array(S.Ruleset)),
  saveRules: (teamId: string, rules: Record<string, unknown>) =>
    request("PUT", `/teams/${teamId}/rules`, S.Ruleset, { rules }),
  resetRules: (teamId: string) => request("POST", `/teams/${teamId}/rules/reset`, S.Ruleset),

  // dashboard
  dashboard: (teamId: string, q: DashboardQuery) =>
    request("GET", `/teams/${teamId}/dashboard${qs(q)}`, S.Dashboard),
};
