const fs = require('fs');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();
const { Pool } = require('pg');
const { dbPath, uploadDir, saveUploadedFile } = require('../server/storage');

const sourcePath = process.env.SQLITE_PATH
    ? path.resolve(process.env.SQLITE_PATH)
    : dbPath;
const databaseUrl = process.env.DATABASE_URL;

function sqliteAll(sqlite, sql, params = []) {
    return new Promise((resolve, reject) => {
        sqlite.all(sql, params, (error, rows) => error ? reject(error) : resolve(rows || []));
    });
}

function createBackup() {
    if (!fs.existsSync(sourcePath)) throw new Error(`SQLite database not found: ${sourcePath}`);
    const backupDir = path.join(path.dirname(sourcePath), 'backups');
    fs.mkdirSync(backupDir, { recursive: true });
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupPath = path.join(backupDir, `league-pre-supabase-${timestamp}.db`);
    fs.copyFileSync(sourcePath, backupPath);
    return backupPath;
}

async function migrateImage(imageUrl, folder) {
    if (!imageUrl || !imageUrl.startsWith('/uploads/')) return imageUrl;
    if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) return imageUrl;
    const filename = path.basename(imageUrl);
    const localPath = path.join(uploadDir, filename);
    if (!fs.existsSync(localPath)) return imageUrl;
    const extension = path.extname(filename).toLowerCase();
    const mime = extension === '.png' ? 'image/png'
        : extension === '.webp' ? 'image/webp'
            : extension === '.gif' ? 'image/gif'
                : 'image/jpeg';
    return saveUploadedFile({
        originalname: filename,
        mimetype: mime,
        buffer: fs.readFileSync(localPath)
    }, folder);
}


async function main() {
    if (!databaseUrl) throw new Error('DATABASE_URL is required.');
    if (!fs.existsSync(sourcePath)) throw new Error(`SQLite database not found: ${sourcePath}`);

    const backupPath = createBackup();
    const sqlite = new sqlite3.Database(sourcePath, sqlite3.OPEN_READONLY);
    const pool = new Pool({
        connectionString: databaseUrl,
        ssl: process.env.PGSSLMODE === 'disable' ? false : { rejectUnauthorized: false },
        max: 5,
        connectionTimeoutMillis: 10000
    });

    const counts = {};
    const client = await pool.connect();

    try {
        const schemaPath = path.join(__dirname, '../supabase/schema.sql');
        await client.query(fs.readFileSync(schemaPath, 'utf8'));

        const tables = ['admins', 'faculties', 'groups', 'teams', 'players', 'matches', 'goals', 'player_awards'];
        const rows = {};
        for (const table of tables) rows[table] = await sqliteAll(sqlite, `SELECT * FROM ${table}`);

        await client.query('BEGIN');

        for (const row of rows.admins) {
            await client.query(`INSERT INTO admins(id, username, password_hash, name)
        VALUES($1,$2,$3,$4)
        ON CONFLICT(id) DO UPDATE SET username=EXCLUDED.username,password_hash=EXCLUDED.password_hash,name=EXCLUDED.name`,
                [row.id, row.username, row.password_hash, row.name]);
        }

        for (const row of rows.faculties) {
            await client.query(`INSERT INTO faculties(id, name, short_name, color)
        VALUES($1,$2,$3,$4)
        ON CONFLICT(id) DO UPDATE SET name=EXCLUDED.name,short_name=EXCLUDED.short_name,color=EXCLUDED.color`,
                [row.id, row.name, row.short_name, row.color]);
        }

        for (const row of rows.groups) {
            await client.query(`INSERT INTO groups(id, name, code)
        VALUES($1,$2,$3)
        ON CONFLICT(id) DO UPDATE SET name=EXCLUDED.name,code=EXCLUDED.code`,
                [row.id, row.name, row.code]);
        }

        for (const row of rows.teams) {
            const logo = await migrateImage(row.logo, 'teams');
            await client.query(`INSERT INTO teams(id, name, faculty_id, group_id, logo, description)
        VALUES($1,$2,$3,$4,$5,$6)
        ON CONFLICT(id) DO UPDATE SET name=EXCLUDED.name,faculty_id=EXCLUDED.faculty_id,group_id=EXCLUDED.group_id,logo=EXCLUDED.logo,description=EXCLUDED.description`,
                [row.id, row.name, row.faculty_id, row.group_id, logo, row.description]);
        }

        for (const row of rows.players) {
            const photo = await migrateImage(row.photo, 'players');
            await client.query(`INSERT INTO players(id, team_id, full_name, jersey_number, position, photo)
        VALUES($1,$2,$3,$4,$5,$6)
        ON CONFLICT(id) DO UPDATE SET team_id=EXCLUDED.team_id,full_name=EXCLUDED.full_name,jersey_number=EXCLUDED.jersey_number,position=EXCLUDED.position,photo=EXCLUDED.photo`,
                [row.id, row.team_id, row.full_name, row.jersey_number, row.position, photo]);
        }

        for (const row of rows.matches) {
            await client.query(`INSERT INTO matches(id, home_team_id, away_team_id, group_id, match_date, match_time, status, home_score, away_score)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)
        ON CONFLICT(id) DO UPDATE SET home_team_id=EXCLUDED.home_team_id,away_team_id=EXCLUDED.away_team_id,group_id=EXCLUDED.group_id,match_date=EXCLUDED.match_date,match_time=EXCLUDED.match_time,status=EXCLUDED.status,home_score=EXCLUDED.home_score,away_score=EXCLUDED.away_score`,
                [row.id, row.home_team_id, row.away_team_id, row.group_id, row.match_date, row.match_time, row.status, row.home_score, row.away_score]);
        }

        for (const row of rows.goals) {
            await client.query(`INSERT INTO goals(id, match_id, player_id, team_id, goal_count)
        VALUES($1,$2,$3,$4,$5)
        ON CONFLICT(id) DO UPDATE SET match_id=EXCLUDED.match_id,player_id=EXCLUDED.player_id,team_id=EXCLUDED.team_id,goal_count=EXCLUDED.goal_count`,
                [row.id, row.match_id, row.player_id, row.team_id, row.goal_count]);
        }

        for (const row of rows.player_awards) {
            await client.query(`INSERT INTO player_awards(id, match_id, player_id, award_type)
        VALUES($1,$2,$3,$4)
        ON CONFLICT(id) DO UPDATE SET match_id=EXCLUDED.match_id,player_id=EXCLUDED.player_id,award_type=EXCLUDED.award_type`,
                [row.id, row.match_id, row.player_id, row.award_type]);
        }

        await client.query('COMMIT');

        for (const table of tables) {
            await client.query(`SELECT setval(pg_get_serial_sequence('${table}', 'id'), COALESCE((SELECT MAX(id) FROM ${table}), 1), EXISTS (SELECT 1 FROM ${table}))`);
            counts[table] = rows[table].length;
        }
    } catch (error) {
        await client.query('ROLLBACK').catch(() => { });
        throw error;
    } finally {
        client.release();
    }

    await pool.end();
    await new Promise((resolve, reject) => sqlite.close(error => error ? reject(error) : resolve()));

    console.log(`SQLite backup: ${backupPath}`);
    console.log('PostgreSQL migration record counts:');
    for (const table of Object.keys(counts)) console.log(`  ${table}: ${counts[table]}`);
}

main().catch(error => {
    console.error('Migration failed:', error.message);
    process.exit(1);
});