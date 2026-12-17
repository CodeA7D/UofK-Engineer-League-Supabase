const fs = require('fs');
const path = require('path');
const { AsyncLocalStorage } = require('async_hooks');
const sqlite3 = require('sqlite3').verbose();
const { Pool } = require('pg');
const { dbPath } = require('../storage');

const fixedFaculties = [
  'Agricultural Engineering',
  'Surveying Engineering',
  'Chemical Engineering',
  'Electrical Engineering',
  'Mining Engineering',
  'Mechanical Engineering',
  'Civil Engineering'
];

const isPostgres = Boolean(process.env.DATABASE_URL);
let sqlite = null;
let pool = null;
const transactionContext = new AsyncLocalStorage();

function toPostgresSql(sql) {
  let index = 0;
  return sql.replace(/\?/g, () => '$' + (++index));
}

if (isPostgres) {
  pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.PGSSLMODE === 'disable' ? false : { rejectUnauthorized: false },
    max: Number(process.env.DB_POOL_MAX || 10),
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000
  });
  pool.on('error', error => console.error('Unexpected PostgreSQL pool error:', error.message));
} else {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  sqlite = new sqlite3.Database(dbPath);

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
  fixed.forEach(([name, code]) => sqlite.run('INSERT OR IGNORE INTO groups(name, code) VALUES (?, ?)', [name, code]));
  fixedFaculties.forEach(name => sqlite.run(
    'INSERT OR IGNORE INTO faculties(name, short_name, color) VALUES (?, ?, ?)',
    [name, name.split(' ')[0], '#155EEF']
  ));
}

async function run(sql, params = []) {
  if (isPostgres) {
    const executor = transactionContext.getStore()?.client || pool;
    const result = await executor.query(toPostgresSql(sql), params);
    return { id: result.rows[0]?.id, changes: result.rowCount || 0 };
  }
  return new Promise((resolve, reject) => sqlite.run(sql, params, function (err) {
    if (err) reject(err); else resolve({ id: this.lastID, changes: this.changes });
  }));
}

async function get(sql, params = []) {
  if (isPostgres) {
    const executor = transactionContext.getStore()?.client || pool;
    const result = await executor.query(toPostgresSql(sql), params);
    return result.rows[0] || null;
  }
  return new Promise((resolve, reject) => sqlite.get(sql, params, (err, row) => err ? reject(err) : resolve(row || null)));
}

async function all(sql, params = []) {
  if (isPostgres) {
    const executor = transactionContext.getStore()?.client || pool;
    const result = await executor.query(toPostgresSql(sql), params);
    return result.rows;
  }
  return new Promise((resolve, reject) => sqlite.all(sql, params, (err, rows) => err ? reject(err) : resolve(rows || [])));
}

async function transaction(tasks) {
  if (isPostgres) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await transactionContext.run({ client }, async () => {
        for (const task of tasks) await task();
      });
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
    return;
  }
  return new Promise((resolve, reject) => {
    sqlite.serialize(async () => {
      try { await run('BEGIN'); for (const task of tasks) await task(); await run('COMMIT'); resolve(); }
      catch (error) { try { await run('ROLLBACK'); } catch (_) { } reject(error); }
    });
  });
}

async function init() {
  if (!isPostgres) return;
  await pool.query(`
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
      status VARCHAR(20) NOT NULL DEFAULT 'Upcoming' CHECK (status IN ('Upcoming','Completed','Cancelled')),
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
  `);
  const fixed = [['Group A', 'A'], ['Group B', 'B'], ['Group C', 'C'], ['Group D', 'D'], ['Group E', 'E'], ['Group F', 'F']];
  for (const [name, code] of fixed) {
    await pool.query('INSERT INTO groups(name, code) VALUES($1,$2) ON CONFLICT(code) DO UPDATE SET name=EXCLUDED.name', [name, code]);
  }
  for (const name of fixedFaculties) {
    await pool.query('INSERT INTO faculties(name, short_name, color) VALUES($1,$2,$3) ON CONFLICT(name) DO UPDATE SET short_name=EXCLUDED.short_name,color=EXCLUDED.color', [name, name.split(' ')[0], '#155EEF']);
  }

  await pool.query('CREATE INDEX IF NOT EXISTS idx_teams_group_id ON teams(group_id)');
  await pool.query('CREATE INDEX IF NOT EXISTS idx_players_team_id ON players(team_id)');
  await pool.query('CREATE INDEX IF NOT EXISTS idx_matches_status ON matches(status)');
  await pool.query('CREATE INDEX IF NOT EXISTS idx_goals_match_id ON goals(match_id)');
  await pool.query('CREATE INDEX IF NOT EXISTS idx_goals_player_id ON goals(player_id)');
}

async function close() {
  if (isPostgres && pool) await pool.end();
  if (!isPostgres && sqlite) sqlite.close();
}

module.exports = { sqlite, run, get, all, transaction, init, close, dbPath, fixedFaculties, isPostgres, pool };