-- CreasePoints on Cloudflare D1 (SQLite). Mirrors backend/app/models.py.
-- Ids are UUID strings, times are ISO 8601 UTC strings, JSON columns hold JSON text.

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  phone TEXT NOT NULL UNIQUE,
  name TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE otp_codes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  phone TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  used INTEGER NOT NULL DEFAULT 0,
  -- Team the code was requested for (team code or invite); new users join it on sign-in.
  team_id TEXT
);
CREATE INDEX ix_otp_phone ON otp_codes (phone);

CREATE TABLE teams (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  cricheroes_team_name TEXT,
  cricheroes_team_id TEXT,
  -- Secret the admin shares on WhatsApp; needed to sign in when LOGIN_MODE is team_code.
  join_code TEXT UNIQUE,
  created_by TEXT NOT NULL REFERENCES users (id),
  created_at TEXT NOT NULL
);

CREATE TABLE players (
  id TEXT PRIMARY KEY,
  team_id TEXT NOT NULL REFERENCES teams (id) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  cricheroes_player_id TEXT,
  aliases TEXT NOT NULL DEFAULT '[]',
  user_id TEXT REFERENCES users (id),
  role TEXT NOT NULL DEFAULT 'member',
  joined_at TEXT,
  UNIQUE (team_id, user_id)
);
CREATE INDEX ix_players_team ON players (team_id);
CREATE INDEX ix_players_team_ref ON players (team_id, cricheroes_player_id);

CREATE TABLE invites (
  id TEXT PRIMARY KEY,
  team_id TEXT NOT NULL REFERENCES teams (id) ON DELETE CASCADE,
  token TEXT NOT NULL UNIQUE,
  phone TEXT,
  player_id TEXT REFERENCES players (id) ON DELETE SET NULL,
  created_by TEXT NOT NULL REFERENCES users (id),
  expires_at TEXT NOT NULL,
  max_uses INTEGER NOT NULL DEFAULT 1,
  uses INTEGER NOT NULL DEFAULT 0,
  revoked INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX ix_invites_team ON invites (team_id);

CREATE TABLE rulesets (
  id TEXT PRIMARY KEY,
  team_id TEXT NOT NULL REFERENCES teams (id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  rules TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL REFERENCES users (id),
  created_at TEXT NOT NULL,
  UNIQUE (team_id, version)
);
CREATE INDEX ix_rulesets_team ON rulesets (team_id);

CREATE TABLE matches (
  id TEXT PRIMARY KEY,
  team_id TEXT NOT NULL REFERENCES teams (id) ON DELETE CASCADE,
  cricheroes_match_id TEXT,
  source_url TEXT,
  opponent TEXT,
  played_at TEXT,
  season TEXT,
  status TEXT NOT NULL DEFAULT 'draft',
  ruleset_id TEXT REFERENCES rulesets (id),
  raw_scorecard TEXT,
  ingest_warnings TEXT NOT NULL DEFAULT '[]',
  fetched_at TEXT,
  published_at TEXT,
  published_by TEXT REFERENCES users (id),
  created_at TEXT NOT NULL
);
CREATE INDEX ix_matches_team ON matches (team_id);
CREATE INDEX ix_matches_season ON matches (season);

CREATE TABLE player_match_stats (
  match_id TEXT NOT NULL REFERENCES matches (id) ON DELETE CASCADE,
  player_id TEXT NOT NULL REFERENCES players (id) ON DELETE CASCADE,
  stats TEXT NOT NULL DEFAULT '{}',
  overrides TEXT NOT NULL DEFAULT '{}',
  edited_by TEXT REFERENCES users (id),
  PRIMARY KEY (match_id, player_id)
);

CREATE TABLE manual_events (
  id TEXT PRIMARY KEY,
  match_id TEXT NOT NULL REFERENCES matches (id) ON DELETE CASCADE,
  player_id TEXT NOT NULL REFERENCES players (id) ON DELETE CASCADE,
  rule_id TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 1,
  note TEXT,
  created_by TEXT NOT NULL REFERENCES users (id),
  created_at TEXT NOT NULL
);
CREATE INDEX ix_events_match ON manual_events (match_id);

CREATE TABLE points_ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  match_id TEXT NOT NULL REFERENCES matches (id) ON DELETE CASCADE,
  player_id TEXT NOT NULL REFERENCES players (id) ON DELETE CASCADE,
  ruleset_id TEXT NOT NULL REFERENCES rulesets (id),
  rule_id TEXT NOT NULL,
  label TEXT NOT NULL,
  units REAL NOT NULL,
  points REAL NOT NULL,
  source TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'other'
);
CREATE INDEX ix_ledger_match ON points_ledger (match_id);
CREATE INDEX ix_ledger_player ON points_ledger (player_id);

CREATE TABLE audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  team_id TEXT NOT NULL REFERENCES teams (id) ON DELETE CASCADE,
  actor TEXT REFERENCES users (id),
  action TEXT NOT NULL,
  payload TEXT,
  at TEXT NOT NULL
);
CREATE INDEX ix_audit_team ON audit_log (team_id);
