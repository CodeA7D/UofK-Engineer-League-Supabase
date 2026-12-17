const sqlite3 = require('sqlite3').verbose();
const { dbPath } = require('../storage');

const sqlite = new sqlite3.Database(dbPath);
const fixedFaculties = [
  'Agricultural Engineering',
  'Surveying Engineering',
  'Chemical Engineering',
  'Electrical Engineering',
  'Mining Engineering',
  'Mechanical Engineering',
  'Civil Engineering'
];

sqlite.exec(`
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS admins (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS faculties (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT UNIQUE NOT NULL,
  short_name TEXT,
  color TEXT
);
CREATE TABLE IF NOT EXISTS groups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT UNIQUE NOT NULL,
  code TEXT UNIQUE NOT NULL
);
CREATE TABLE IF NOT EXISTS teams (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT UNIQUE NOT NULL,
  faculty_id INTEGER NOT NULL,
  group_id INTEGER,
  logo TEXT,
  description TEXT,
  FOREIGN KEY(faculty_id) REFERENCES faculties(id) ON DELETE RESTRICT,
  FOREIGN KEY(group_id) REFERENCES groups(id) ON DELETE SET NULL
);
CREATE TABLE IF NOT EXISTS players (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  team_id INTEGER NOT NULL,
  full_name TEXT NOT NULL,
  jersey_number INTEGER NOT NULL,
  position TEXT NOT NULL CHECK(position IN ('GK','DF','MF','FW')),
  photo TEXT,
  UNIQUE(team_id, jersey_number),
  FOREIGN KEY(team_id) REFERENCES teams(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS matches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  home_team_id INTEGER NOT NULL,
  away_team_id INTEGER NOT NULL,
  group_id INTEGER,
  match_date TEXT NOT NULL,
  match_time TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Upcoming' CHECK(status IN ('Upcoming','Completed','Cancelled')),
  home_score INTEGER,
  away_score INTEGER,
  FOREIGN KEY(home_team_id) REFERENCES teams(id) ON DELETE CASCADE,
  FOREIGN KEY(away_team_id) REFERENCES teams(id) ON DELETE CASCADE,
  FOREIGN KEY(group_id) REFERENCES groups(id) ON DELETE SET NULL,
  CHECK(home_team_id != away_team_id)
);
CREATE TABLE IF NOT EXISTS goals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  match_id INTEGER NOT NULL,
  player_id INTEGER NOT NULL,
  team_id INTEGER NOT NULL,
  goal_count INTEGER NOT NULL DEFAULT 1 CHECK(goal_count > 0),
  FOREIGN KEY(match_id) REFERENCES matches(id) ON DELETE CASCADE,
  FOREIGN KEY(player_id) REFERENCES players(id) ON DELETE CASCADE,
  FOREIGN KEY(team_id) REFERENCES teams(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS player_awards (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  match_id INTEGER NOT NULL,
  player_id INTEGER NOT NULL,
  award_type TEXT NOT NULL,
  UNIQUE(match_id, award_type),
  FOREIGN KEY(match_id) REFERENCES matches(id) ON DELETE CASCADE,
  FOREIGN KEY(player_id) REFERENCES players(id) ON DELETE CASCADE
);
`);

const fixed = [['Group A', 'A'], ['Group B', 'B'], ['Group C', 'C'], ['Group D', 'D'], ['Group E', 'E'], ['Group F', 'F']];
fixed.forEach(([name, code]) => sqlite.run('INSERT OR IGNORE INTO groups(name, code) VALUES (?,?)', [name, code]));
fixedFaculties.forEach(name => sqlite.run(
  'INSERT OR IGNORE INTO faculties(name, short_name, color) VALUES (?, ?, ?)',
  [name, name.split(' ')[0], '#155EEF']
));

function run(sql, params = []) {
  return new Promise((resolve, reject) => sqlite.run(sql, params, function (err) {
    if (err) reject(err); else resolve({ id: this.lastID, changes: this.changes });
  }));
}
function get(sql, params = []) {
  return new Promise((resolve, reject) => sqlite.get(sql, params, (err, row) => err ? reject(err) : resolve(row)));
}
function all(sql, params = []) {
  return new Promise((resolve, reject) => sqlite.all(sql, params, (err, rows) => err ? reject(err) : resolve(rows)));
}
function transaction(tasks) {
  return new Promise((resolve, reject) => {
    sqlite.serialize(async () => {
      try { await run('BEGIN'); for (const task of tasks) await task(); await run('COMMIT'); resolve(); }
      catch (e) { try { await run('ROLLBACK'); } catch (_) { } reject(e); }
    });
  });
}

module.exports = { sqlite, run, get, all, transaction, dbPath, fixedFaculties };
