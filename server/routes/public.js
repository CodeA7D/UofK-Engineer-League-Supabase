const express = require('express');
const db = require('../database/db');
const router = express.Router();

router.get('/stats', async (req, res, next) => {
    try {
        const teams = await db.get('SELECT COUNT(*) count FROM teams');
        const matches = await db.get('SELECT COUNT(*) count FROM matches');
        const faculties = await db.get('SELECT COUNT(DISTINCT faculty_id) count FROM teams');
        res.json({ teams: teams.count, groups: 6, matches: matches.count, faculties: faculties.count });
    } catch (e) { next(e); }
});
router.get('/groups', async (req, res, next) => {
    try {
        const groups = await db.all('SELECT id,name,code FROM groups ORDER BY code');
        for (const g of groups) g.teams = await db.all(`SELECT t.id,t.name,t.logo,f.name faculty FROM teams t JOIN faculties f ON f.id=t.faculty_id WHERE t.group_id=? ORDER BY t.name`, [g.id]);
        res.json(groups);
    } catch (e) { next(e); }
});
router.get('/teams', async (req, res, next) => {
    try {
        const rows = await db.all(`SELECT t.*,f.name faculty,g.name "group" FROM teams t JOIN faculties f ON f.id=t.faculty_id LEFT JOIN groups g ON g.id=t.group_id ORDER BY t.name`);
        res.json(rows);
    } catch (e) { next(e); }
});
router.get('/teams/:id', async (req, res, next) => {
    try {
        const team = await db.get(`SELECT t.*,f.name faculty,g.name "group" FROM teams t JOIN faculties f ON f.id=t.faculty_id LEFT JOIN groups g ON g.id=t.group_id WHERE t.id=?`, [req.params.id]);
        if (!team) return res.status(404).json({ error: 'Team not found' });
        team.players = await db.all('SELECT * FROM players WHERE team_id=? ORDER BY jersey_number', [team.id]);
        res.json(team);
    } catch (e) { next(e); }
});
router.get('/players', async (req, res, next) => {
    try {
        const players = await db.all(`SELECT p.id,p.full_name,p.photo,p.position,p.jersey_number,
          t.id team_id,t.name team,t.logo team_logo,f.name faculty,
          COALESCE(SUM(CASE WHEN m.status='Completed' THEN g.goal_count ELSE 0 END),0) goals
          FROM players p JOIN teams t ON t.id=p.team_id JOIN faculties f ON f.id=t.faculty_id
          LEFT JOIN goals g ON g.player_id=p.id LEFT JOIN matches m ON m.id=g.match_id
          GROUP BY p.id,p.full_name,p.photo,p.position,p.jersey_number,t.id,t.name,t.logo,f.name
          ORDER BY t.name,p.jersey_number,p.full_name`);
        res.json(players);
    } catch (e) { next(e); }
});
router.get('/matches', async (req, res, next) => {
    try {
        const { status, group } = req.query;
        let sql = `SELECT m.*,ht.name home_team,ht.logo home_logo,at.name away_team,at.logo away_logo,g.name "group",
                    (SELECT p.full_name FROM player_awards pa JOIN players p ON p.id=pa.player_id WHERE pa.match_id=m.id AND pa.award_type='MAN_OF_THE_MATCH' LIMIT 1) man_of_match
      FROM matches m JOIN teams ht ON ht.id=m.home_team_id JOIN teams at ON at.id=m.away_team_id LEFT JOIN groups g ON g.id=m.group_id WHERE 1=1`;
        const params = [];
        if (status) { sql += ' AND m.status=?'; params.push(status); }
        if (group) { sql += ' AND g.code=?'; params.push(group); }
        sql += ' ORDER BY m.match_date ASC,m.match_time ASC';
        res.json(await db.all(sql, params));
    } catch (e) { next(e); }
});
router.get('/recent-results', async (req, res, next) => {
    try {
        const rows = await db.all(`SELECT m.*,ht.name home_team,ht.logo home_logo,at.name away_team,at.logo away_logo,g.name "group",
                    (SELECT p.full_name FROM player_awards pa JOIN players p ON p.id=pa.player_id WHERE pa.match_id=m.id AND pa.award_type='MAN_OF_THE_MATCH' LIMIT 1) man_of_match
      FROM matches m JOIN teams ht ON ht.id=m.home_team_id JOIN teams at ON at.id=m.away_team_id LEFT JOIN groups g ON g.id=m.group_id
      WHERE m.status='Completed' ORDER BY m.match_date DESC,m.match_time DESC LIMIT 5`);
        res.json(rows);
    } catch (e) { next(e); }
});
router.get('/standings', async (req, res, next) => {
    try {
        const groups = await db.all('SELECT id,name,code FROM groups ORDER BY code');
        for (const g of groups) {
            const teams = await db.all('SELECT id,name,logo FROM teams WHERE group_id=? ORDER BY name', [g.id]);
            g.table = teams.map(t => ({ teamId: t.id, team: t.name, logo: t.logo, played: 0, won: 0, drawn: 0, lost: 0, gf: 0, ga: 0, gd: 0, pts: 0 }));
            const map = new Map(g.table.map(r => [r.teamId, r]));
            const matches = await db.all(`SELECT * FROM matches WHERE group_id=? AND status='Completed'`, [g.id]);
            for (const m of matches) {
                const h = map.get(m.home_team_id), a = map.get(m.away_team_id); if (!h || !a) continue;
                h.played++; a.played++; h.gf += m.home_score || 0; h.ga += m.away_score || 0; a.gf += m.away_score || 0; a.ga += m.home_score || 0;
                if (m.home_score > m.away_score) { h.won++; h.pts += 3; a.lost++; }
                else if (m.home_score < m.away_score) { a.won++; a.pts += 3; h.lost++; }
                else { h.drawn++; h.pts++; a.drawn++; a.pts++; }
            }
            g.table.forEach(r => r.gd = r.gf - r.ga);
            g.table.sort((a, b) => b.pts - a.pts || b.gd - a.gd || b.gf - a.gf || a.team.localeCompare(b.team));
        }
        res.json(groups);
    } catch (e) { next(e); }
});
router.get('/top-scorers', async (req, res, next) => {
    try {
        const rows = await db.all(`SELECT p.id,p.full_name,p.photo,p.position,p.jersey_number,t.name team,t.logo,f.name faculty,SUM(g.goal_count) goals
            FROM goals g JOIN matches m ON m.id=g.match_id JOIN players p ON p.id=g.player_id JOIN teams t ON t.id=p.team_id JOIN faculties f ON f.id=t.faculty_id
            WHERE m.status='Completed'
      GROUP BY p.id,p.full_name,p.photo,p.position,p.jersey_number,t.name,t.logo,f.name ORDER BY goals DESC,p.full_name ASC`);
        res.json(rows);
    } catch (e) { next(e); }
});
router.get('/faculties', async (req, res, next) => { try { res.json(await db.all('SELECT * FROM faculties ORDER BY name')); } catch (e) { next(e) } });

module.exports = router;
