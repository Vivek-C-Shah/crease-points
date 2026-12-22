// Zod mirrors of backend/app/schemas.py and the dict-shaped responses in the routers.
// Responses are parsed with these, so a backend change shows up as a clear error.
// Each schema and its inferred type share a name on purpose.
/* eslint-disable @typescript-eslint/no-redeclare */
import { z } from "zod";

const id = z.string();
const nullableStr = z.string().nullable();

export const User = z.object({ id, phone: z.string(), name: nullableStr });
export type User = z.infer<typeof User>;

export const OtpStartOut = z.object({ phone: z.string(), sent: z.boolean(), dev_code: z.string().optional() });
export const AuthConfig = z.object({ login_mode: z.string(), sms: z.boolean(), apk_url: z.string().nullable() });
export const TokenOut = z.object({ access_token: z.string(), token_type: z.string(), user: User });

export const Role = z.enum(["admin", "member"]);
export type Role = z.infer<typeof Role>;

export const Team = z.object({
  id,
  name: z.string(),
  cricheroes_team_name: nullableStr,
  cricheroes_team_id: nullableStr,
});
export type Team = z.infer<typeof Team>;

// join_code: admins only, and only from the Cloudflare backend; null or missing otherwise.
export const MyTeam = Team.extend({ my_role: Role, my_player_id: id, join_code: z.string().nullish() });
export type MyTeam = z.infer<typeof MyTeam>;

export const Player = z.object({
  id,
  display_name: z.string(),
  cricheroes_player_id: nullableStr,
  aliases: z.array(z.string()),
  role: Role,
  user_id: id.nullable(),
});
export type Player = z.infer<typeof Player>;

export const Invite = z.object({
  token: z.string(),
  link: z.string(),
  whatsapp_url: z.string(),
  message: z.string(),
  expires_at: z.string(),
  max_uses: z.number(),
});
export type Invite = z.infer<typeof Invite>;

export const InvitePreview = z.object({
  team_id: id,
  team_name: z.string(),
  player_name: nullableStr,
  valid: z.boolean(),
});
export type InvitePreview = z.infer<typeof InvitePreview>;

export const MatchStatus = z.enum(["draft", "published"]);
export const Match = z.object({
  id,
  opponent: nullableStr,
  played_at: nullableStr,
  season: nullableStr,
  status: MatchStatus,
  source_url: nullableStr,
  cricheroes_match_id: nullableStr,
  fetched_at: nullableStr,
  published_at: nullableStr,
  ingest_warnings: z.array(z.string()),
});
export type Match = z.infer<typeof Match>;

export const Category = z.enum(["batting", "bowling", "fielding", "other"]);
export type Category = z.infer<typeof Category>;

export const LedgerRow = z.object({
  rule_id: z.string(),
  label: z.string(),
  units: z.number(),
  points: z.number(),
  source: z.string(),
  category: z.string(),
});
export type LedgerRow = z.infer<typeof LedgerRow>;

export const PlayerPoints = z.object({
  player_id: id,
  display_name: z.string(),
  total: z.number(),
  rows: z.array(LedgerRow),
  stats: z.record(z.string(), z.unknown()),
  overrides: z.record(z.string(), z.unknown()).optional().default({}),
});
export type PlayerPoints = z.infer<typeof PlayerPoints>;

export const ManualEvent = z.object({
  id,
  player_id: id,
  rule_id: z.string(),
  count: z.number(),
  note: nullableStr,
  created_at: z.string(),
});

export const ManualRuleRef = z.object({ id: z.string(), label: z.string(), points: z.number() }).loose();

export const MatchDetail = z.object({
  match: Match,
  players: z.array(PlayerPoints),
  events: z.array(ManualEvent),
  manual_rules: z.array(ManualRuleRef),
});
export type MatchDetail = z.infer<typeof MatchDetail>;

export const IngestResult = z.object({
  our_team: z.string().nullable(),
  opponent: z.string().nullable(),
  players: z.number(),
  new_players: z.unknown(),
  warnings: z.array(z.string()),
});
export type IngestResult = z.infer<typeof IngestResult>;

export const FieldSheet = z.object({
  match_id: id,
  status: MatchStatus,
  rules: z.array(z.object({ id: z.string(), label: z.string(), points: z.number() })),
  players: z.array(
    z.object({
      player_id: id,
      display_name: z.string(),
      played: z.boolean(),
      counts: z.record(z.string(), z.number()),
    }),
  ),
});
export type FieldSheet = z.infer<typeof FieldSheet>;

// Rules are free-form JSON validated by the server; keep the client permissive.
export const RuleCond = z.object({ metric: z.string(), op: z.string(), value: z.unknown() });
export const Rule = z
  .object({
    id: z.string(),
    label: z.string(),
    kind: z.enum(["threshold", "per_unit", "slab", "manual"]),
    points: z.number().optional(),
    metric: z.string().optional(),
    op: z.string().optional(),
    value: z.unknown().optional(),
    slabs: z.array(z.object({ min: z.number(), points: z.number() })).optional(),
    mode: z.string().optional(),
    when: z.array(RuleCond).optional(),
    replaces: z.string().optional(),
    enabled: z.boolean().optional(),
    category: z.string().optional(),
  })
  .loose();
export type Rule = z.infer<typeof Rule>;

export const Ruleset = z.object({
  id,
  version: z.number(),
  rules: z.object({ rules: z.array(Rule) }).loose(),
  is_active: z.boolean(),
  created_at: z.string(),
});
export type Ruleset = z.infer<typeof Ruleset>;

export const History = z.object({
  player: Player,
  matches: z.array(
    z.object({
      match_id: id,
      opponent: nullableStr,
      played_at: nullableStr,
      season: nullableStr,
      points: z.number(),
    }),
  ),
  total: z.number(),
});
export type History = z.infer<typeof History>;

const PlayerRef = z.object({ player_id: id, display_name: z.string() });
const Highlight = z
  .object({ label: z.string(), value: z.number(), players: z.array(PlayerRef) })
  .loose();

export const BoardRow = z.object({
  player_id: id,
  display_name: z.string(),
  points: z.number(),
  matches: z.number(),
  avg: z.number(),
  bonus: z.number(),
  penalties: z.number(),
  by_category: z.record(z.string(), z.number()),
  best_match: z
    .object({ match_id: id, opponent: nullableStr, date: z.string(), points: z.number() })
    .nullable(),
  rank: z.number(),
});
export type BoardRow = z.infer<typeof BoardRow>;

export const Dashboard = z.object({
  period: z.unknown(),
  months: z.array(z.string()),
  summary: z
    .object({
      matches: z.number(),
      players: z.number().optional(),
      total_points: z.number().optional(),
      bonus_points: z.number().optional(),
      penalty_points: z.number().optional(),
      avg_team_points_per_match: z.number().optional(),
    })
    .loose(),
  top3: z.array(BoardRow),
  leaderboard: z.array(BoardRow),
  by_category: z.record(z.string(), z.number()).optional().default({}),
  by_rule: z
    .array(
      z.object({
        rule_id: z.string(),
        label: z.string(),
        category: z.string(),
        points: z.number(),
        units: z.number(),
        players: z.number(),
      }),
    )
    .optional()
    .default([]),
  highlights: z.record(z.string(), Highlight).optional().default({}),
  matches: z
    .array(
      z.object({
        match_id: id,
        date: z.string(),
        opponent: nullableStr,
        status: z.string(),
        team_points: z.number(),
        mvp: z.object({ player_id: id, display_name: z.string(), points: z.number() }).nullable(),
      }),
    )
    .optional()
    .default([]),
});
export type Dashboard = z.infer<typeof Dashboard>;

// Scorecard payload sent to /ingest (mirrors backend/app/adapters/scorecard.py)
export const BatRow = z.object({
  name: z.string(),
  player_ref: z.string().nullable().optional(),
  dismissal: z.string().default(""),
  runs: z.number().default(0),
  balls: z.number().default(0),
  fours: z.number().default(0),
  sixes: z.number().default(0),
});
export const BowlRow = z.object({
  name: z.string(),
  player_ref: z.string().nullable().optional(),
  overs: z.union([z.string(), z.number()]).transform(String),
  maidens: z.number().default(0),
  runs: z.number().default(0),
  wickets: z.number().default(0),
  wides: z.number().default(0),
  no_balls: z.number().default(0),
});
export const Innings = z.object({
  batting_team: z.string(),
  bowling_team: z.string(),
  batting: z.array(BatRow).default([]),
  bowling: z.array(BowlRow).default([]),
  did_not_bat: z.array(z.string()).default([]),
});
export const ScorecardPayload = z.object({
  source: z.string().default("cricheroes"),
  match_ref: z.string().nullable().optional(),
  url: z.string().nullable().optional(),
  innings: z.array(Innings).min(1),
});
export type ScorecardPayload = z.infer<typeof ScorecardPayload>;
