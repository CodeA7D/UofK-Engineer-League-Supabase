const { Pool } = require('pg');

async function main() {
    if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required.');
    const pool = new Pool({
        connectionString: process.env.DATABASE_URL,
        ssl: process.env.PGSSLMODE === 'disable' ? false : { rejectUnauthorized: false },
        max: 5,
        connectionTimeoutMillis: 10000
    });

    try {
        const tables = ['admins', 'faculties', 'groups', 'teams', 'players', 'matches', 'goals', 'player_awards'];
        const counts = {};
        for (const table of tables) {
            const result = await pool.query(`SELECT COUNT(*)::int AS count FROM ${table}`);
            counts[table] = result.rows[0].count;
        }

        const orphanChecks = await pool.query(`
      SELECT
        (SELECT COUNT(*) FROM teams t LEFT JOIN faculties f ON f.id=t.faculty_id WHERE f.id IS NULL) AS teams_missing_faculty,
        (SELECT COUNT(*) FROM teams t LEFT JOIN groups g ON g.id=t.group_id WHERE t.group_id IS NOT NULL AND g.id IS NULL) AS teams_missing_group,
        (SELECT COUNT(*) FROM players p LEFT JOIN teams t ON t.id=p.team_id WHERE t.id IS NULL) AS players_missing_team,
        (SELECT COUNT(*) FROM matches m LEFT JOIN teams h ON h.id=m.home_team_id WHERE h.id IS NULL) AS matches_missing_home,
        (SELECT COUNT(*) FROM matches m LEFT JOIN teams a ON a.id=m.away_team_id WHERE a.id IS NULL) AS matches_missing_away,
        (SELECT COUNT(*) FROM goals g LEFT JOIN matches m ON m.id=g.match_id WHERE m.id IS NULL) AS goals_missing_match,
        (SELECT COUNT(*) FROM player_awards a LEFT JOIN matches m ON m.id=a.match_id WHERE m.id IS NULL) AS awards_missing_match
    `);

        const duplicatePlayers = await pool.query(`
      SELECT COUNT(*)::int AS count
      FROM (
        SELECT team_id, jersey_number
        FROM players
        GROUP BY team_id, jersey_number
        HAVING COUNT(*) > 1
      ) duplicate_teams
    `);

        console.log(JSON.stringify({
            counts,
            orphanChecks: orphanChecks.rows[0],
            duplicateTeamJerseyNumbers: duplicatePlayers.rows[0].count
        }, null, 2));

        const errors = Object.values(orphanChecks.rows[0]).some(count => Number(count) > 0);
        if (errors || duplicatePlayers.rows[0].count > 0) process.exitCode = 2;
    } finally {
        await pool.end();
    }
}

main().catch(error => {
    console.error('PostgreSQL verification failed:', error.message);
    process.exit(1);
});