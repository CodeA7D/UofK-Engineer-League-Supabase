CREATE TABLE IF NOT EXISTS admins (
  id BIGSERIAL PRIMARY KEY,
  username VARCHAR(255) UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  name VARCHAR(255) NOT NULL
);

CREATE TABLE IF NOT EXISTS faculties (
  id BIGSERIAL PRIMARY KEY,
  name VARCHAR(255) UNIQUE NOT NULL,
  short_name VARCHAR(255),
  color VARCHAR(255)
);

CREATE TABLE IF NOT EXISTS groups (
  id BIGSERIAL PRIMARY KEY,
  name VARCHAR(255) UNIQUE NOT NULL,
  code VARCHAR(255) UNIQUE NOT NULL
);

CREATE TABLE IF NOT EXISTS teams (
  id BIGSERIAL PRIMARY KEY,
  name VARCHAR(255) UNIQUE NOT NULL,
  faculty_id BIGINT NOT NULL REFERENCES faculties(id) ON DELETE RESTRICT,
  group_id BIGINT REFERENCES groups(id) ON DELETE SET NULL,
  logo TEXT,
  description TEXT
);

CREATE TABLE IF NOT EXISTS players (
  id BIGSERIAL PRIMARY KEY,
  team_id BIGINT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  full_name VARCHAR(255) NOT NULL,
  jersey_number INTEGER NOT NULL,
  position VARCHAR(2) NOT NULL CHECK (position IN ('GK','DF','MF','FW')),
  photo TEXT,
  UNIQUE(team_id, jersey_number)
);

CREATE TABLE IF NOT EXISTS matches (
  id BIGSERIAL PRIMARY KEY,
  home_team_id BIGINT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  away_team_id BIGINT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  group_id BIGINT REFERENCES groups(id) ON DELETE SET NULL,
  match_date TEXT NOT NULL,
  match_time TEXT NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'Upcoming'
    CHECK (status IN ('Upcoming','Completed','Cancelled')),
  home_score INTEGER,
  away_score INTEGER,
  CHECK (home_team_id != away_team_id)
);

CREATE TABLE IF NOT EXISTS goals (
  id BIGSERIAL PRIMARY KEY,
  match_id BIGINT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  team_id BIGINT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  goal_count INTEGER NOT NULL DEFAULT 1 CHECK (goal_count > 0)
);

CREATE TABLE IF NOT EXISTS player_awards (
  id BIGSERIAL PRIMARY KEY,
  match_id BIGINT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  award_type VARCHAR(255) NOT NULL,
  UNIQUE(match_id, award_type)
);

CREATE INDEX IF NOT EXISTS idx_teams_group_id ON teams(group_id);
CREATE INDEX IF NOT EXISTS idx_players_team_id ON players(team_id);
CREATE INDEX IF NOT EXISTS idx_matches_status ON matches(status);
CREATE INDEX IF NOT EXISTS idx_goals_match_id ON goals(match_id);
CREATE INDEX IF NOT EXISTS idx_goals_player_id ON goals(player_id);
