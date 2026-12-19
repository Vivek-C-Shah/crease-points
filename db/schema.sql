-- Cricket team points app: PostgreSQL schema

CREATE TABLE users (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone       text UNIQUE NOT NULL,            -- E.164, verified by OTP
  name        text,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE teams (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name                 text NOT NULL,
  cricheroes_team_id   text,
  created_by           uuid NOT NULL REFERENCES users(id),
  created_at           timestamptz NOT NULL DEFAULT now()
);

-- A player can exist before they sign up (scorecard names arrive first).
CREATE TABLE players (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id               uuid NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  display_name          text NOT NULL,
  cricheroes_player_id  text,
  user_id               uuid REFERENCES users(id),   -- set when member claims profile
  role                  text NOT NULL DEFAULT 'member' CHECK (role IN ('admin','member')),
  joined_at             timestamptz,
  UNIQUE (team_id, cricheroes_player_id),
  UNIQUE (team_id, user_id)
);

CREATE TABLE invites (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id     uuid NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  token       text UNIQUE NOT NULL,          -- goes into the wa.me share link
  phone       text,                          -- optional: lock invite to one number
  player_id   uuid REFERENCES players(id),   -- optional: pre-map to a scorecard player
  created_by  uuid NOT NULL REFERENCES users(id),
  expires_at  timestamptz NOT NULL,
  max_uses    int NOT NULL DEFAULT 1,
  uses        int NOT NULL DEFAULT 0
);

-- Every rules edit creates a new version; published matches keep theirs.
CREATE TABLE rulesets (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id     uuid NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  version     int NOT NULL,
  rules       jsonb NOT NULL,                -- validated by engine.validate_ruleset
  is_active   boolean NOT NULL DEFAULT false,
  created_by  uuid NOT NULL REFERENCES users(id),
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (team_id, version)
);
CREATE UNIQUE INDEX one_active_ruleset ON rulesets(team_id) WHERE is_active;

CREATE TABLE matches (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id              uuid NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  cricheroes_match_id  text,
  source_url           text,
  opponent             text,
  played_at            date,
  season               text,
  status               text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published')),
  ruleset_id           uuid REFERENCES rulesets(id),   -- frozen on publish
  raw_scorecard        jsonb,                           -- last fetch, for re-parsing
  fetched_at           timestamptz,
  published_at         timestamptz,
  published_by         uuid REFERENCES users(id),
  UNIQUE (team_id, cricheroes_match_id)
);

-- Normalized per-player stats from the adapter (admin can correct them).
CREATE TABLE player_match_stats (
  match_id        uuid NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  player_id       uuid NOT NULL REFERENCES players(id),
  stats           jsonb NOT NULL,           -- engine.RAW_FIELDS
  edited_by       uuid REFERENCES users(id),
  PRIMARY KEY (match_id, player_id)
);

-- On-field events tagged by admins (dropped catch, misfield, brilliant catch, custom).
CREATE TABLE manual_events (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id    uuid NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  player_id   uuid NOT NULL REFERENCES players(id),
  rule_id     text NOT NULL,
  count       int NOT NULL DEFAULT 1 CHECK (count > 0),
  note        text,
  created_by  uuid NOT NULL REFERENCES users(id),
  created_at  timestamptz NOT NULL DEFAULT now(),
  deleted_at  timestamptz
);

-- Engine output. Fully regenerated on every rescore of a draft match.
CREATE TABLE points_ledger (
  id          bigserial PRIMARY KEY,
  match_id    uuid NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  player_id   uuid NOT NULL REFERENCES players(id),
  ruleset_id  uuid NOT NULL REFERENCES rulesets(id),
  rule_id     text NOT NULL,
  label       text NOT NULL,
  units       numeric NOT NULL,
  points      numeric NOT NULL,
  source      text NOT NULL CHECK (source IN ('auto','manual'))
);
CREATE INDEX ON points_ledger (player_id);
CREATE INDEX ON points_ledger (match_id);

CREATE TABLE audit_log (
  id        bigserial PRIMARY KEY,
  team_id   uuid NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  actor     uuid REFERENCES users(id),
  action    text NOT NULL,   -- rules.updated, match.refreshed, event.added, match.published ...
  payload   jsonb,
  at        timestamptz NOT NULL DEFAULT now()
);

CREATE VIEW leaderboard AS
SELECT m.team_id, m.season, l.player_id, p.display_name,
       SUM(l.points) AS points, COUNT(DISTINCT l.match_id) AS matches
FROM points_ledger l
JOIN matches m ON m.id = l.match_id AND m.status = 'published'
JOIN players p ON p.id = l.player_id
GROUP BY m.team_id, m.season, l.player_id, p.display_name;
