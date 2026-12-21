const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const sqlite3 = require('sqlite3').verbose();

const root = path.resolve(__dirname, '..');
const password = process.env.QA_ADMIN_PASSWORD || crypto.randomBytes(24).toString('hex');
const sessionSecret = crypto.randomBytes(32).toString('hex');
const pages = [
    '/', '/index.html', '/about.html', '/groups.html', '/teams.html',
    '/players.html', '/team-details.html', '/matches.html',
    '/standings.html', '/top-scorers.html', '/admin/login.html',
    '/admin/dashboard.html'
];

let app;
let origin;
let tempDir;
let output = '';
let cookie = '';

function freePort() {
    return new Promise((resolve, reject) => {
        const server = net.createServer();
        server.once('error', reject);
        server.listen(0, '127.0.0.1', () => {
            const { port } = server.address();
            server.close(error => error ? reject(error) : resolve(port));
        });
    });
}

async function startApp() {
    const port = await freePort();
    origin = `http://127.0.0.1:${port}`;
    const env = {
        ...process.env,
        PORT: String(port),
        DB_PATH: path.join(tempDir, 'league.db'),
        UPLOADS_PATH: path.join(tempDir, 'uploads'),
        SESSION_SECRET: sessionSecret,
        ADMIN_PASSWORD: password,
        NODE_ENV: 'test'
    };
    for (const key of ['DATABASE_URL', 'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY']) {
        delete env[key];
    }

    app = spawn(process.execPath, [path.join(root, 'server.js')], {
        cwd: root,
        env,
        windowsHide: true
    });
    app.stdout.setEncoding('utf8');
    app.stderr.setEncoding('utf8');
    app.stdout.on('data', chunk => { output += chunk; });
    app.stderr.on('data', chunk => { output += chunk; });

    for (let attempt = 0; attempt < 100; attempt++) {
        if (app.exitCode !== null) throw new Error(`Test server exited early:\n${output}`);
        try {
            const response = await fetch(`${origin}/api/health`, { signal: AbortSignal.timeout(1000) });
            if (response.ok) return;
        } catch { }
        await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw new Error(`Test server did not become ready:\n${output}`);
}

async function stopApp() {
    if (!app || app.exitCode !== null) return;
    await new Promise(resolve => {
        const timeout = setTimeout(() => {
            app.kill();
            resolve();
        }, 5000);
        app.once('exit', () => {
            clearTimeout(timeout);
            resolve();
        });
        app.kill('SIGTERM');
    });
    app = null;
}

async function request(url, options = {}) {
    const { auth = true, ...init } = options;
    const headers = new Headers(init.headers || {});
    if (cookie && auth) headers.set('cookie', cookie);
    const response = await fetch(new URL(url, origin), {
        ...init,
        headers,
        signal: AbortSignal.timeout(10000)
    });
    const setCookie = response.headers.get('set-cookie');
    if (setCookie) cookie = setCookie.split(';', 1)[0];
    const contentType = response.headers.get('content-type') || '';
    const body = contentType.includes('application/json')
        ? await response.json()
        : await response.text();
    return { response, body };
}

function form(fields, file) {
    const data = new FormData();
    for (const [key, value] of Object.entries(fields)) data.append(key, String(value));
    if (file) data.append(file.field, file.blob, file.name);
    return data;
}

async function jsonRequest(url, method, body, auth = true) {
    return request(url, {
        method,
        auth,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body)
    });
}

function inspectSqlite(sql, params = []) {
    return new Promise((resolve, reject) => {
        const db = new sqlite3.Database(path.join(tempDir, 'league.db'), sqlite3.OPEN_READONLY);
        db.all(sql, params, (error, rows) => {
            db.close(() => error ? reject(error) : resolve(rows));
        });
    });
}

test('QA integration checks use an isolated SQLite database', { timeout: 90000 }, async t => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'engineering-league-qa-'));
    cookie = '';
    let teams = [];
    let players = [];
    let matchId;
    let teamA;
    let teamB;
    let logoUrl;
    let playerA;
    let playerB;
    let group;
    let faculty;

    try {
        await startApp();

        await t.test('public and admin documents plus static assets respond', async () => {
            for (const page of pages) {
                const { response } = await request(page, { auth: false });
                assert.equal(response.status, 200, `${page} should load`);
                assert.match(response.headers.get('content-type') || '', /text\/html/);
            }
            for (const asset of [
                '/css/styles.css', '/js/app.js', '/admin/admin.js',
                '/assets/images/faculty-engineering-shield.jpg'
            ]) {
                const { response } = await request(asset, { auth: false });
                assert.equal(response.status, 200, `${asset} should load`);
            }
            const { response } = await request('/missing-page.html', { auth: false });
            assert.equal(response.status, 404);
        });

        await t.test('public API collections return expected shapes', async () => {
            const routes = [
                ['/api/public/stats', 'object'],
                ['/api/public/groups', 'array'],
                ['/api/public/teams', 'array'],
                ['/api/public/players', 'array'],
                ['/api/public/matches', 'array'],
                ['/api/public/recent-results', 'array'],
                ['/api/public/standings', 'array'],
                ['/api/public/top-scorers', 'array'],
                ['/api/public/faculties', 'array']
            ];
            for (const [url, type] of routes) {
                const { response, body } = await request(url, { auth: false });
                assert.equal(response.status, 200, url);
                assert.equal(Array.isArray(body) ? 'array' : typeof body, type, url);
            }
            const stats = await request('/api/public/stats', { auth: false });
            assert.equal(Number(stats.body.groups), 6);
            const groupsResult = await request('/api/public/groups', { auth: false });
            assert.equal(groupsResult.body.length, 6);
            const unknownTeam = await request('/api/public/teams/999999', { auth: false });
            assert.equal(unknownTeam.response.status, 404);
        });

        await t.test('admin APIs reject unauthenticated access and login validates credentials', async () => {
            const protectedResponse = await request('/api/admin/overview', { auth: false });
            assert.equal(protectedResponse.response.status, 401);
            const missing = await jsonRequest('/api/auth/login', 'POST', {}, false);
            assert.equal(missing.response.status, 400);
            const invalid = await jsonRequest('/api/auth/login', 'POST', {
                username: 'admin',
                password: 'incorrect-qa-password'
            }, false);
            assert.equal(invalid.response.status, 401);
            const login = await jsonRequest('/api/auth/login', 'POST', {
                username: 'admin',
                password
            }, false);
            assert.equal(login.response.status, 200);
            assert.match(login.response.headers.get('set-cookie') || '', /HttpOnly/i);
            assert.match(login.response.headers.get('set-cookie') || '', /SameSite=Lax/i);
            const me = await request('/api/auth/me');
            assert.equal(me.response.status, 200);
            const logout = await request('/api/auth/logout', { method: 'POST' });
            assert.equal(logout.response.status, 200);
            const afterLogout = await request('/api/auth/me');
            assert.equal(afterLogout.response.status, 401);
            cookie = '';
            const relogin = await jsonRequest('/api/auth/login', 'POST', {
                username: 'admin',
                password
            }, false);
            assert.equal(relogin.response.status, 200);
        });

        await t.test('admin lookup endpoints populate local test fixtures', async () => {
            const [facultyResult, groupResult, overviewResult] = await Promise.all([
                request('/api/admin/faculties'),
                request('/api/admin/groups'),
                request('/api/admin/overview')
            ]);
            assert.equal(facultyResult.response.status, 200);
            assert.ok(facultyResult.body.length > 0);
            assert.equal(groupResult.response.status, 200);
            assert.equal(groupResult.body.length, 6);
            assert.equal(overviewResult.response.status, 200);
            faculty = facultyResult.body[0];
            group = groupResult.body[0];
        });

        await t.test('team create/read/update and image serving', async () => {
            const png = Buffer.from(
                'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/DqkAAAAASUVORK5CYII=',
                'base64'
            );
            const created = await request('/api/admin/teams', {
                method: 'POST',
                body: form({
                    name: 'QA_TEST_001 Home',
                    faculty_id: faculty.id,
                    group_id: group.id,
                    description: 'Isolated QA fixture'
                }, { field: 'logo', name: 'qa.png', blob: new Blob([png], { type: 'image/png' }) })
            });
            assert.equal(created.response.status, 201);
            teamA = created.body.id;
            teams = (await request('/api/admin/teams')).body;
            const savedA = teams.find(team => String(team.id) === String(teamA));
            assert.ok(savedA);
            assert.match(savedA.logo, /^\/uploads\//);
            logoUrl = savedA.logo;
            const image = await request(savedA.logo, { auth: false });
            assert.equal(image.response.status, 200);

            const second = await request('/api/admin/teams', {
                method: 'POST',
                body: form({
                    name: 'QA_TEST_001 Away',
                    faculty_id: faculty.id,
                    group_id: group.id
                })
            });
            assert.equal(second.response.status, 201);
            teamB = second.body.id;

            const updated = await request(`/api/admin/teams/${teamA}`, {
                method: 'PUT',
                body: form({
                    name: 'QA_TEST_001 Home Updated',
                    faculty_id: faculty.id,
                    group_id: group.id,
                    description: 'Updated QA fixture'
                })
            });
            assert.equal(updated.response.status, 200);
            teams = (await request('/api/admin/teams')).body;
            assert.ok(teams.some(team => team.name === 'QA_TEST_001 Home Updated'));
        });

        await t.test('replacing a local image removes the previous upload', async () => {
            const replacement = await request(`/api/admin/teams/${teamA}`, {
                method: 'PUT',
                body: form({
                    name: 'QA_TEST_001 Home Updated',
                    faculty_id: faculty.id,
                    group_id: group.id,
                    description: 'Updated QA fixture'
                }, {
                    field: 'logo',
                    name: 'qa-replacement.png',
                    blob: new Blob([Buffer.from('replacement image fixture')], { type: 'image/png' })
                })
            });
            assert.equal(replacement.response.status, 200);
            const previousImage = await request(logoUrl, { auth: false });
            assert.equal(previousImage.response.status, 404,
                `replaced image should be deleted, got HTTP ${previousImage.response.status}`);
        });

        await t.test('player create/read/update plus field validation', async () => {
            const first = await request('/api/admin/players', {
                method: 'POST',
                body: form({
                    team_id: teamA,
                    full_name: 'QA_TEST_001 Player A',
                    jersey_number: 10,
                    position: 'FW'
                })
            });
            assert.equal(first.response.status, 201);
            playerA = first.body.id;
            const second = await request('/api/admin/players', {
                method: 'POST',
                body: form({
                    team_id: teamB,
                    full_name: 'QA_TEST_001 Player B',
                    jersey_number: 11,
                    position: 'DF'
                })
            });
            assert.equal(second.response.status, 201);
            playerB = second.body.id;

            const invalid = await request('/api/admin/players', {
                method: 'POST',
                body: form({ team_id: teamA, full_name: '', jersey_number: '', position: 'XX' })
            });
            assert.equal(invalid.response.status, 400);

            const updated = await request(`/api/admin/players/${playerA}`, {
                method: 'PUT',
                body: form({
                    team_id: teamA,
                    full_name: 'QA_TEST_001 Player A Updated',
                    jersey_number: 10,
                    position: 'MF'
                })
            });
            assert.equal(updated.response.status, 200);
            players = await request('/api/admin/players').then(result => result.body);
            assert.ok(players.some(player => player.full_name === 'QA_TEST_001 Player A Updated'));
        });

        await t.test('duplicate player jersey number is rejected with a client error', async () => {
            const duplicate = await request('/api/admin/players', {
                method: 'POST',
                body: form({
                    team_id: teamA,
                    full_name: 'QA_TEST_001 Duplicate Jersey',
                    jersey_number: 10,
                    position: 'MF'
                })
            });
            assert.ok([400, 409].includes(duplicate.response.status),
                `duplicate jersey should produce a client error, got ${duplicate.response.status}: ${JSON.stringify(duplicate.body)}`);
        });

        await t.test('invalid image file is rejected', async () => {
            const invalid = await request('/api/admin/teams', {
                method: 'POST',
                body: form({
                    name: 'QA_TEST_001 Invalid File',
                    faculty_id: faculty.id,
                    group_id: group.id
                }, {
                    field: 'logo',
                    name: 'not-an-image.txt',
                    blob: new Blob(['safe QA text'], { type: 'text/plain' })
                })
            });
            assert.ok([400, 415].includes(invalid.response.status),
                `invalid image should be rejected, got ${invalid.response.status}`);
            if (invalid.response.status === 201 && invalid.body.id) {
                await request(`/api/admin/teams/${invalid.body.id}`, { method: 'DELETE' });
            }
        });

        await t.test('oversized image is rejected with HTTP 413', async () => {
            const large = await request('/api/admin/teams', {
                method: 'POST',
                body: form({
                    name: 'QA_TEST_001 Oversized Image',
                    faculty_id: faculty.id,
                    group_id: group.id
                }, {
                    field: 'logo',
                    name: 'oversized.png',
                    blob: new Blob([Buffer.alloc(5 * 1024 * 1024 + 1)], { type: 'image/png' })
                })
            });
            assert.equal(large.response.status, 413,
                `oversized image should return 413, got ${large.response.status}`);
            if (large.response.status === 201 && large.body.id) {
                await request(`/api/admin/teams/${large.body.id}`, { method: 'DELETE' });
            }
        });

        await t.test('completed match, goal, player award, scorer, and standings flow', async () => {
            const created = await jsonRequest('/api/admin/matches', 'POST', {
                home_team_id: teamA,
                away_team_id: teamB,
                group_id: group.id,
                match_date: '2026-12-18',
                match_time: '18:00',
                status: 'Completed',
                home_score: 2,
                away_score: 0,
                goals: [{ player_id: playerA, team_id: teamA, goal_count: 2 }],
                man_of_the_match_player_id: playerA
            });
            assert.equal(created.response.status, 201);
            const matches = (await request('/api/admin/matches')).body;
            matchId = matches.find(match =>
                String(match.home_team_id) === String(teamA) &&
                String(match.away_team_id) === String(teamB)
            )?.id;
            assert.ok(matchId);

            const goals = await request(`/api/admin/matches/${matchId}/goals`);
            assert.equal(goals.response.status, 200);
            assert.equal(Number(goals.body[0].goal_count), 2);
        });

        await t.test('match player award is retrievable', async () => {
            const award = await request(`/api/admin/matches/${matchId}/man-of-the-match`);
            const storedAwards = await inspectSqlite(
                'SELECT match_id, player_id, award_type FROM player_awards WHERE match_id=?',
                [matchId]
            );
            assert.equal(String(award.body.player_id), String(playerA),
                `expected player ${playerA}; award response: ${JSON.stringify(award.body)}; stored rows: ${JSON.stringify(storedAwards)}`);
        });

        await t.test('invalid match award player is rejected', async () => {
            const invalidAward = await jsonRequest(`/api/admin/matches/${matchId}`, 'PUT', {
                home_team_id: teamA,
                away_team_id: teamB,
                group_id: group.id,
                match_date: '2026-12-18',
                match_time: '18:00',
                status: 'Completed',
                home_score: 3,
                away_score: 0,
                goals: [],
                man_of_match_player_id: 99999999
            });
            assert.equal(invalidAward.response.status, 400,
                `invalid award player should return 400, got ${invalidAward.response.status}`);
            const persisted = (await request('/api/admin/matches')).body
                .find(match => String(match.id) === String(matchId));
            const goals = await request(`/api/admin/matches/${matchId}/goals`);
            assert.equal(Number(persisted.home_score), 2);
            assert.equal(goals.body.reduce((total, goal) => total + Number(goal.goal_count), 0), 2);
        });

        await t.test('valid player award can be saved while editing a match', async () => {
            const updated = await jsonRequest(`/api/admin/matches/${matchId}`, 'PUT', {
                home_team_id: teamA,
                away_team_id: teamB,
                group_id: group.id,
                match_date: '2026-12-18',
                match_time: '18:00',
                status: 'Completed',
                home_score: 2,
                away_score: 0,
                goals: [{ player_id: playerA, team_id: teamA, goal_count: 2 }],
                man_of_match_player_id: playerA
            });
            assert.equal(updated.response.status, 200);
            const award = await request(`/api/admin/matches/${matchId}/man-of-the-match`);
            assert.equal(String(award.body.player_id), String(playerA));
        });

        await t.test('completed goal affects scorer ranking and standings', async () => {
            const scorers = await request('/api/public/top-scorers', { auth: false });
            assert.equal(scorers.response.status, 200);
            assert.equal(Number(scorers.body.find(player => String(player.id) === String(playerA)).goals), 2);
            const standings = await request('/api/public/standings', { auth: false });
            const groupTable = standings.body.find(item => String(item.id) === String(group.id));
            assert.equal(groupTable.table.find(row => String(row.teamId) === String(teamA)).played, 1);
        });

        await t.test('group rename persists', async () => {
            const rename = await jsonRequest(`/api/admin/groups/${group.id}`, 'PUT', {
                name: 'QA_TEST_001 Group'
            });
            assert.equal(rename.response.status, 200);
            const groups = await request('/api/admin/groups');
            assert.ok(groups.body.some(item => item.name === 'QA_TEST_001 Group'));
        });

        await t.test('nonexistent team update reports not-found', async () => {
            const missingTeam = await request('/api/admin/teams/99999999', {
                method: 'PUT',
                body: form({
                    name: 'QA_TEST_001 Missing',
                    faculty_id: faculty.id,
                    group_id: group.id
                })
            });
            assert.equal(missingTeam.response.status, 404,
                `updating a missing team should return 404, got ${missingTeam.response.status}`);
        });

        await t.test('nonexistent player delete reports not-found', async () => {
            const missingPlayer = await request('/api/admin/players/99999999', {
                method: 'DELETE'
            });
            assert.equal(missingPlayer.response.status, 404,
                `deleting a missing player should return 404, got ${missingPlayer.response.status}`);
        });

        await t.test('records persist across a local app restart', async () => {
            const previousSession = cookie;
            await stopApp();
            cookie = '';
            await startApp();
            const persisted = await request('/api/public/teams', { auth: false });
            assert.ok(persisted.body.some(team => team.name === 'QA_TEST_001 Home Updated'));
            cookie = previousSession;
            const oldSession = await request('/api/auth/me');
            assert.equal(oldSession.response.status, 401);
            cookie = '';
            const login = await jsonRequest('/api/auth/login', 'POST', {
                username: 'admin',
                password
            }, false);
            assert.equal(login.response.status, 200);
        });

        await t.test('match and player delete operations plus bulk-delete confirmation endpoint', async () => {
            const deletedMatch = await request(`/api/admin/matches/${matchId}`, { method: 'DELETE' });
            assert.equal(deletedMatch.response.status, 200);
            const deletedPlayer = await request(`/api/admin/players/${playerB}`, { method: 'DELETE' });
            assert.equal(deletedPlayer.response.status, 200);
            const bulk = await request('/api/admin/players', { method: 'DELETE' });
            assert.equal(bulk.response.status, 200);
            const remainingPlayers = await request('/api/admin/players');
            assert.equal(remainingPlayers.body.length, 0);
            const deletedTeam = await request(`/api/admin/teams/${teamA}`, { method: 'DELETE' });
            assert.equal(deletedTeam.response.status, 200);
            const remainingTeams = await request('/api/admin/teams');
            assert.ok(!remainingTeams.body.some(team => String(team.id) === String(teamA)));
        });
    } finally {
        await stopApp();
        if (tempDir && fs.existsSync(tempDir)) fs.rmSync(tempDir, { recursive: true, force: true });
    }
});
