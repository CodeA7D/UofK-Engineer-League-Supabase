const express = require('express');
const multer = require('multer');
const db = require('../database/db');
const { uploadDir, supabase, saveUploadedFile, deleteUploadedFile } = require('../storage');
const requireAdmin = require('../middleware/auth');
const router = express.Router();
router.use(requireAdmin);

const upload = multer({
    storage: supabase
        ? multer.memoryStorage()
        : multer.diskStorage({
            destination: uploadDir,
            filename: (req, file, cb) => cb(null, Date.now() + '-' + file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_'))
        }),
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
        if (/^image\//.test(file.mimetype)) return cb(null, true);
        cb(Object.assign(new Error('Only image files are allowed'), { status: 415 }));
    }
});

router.get('/overview', async (req, res, next) => {
    try {
        const [teams, players, matches, completed, upcoming, groups] = await Promise.all([
            db.get('SELECT COUNT(*) c FROM teams'), db.get('SELECT COUNT(*) c FROM players'), db.get('SELECT COUNT(*) c FROM matches'),
            db.get("SELECT COUNT(*) c FROM matches WHERE status='Completed'"), db.get("SELECT COUNT(*) c FROM matches WHERE status='Upcoming'"),
            db.get('SELECT COUNT(*) c FROM groups')]);
        res.json({ teams: teams.c, players: players.c, matches: matches.c, completed: completed.c, upcoming: upcoming.c, groups: groups.c });
    } catch (e) { next(e) }
});
router.get('/groups', async (req, res, next) => { try { const g = await db.all('SELECT * FROM groups ORDER BY code'); for (const x of g) x.teams = await db.all('SELECT t.*,f.name faculty FROM teams t JOIN faculties f ON f.id=t.faculty_id WHERE t.group_id=? ORDER BY t.name', [x.id]); res.json(g) } catch (e) { next(e) } });
router.put('/groups/:id', async (req, res, next) => { try { const name = String(req.body.name || '').trim(); if (!name) throw Object.assign(new Error('Group name is required'), { status: 400 }); const result = await db.run('UPDATE groups SET name=? WHERE id=?', [name, req.params.id]); if (!result.changes) return res.status(404).json({ error: 'Group not found' }); res.json({ ok: true }) } catch (e) { next(e) } });
router.get('/faculties', async (req, res, next) => { try { res.json(await db.all('SELECT * FROM faculties ORDER BY name')) } catch (e) { next(e) } });
router.get('/teams', async (req, res, next) => { try { res.json(await db.all(`SELECT t.*,f.name faculty,g.name "group" FROM teams t JOIN faculties f ON f.id=t.faculty_id LEFT JOIN groups g ON g.id=t.group_id ORDER BY t.name`)) } catch (e) { next(e) } });
router.post('/teams', upload.single('logo'), async (req, res, next) => {
    try {
        const { name, faculty_id, group_id, description } = req.body; if (!name || !faculty_id) throw Object.assign(new Error('Name and faculty are required'), { status: 400 });
        if (group_id) { const g = await db.get('SELECT id FROM groups WHERE id=?', [group_id]); if (!g) throw Object.assign(new Error('Invalid group'), { status: 400 }); }
        const logoUrl = await saveUploadedFile(req.file, 'teams');
        const r = await db.run('INSERT INTO teams(name,faculty_id,group_id,logo,description) VALUES(?,?,?,?,?) RETURNING id', [name.trim(), faculty_id, group_id || null, logoUrl, description || '']); res.status(201).json({ id: r.id });
    } catch (e) { next(e) }
});
router.put('/teams/:id', upload.single('logo'), async (req, res, next) => {
    try {
        const { name, faculty_id, group_id, description } = req.body; if (!name || !faculty_id) throw Object.assign(new Error('Name and faculty are required'), { status: 400 });
        const existingTeam = await db.get('SELECT id,logo FROM teams WHERE id=?', [req.params.id]);
        if (!existingTeam) return res.status(404).json({ error: 'Team not found' });
        if (group_id) { const g = await db.get('SELECT id FROM groups WHERE id=?', [group_id]); if (!g) throw Object.assign(new Error('Invalid group'), { status: 400 }); }
        if (req.file) {
            const logoUrl = await saveUploadedFile(req.file, 'teams');
            await db.run('UPDATE teams SET name=?,faculty_id=?,group_id=?,logo=?,description=? WHERE id=?', [name.trim(), faculty_id, group_id || null, logoUrl, description || '', req.params.id]);
            await deleteUploadedFile(existingTeam.logo);
        }
        else await db.run('UPDATE teams SET name=?,faculty_id=?,group_id=?,description=? WHERE id=?', [name.trim(), faculty_id, group_id || null, description || '', req.params.id]);
        res.json({ ok: true });
    } catch (e) { next(e) }
});
router.delete('/teams/:id', async (req, res, next) => { try { const team = await db.get('SELECT logo FROM teams WHERE id=?', [req.params.id]); if (!team) return res.status(404).json({ error: 'Team not found' }); await db.run('DELETE FROM teams WHERE id=?', [req.params.id]); await deleteUploadedFile(team.logo); res.json({ ok: true }) } catch (e) { next(e) } });

router.get('/players', async (req, res, next) => { try { res.json(await db.all(`SELECT p.*,t.name team,t.logo FROM players p JOIN teams t ON t.id=p.team_id ORDER BY t.name,p.jersey_number`)) } catch (e) { next(e) } });
router.delete('/players', async (req, res, next) => {
    try {
        const players = await db.all('SELECT photo FROM players WHERE photo IS NOT NULL');
        await db.run('DELETE FROM players');
        await Promise.all(players.map(player => deleteUploadedFile(player.photo)));
        res.json({ ok: true });
    } catch (e) { next(e); }
});
router.post('/players', upload.single('photo'), async (req, res, next) => {
    try {
        const { team_id, full_name, jersey_number, position } = req.body; if (!team_id || !full_name || !jersey_number || !['GK', 'DF', 'MF', 'FW'].includes(position)) throw Object.assign(new Error('Valid team, name, jersey number and position are required'), { status: 400 });
        const duplicate = await db.get('SELECT id FROM players WHERE team_id=? AND jersey_number=?', [team_id, Number(jersey_number)]);
        if (duplicate) throw Object.assign(new Error('This jersey number is already used by this team'), { status: 409 });
        const photoUrl = await saveUploadedFile(req.file, 'players');
        const r = await db.run('INSERT INTO players(team_id,full_name,jersey_number,position,photo) VALUES(?,?,?,?,?) RETURNING id', [team_id, full_name.trim(), Number(jersey_number), position, photoUrl]); res.status(201).json({ id: r.id });
    } catch (e) { next(e) }
});
router.put('/players/:id', upload.single('photo'), async (req, res, next) => {
    try {
        const { team_id, full_name, jersey_number, position } = req.body; if (!team_id || !full_name || !jersey_number || !['GK', 'DF', 'MF', 'FW'].includes(position)) throw Object.assign(new Error('Valid team, name, jersey number and position are required'), { status: 400 });
        if (req.file) {
            const existing = await db.get('SELECT photo FROM players WHERE id=?', [req.params.id]);
            const photoUrl = await saveUploadedFile(req.file, 'players');
            await db.run('UPDATE players SET team_id=?,full_name=?,jersey_number=?,position=?,photo=? WHERE id=?', [team_id, full_name.trim(), Number(jersey_number), position, photoUrl, req.params.id]);
            await deleteUploadedFile(existing?.photo);
        }
        else await db.run('UPDATE players SET team_id=?,full_name=?,jersey_number=?,position=? WHERE id=?', [team_id, full_name.trim(), Number(jersey_number), position, req.params.id]); res.json({ ok: true });
    } catch (e) { next(e) }
});
router.delete('/players/:id', async (req, res, next) => { try { const player = await db.get('SELECT photo FROM players WHERE id=?', [req.params.id]); if (!player) return res.status(404).json({ error: 'Player not found' }); await db.run('DELETE FROM players WHERE id=?', [req.params.id]); await deleteUploadedFile(player.photo); res.json({ ok: true }) } catch (e) { next(e) } });

router.get('/matches', async (req, res, next) => { try { res.json(await db.all(`SELECT m.*,ht.name home_team,at.name away_team,g.name "group" FROM matches m JOIN teams ht ON ht.id=m.home_team_id JOIN teams at ON at.id=m.away_team_id LEFT JOIN groups g ON g.id=m.group_id ORDER BY m.match_date DESC,m.match_time DESC`)) } catch (e) { next(e) } });
router.post('/matches', async (req, res, next) => {
    try {
        const { home_team_id, away_team_id, group_id, match_date, match_time, status, home_score, away_score, goals = [] } = req.body;
        const man_of_match_player_id = req.body.man_of_match_player_id ?? req.body.man_of_the_match_player_id;
        if (!home_team_id || !away_team_id || Number(home_team_id) == Number(away_team_id)) throw Object.assign(new Error('Select two different teams'), { status: 400 });
        if (status === 'Completed' && (home_score === null || home_score === '' || away_score === null || away_score === '')) throw Object.assign(new Error('Enter both scores before completing a match'), { status: 400 });
        if (group_id) { const g = await db.get('SELECT id FROM groups WHERE id=?', [group_id]); if (!g) throw Object.assign(new Error('Invalid group'), { status: 400 }); }
        await db.transaction([async () => {
            const r = await db.run(`INSERT INTO matches(home_team_id,away_team_id,group_id,match_date,match_time,status,home_score,away_score) VALUES(?,?,?,?,?,?,?,?) RETURNING id`, [home_team_id, away_team_id, group_id || null, String(match_date || '').trim() || 'TBA', String(match_time || '').trim() || 'TBA', status || 'Upcoming', status === 'Completed' ? Number(home_score) : null, status === 'Completed' ? Number(away_score) : null]);
            if (status === 'Completed') for (const g of goals) { if (!g.player_id || !g.team_id || Number(g.goal_count) < 1) throw Object.assign(new Error('Invalid goal data'), { status: 400 }); const p = await db.get('SELECT team_id FROM players WHERE id=?', [g.player_id]); if (!p || Number(p.team_id) !== Number(g.team_id)) throw Object.assign(new Error('Selected player does not belong to the credited team'), { status: 400 }); if (Number(g.team_id) !== Number(home_team_id) && Number(g.team_id) !== Number(away_team_id)) throw Object.assign(new Error('Goal team is not in this match'), { status: 400 }); await db.run('INSERT INTO goals(match_id,player_id,team_id,goal_count) VALUES(?,?,?,?)', [r.id, g.player_id, g.team_id, g.goal_count]); }
            await saveManOfTheMatch(r.id, man_of_match_player_id, home_team_id, away_team_id, status);
        }]); res.status(201).json({ ok: true });
    } catch (e) { next(e) }
});
router.put('/matches/:id', async (req, res, next) => {
    try {
        const { home_team_id, away_team_id, group_id, match_date, match_time, status, home_score, away_score, goals = [] } = req.body;
        const man_of_match_player_id = req.body.man_of_match_player_id ?? req.body.man_of_the_match_player_id;
        if (!home_team_id || !away_team_id || Number(home_team_id) == Number(away_team_id)) throw Object.assign(new Error('Select two different teams'), { status: 400 });
        if (status === 'Completed' && (home_score === null || home_score === '' || away_score === null || away_score === '')) throw Object.assign(new Error('Enter both scores before completing a match'), { status: 400 });
        await db.transaction([async () => {
            await db.run(`UPDATE matches SET home_team_id=?,away_team_id=?,group_id=?,match_date=?,match_time=?,status=?,home_score=?,away_score=? WHERE id=?`, [home_team_id, away_team_id, group_id || null, String(match_date || '').trim() || 'TBA', String(match_time || '').trim() || 'TBA', status || 'Upcoming', status === 'Completed' ? Number(home_score) : null, status === 'Completed' ? Number(away_score) : null, req.params.id]);
            await db.run('DELETE FROM goals WHERE match_id=?', [req.params.id]);
            if (status === 'Completed') for (const g of goals) { const p = await db.get('SELECT team_id FROM players WHERE id=?', [g.player_id]); if (!p || Number(p.team_id) !== Number(g.team_id)) throw Object.assign(new Error('Selected player does not belong to the credited team'), { status: 400 }); if (Number(g.team_id) !== Number(home_team_id) && Number(g.team_id) !== Number(away_team_id)) throw Object.assign(new Error('Goal team is not in this match'), { status: 400 }); await db.run('INSERT INTO goals(match_id,player_id,team_id,goal_count) VALUES(?,?,?,?)', [req.params.id, g.player_id, g.team_id, Number(g.goal_count || 1)]); }
            await saveManOfTheMatch(req.params.id, man_of_match_player_id, home_team_id, away_team_id, status);
        }]); res.json({ ok: true });
    } catch (e) { next(e) }
});
router.delete('/matches/:id', async (req, res, next) => { try { await db.run('DELETE FROM matches WHERE id=?', [req.params.id]); res.json({ ok: true }) } catch (e) { next(e) } });
router.get('/matches/:id/goals', async (req, res, next) => { try { res.json(await db.all('SELECT * FROM goals WHERE match_id=?', [req.params.id])) } catch (e) { next(e) } });
router.get('/matches/:id/man-of-the-match', async (req, res, next) => { try { const award = await db.get("SELECT player_id FROM player_awards WHERE match_id=? AND award_type='MAN_OF_THE_MATCH'", [req.params.id]); res.json(award || { player_id: null }) } catch (e) { next(e) } });

async function saveManOfTheMatch(matchId, playerId, homeTeamId, awayTeamId, status) {
    await db.run("DELETE FROM player_awards WHERE match_id=? AND award_type='MAN_OF_THE_MATCH'", [matchId]);
    if (!playerId || status !== 'Completed') return;
    const player = await db.get('SELECT team_id FROM players WHERE id=?', [playerId]);
    if (!player || (Number(player.team_id) !== Number(homeTeamId) && Number(player.team_id) !== Number(awayTeamId))) {
        throw Object.assign(new Error('Man of the Match must belong to one of the playing teams'), { status: 400 });
    }
    await db.run("INSERT INTO player_awards(match_id,player_id,award_type) VALUES(?,?,'MAN_OF_THE_MATCH')", [matchId, playerId]);
}

module.exports = router;
