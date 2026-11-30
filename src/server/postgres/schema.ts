export const POSTGRES_SCHEMA = `
CREATE TABLE IF NOT EXISTS admins (
  id uuid PRIMARY KEY,
  username text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token text PRIMARY KEY,
  admin_id uuid NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_admin_idx ON sessions (admin_id);
CREATE TABLE IF NOT EXISTS user_roles (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
  role text NOT NULL,
  UNIQUE (user_id, role)
);
CREATE TABLE IF NOT EXISTS levels (
  id uuid PRIMARY KEY,
  rank integer NOT NULL UNIQUE,
  name text NOT NULL,
  min_goals integer NOT NULL DEFAULT 0,
  min_assists integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (
  id integer PRIMARY KEY CHECK (id = 1),
  goal_points integer NOT NULL DEFAULT 3,
  assist_points integer NOT NULL DEFAULT 2,
  updated_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS seasons (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  started_at timestamptz NOT NULL,
  ended_at timestamptz,
  is_current boolean NOT NULL DEFAULT true
);
CREATE UNIQUE INDEX IF NOT EXISTS seasons_one_current ON seasons (is_current) WHERE is_current;
CREATE TABLE IF NOT EXISTS players (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  nickname text NOT NULL,
  photo_url text,
  position text NOT NULL DEFAULT 'meia',
  shirt_number integer,
  level_rank integer NOT NULL DEFAULT 1,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL,
  base_goals integer NOT NULL DEFAULT 0,
  base_assists integer NOT NULL DEFAULT 0,
  roster_order integer NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS matches (
  id uuid PRIMARY KEY,
  season_id uuid NOT NULL REFERENCES seasons(id) ON DELETE CASCADE,
  played_at date NOT NULL,
  team_a_name text NOT NULL DEFAULT 'Amarelo',
  team_b_name text NOT NULL DEFAULT 'Verde',
  status text NOT NULL DEFAULT 'live' CHECK (status IN ('live','finished')),
  clock_started_at timestamptz,
  clock_offset_seconds integer NOT NULL DEFAULT 0,
  winner text CHECK (winner IN ('A','B','draw')),
  created_at timestamptz NOT NULL,
  finished_at timestamptz
);
CREATE INDEX IF NOT EXISTS matches_season_idx ON matches (season_id);
CREATE TABLE IF NOT EXISTS match_players (
  match_id uuid NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  player_id uuid NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  team text NOT NULL CHECK (team IN ('A','B')),
  PRIMARY KEY (match_id, player_id)
);
CREATE INDEX IF NOT EXISTS match_players_player_idx ON match_players (player_id);
CREATE TABLE IF NOT EXISTS match_events (
  id uuid PRIMARY KEY,
  match_id uuid NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  season_id uuid REFERENCES seasons(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('goal','own_goal','yellow','red')),
  team text NOT NULL CHECK (team IN ('A','B')),
  player_id uuid REFERENCES players(id) ON DELETE SET NULL,
  assist_player_id uuid REFERENCES players(id) ON DELETE SET NULL,
  minute integer,
  created_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS match_events_match_idx ON match_events (match_id);
CREATE INDEX IF NOT EXISTS match_events_player_idx ON match_events (player_id);
CREATE INDEX IF NOT EXISTS match_events_assist_idx ON match_events (assist_player_id);
CREATE INDEX IF NOT EXISTS match_events_season_idx ON match_events (season_id);
CREATE TABLE IF NOT EXISTS level_changes (
  id uuid PRIMARY KEY,
  player_id uuid NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  from_rank integer NOT NULL,
  to_rank integer NOT NULL,
  reason text,
  created_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS level_changes_player_idx ON level_changes (player_id);
CREATE TABLE IF NOT EXISTS match_days (
  id uuid PRIMARY KEY,
  season_id uuid NOT NULL REFERENCES seasons(id) ON DELETE CASCADE,
  played_on date NOT NULL,
  status text NOT NULL CHECK (status IN ('open','closed')),
  created_at timestamptz NOT NULL,
  closed_at timestamptz
);
CREATE INDEX IF NOT EXISTS match_days_season_idx ON match_days (season_id);
CREATE UNIQUE INDEX IF NOT EXISTS match_days_one_open ON match_days (status) WHERE status = 'open';
CREATE TABLE IF NOT EXISTS day_teams (
  id uuid PRIMARY KEY,
  day_id uuid NOT NULL REFERENCES match_days(id) ON DELETE CASCADE,
  slot integer NOT NULL CHECK (slot BETWEEN 1 AND 4),
  name text NOT NULL,
  UNIQUE (day_id, slot)
);
CREATE TABLE IF NOT EXISTS day_players (
  day_id uuid NOT NULL REFERENCES match_days(id) ON DELETE CASCADE,
  team_id uuid NOT NULL REFERENCES day_teams(id) ON DELETE CASCADE,
  player_id uuid NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  PRIMARY KEY (day_id, player_id)
);
CREATE INDEX IF NOT EXISTS day_players_team_idx ON day_players (team_id);
CREATE INDEX IF NOT EXISTS day_players_player_idx ON day_players (player_id);
CREATE TABLE IF NOT EXISTS app_meta (
  key text PRIMARY KEY,
  value text NOT NULL
);
CREATE TABLE IF NOT EXISTS change_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  revision integer NOT NULL,
  table_name text NOT NULL,
  event text NOT NULL,
  row_json text NOT NULL
);
CREATE INDEX IF NOT EXISTS change_log_revision_idx ON change_log (revision);
CREATE TABLE IF NOT EXISTS login_logs (
  id uuid PRIMARY KEY,
  username text NOT NULL,
  logged_at timestamptz NOT NULL,
  ok boolean NOT NULL,
  ip text
);
CREATE INDEX IF NOT EXISTS login_logs_logged_at_idx ON login_logs (logged_at);
`;
