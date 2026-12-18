const api = async (url, opt = {}) => { const r = await fetch(url, opt); const data = await r.json().catch(() => ({})); if (!r.ok) throw new Error(data.error || 'Request failed'); return data };
if (location.pathname.endsWith('/login.html') || location.pathname.endsWith('/admin/login.html')) { document.querySelector('#loginForm')?.addEventListener('submit', async e => { e.preventDefault(); const f = new FormData(e.target); try { await api('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: f.get('username'), password: f.get('password') }) }); location.href = 'dashboard.html' } catch (err) { document.querySelector('#loginError').textContent = err.message } }) }
if (location.pathname.endsWith('/dashboard.html')) { initAdmin().catch(async e => { if (e.message.includes('auth')) location.href = 'login.html' }) }
let teams = [], players = [], matches = [], groups = [], faculties = [], state = {};
function toast(msg) { const t = document.querySelector('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(t._timer); t._timer = setTimeout(() => t.hidden = true, 3000) }
function modal(title, html) { document.querySelector('#modalTitle').textContent = title; document.querySelector('#modalBody').innerHTML = html; document.querySelector('#modal').classList.add('open') }
function closeModal() { document.querySelector('#modal').classList.remove('open') }
async function initAdmin() { const me = await api('/api/auth/me').catch(() => { throw new Error('authentication required') }); await refreshAll(); bindAdmin() }
function bindAdmin() { document.querySelectorAll('.admin-nav button').forEach(b => b.onclick = () => { document.querySelectorAll('.admin-nav button').forEach(x => x.classList.remove('active')); b.classList.add('active'); document.querySelectorAll('.admin-panel').forEach(p => p.classList.remove('active')); document.querySelector('#' + b.dataset.panel).classList.add('active'); document.querySelector('#adminTitle').textContent = b.textContent.trim(); document.querySelector('.admin-sidebar').classList.remove('open') }); document.querySelector('#menuToggle')?.addEventListener('click', () => document.querySelector('.admin-sidebar').classList.toggle('open')); document.querySelector('#logoutBtn').onclick = async () => { await api('/api/auth/logout', { method: 'POST' }); location.href = 'login.html' }; document.querySelector('#modal').onclick = e => { if (e.target.id === 'modal') closeModal() }; document.querySelectorAll('[data-add]').forEach(b => b.onclick = () => openAdd(b.dataset.add)); }
async function refreshAll() { await Promise.all([loadOverview(), loadTeams(), loadPlayers(), loadMatches(), loadGroups(), loadFaculties()]) }
async function loadOverview() { const s = await api('/api/admin/overview'); const items = [['Teams', s.teams], ['Players', s.players], ['Matches', s.matches], ['Completed', s.completed], ['Upcoming', s.upcoming], ['Groups', s.groups]]; document.querySelector('#overviewStats').innerHTML = items.map(([l, v]) => `<div class="stat-card"><strong>${v}</strong><span>${l}</span></div>`).join('') }
async function loadTeams() { teams = await api('/api/admin/teams'); document.querySelector('#teamRows').innerHTML = teams.map(t => `<tr><td><strong>${esc(t.name)}</strong></td><td>${esc(t.faculty)}</td><td>${esc(t.group || 'Unassigned')}</td><td><div class="table-actions"><button class="btn-small" onclick="editTeam(${t.id})">Edit</button><button class="btn-small btn-danger" onclick="deleteTeam(${t.id})">Delete</button></div></td></tr>`).join('') || '<tr><td colspan="4">No teams yet</td></tr>' }
async function loadPlayers() { players = await api('/api/admin/players'); document.querySelector('#playerRows').innerHTML = players.map(p => `<tr><td><strong>${esc(p.full_name)}</strong></td><td>${esc(p.team)}</td><td>#${p.jersey_number}</td><td>${p.position}</td><td><div class="table-actions"><button class="btn-small" onclick="editPlayer(${p.id})">Edit</button><button class="btn-small btn-danger" onclick="deletePlayer(${p.id})">Delete</button></div></td></tr>`).join('') || '<tr><td colspan="5">No players yet</td></tr>' }
async function loadMatches() { matches = await api('/api/admin/matches'); document.querySelector('#matchRows').innerHTML = matches.map(m => `<tr><td><strong>${esc(m.home_team)} ${m.status === 'Completed' ? m.home_score + ' – ' + m.away_score : 'vs'} ${esc(m.away_team)}</strong></td><td>${m.match_date} ${m.match_time}</td><td>${esc(m.group || '-')}</td><td><span class="status ${m.status.toLowerCase()}">${m.status}</span></td><td><div class="table-actions"><button class="btn-small" onclick="editMatch(${m.id})">Edit</button><button class="btn-small btn-danger" onclick="deleteMatch(${m.id})">Delete</button></div></td></tr>`).join('') || '<tr><td colspan="5">No matches yet</td></tr>' }
async function loadGroups() { groups = await api('/api/admin/groups'); document.querySelector('#groupRows').innerHTML = groups.map(g => `<article class="group-card"><div class="group-title"><h3>${esc(g.name)}</h3><div class="table-actions"><span class="status">${g.teams.length} teams</span><button class="btn-small" onclick="renameGroup(${g.id})">Rename</button></div></div>${g.teams.length ? g.teams.map(t => `<div class="group-team"><div class="mini-logo">${esc(t.name[0])}</div><div><strong>${esc(t.name)}</strong><span>${esc(t.faculty)}</span></div></div>`).join('') : '<div class="empty">No teams assigned</div>'}</article>`).join('') }
async function loadFaculties() { faculties = await api('/api/admin/faculties') }
function esc(v) { return String(v || '').replace(/[&<>'"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[c])) }
function options(items, idKey, nameKey, selected = '') { return items.map(i => `<option value="${i[idKey]}" ${String(i[idKey]) === String(selected) ? 'selected' : ''}>${esc(i[nameKey])}</option>`).join('') }
function openAdd(kind) { if (kind === 'team') editTeam(null); if (kind === 'player') editPlayer(null); if (kind === 'match') editMatch(null) }
async function editTeam(id) { const t = id ? teams.find(x => x.id === id) : null; modal(t ? 'Edit Team' : 'Add Team', `<form id="teamForm" class="form-grid" enctype="multipart/form-data"><input type="hidden" name="id" value="${id || ''}"><label class="form-full">Team Name<input class="input" name="name" value="${esc(t?.name || '')}" required></label><label>Faculty<select name="faculty_id" required>${options(faculties, 'id', 'name', t?.faculty_id)}</select></label><label>Group<select name="group_id"><option value="">Unassigned</option>${options(groups, 'id', 'name', t?.group_id)}</select></label><label class="form-full">Description<textarea name="description">${esc(t?.description || '')}</textarea></label><label class="form-full">Team Logo<input type="file" name="logo" accept="image/*"></label><button class="btn btn-primary form-full" type="submit">Save Team</button></form>`); document.querySelector('#teamForm').onsubmit = async e => { e.preventDefault(); try { await api('/api/admin/teams' + (id ? '/' + id : ''), { method: id ? 'PUT' : 'POST', body: new FormData(e.target) }); closeModal(); await refreshAll(); toast('Team saved') } catch (err) { toast(err.message) } } }
async function deleteTeam(id) { if (!confirm('Delete this team and its players/matches?')) return; try { await api('/api/admin/teams/' + id, { method: 'DELETE' }); await refreshAll(); toast('Team deleted') } catch (e) { toast(e.message) } }
async function editPlayer(id) { const p = id ? players.find(x => x.id === id) : null; modal(p ? 'Edit Player' : 'Add Player', `<form id="playerForm" class="form-grid" enctype="multipart/form-data"><label class="form-full">Full Name<input class="input" name="full_name" value="${esc(p?.full_name || '')}" required></label><label>Team<select name="team_id" required>${options(teams, 'id', 'name', p?.team_id)}</select></label><label>Jersey Number<input class="input" name="jersey_number" type="number" min="1" max="99" value="${p?.jersey_number || ''}" required></label><label>Position<select name="position" required>${[['GK', 'Goalkeeper'], ['DF', 'Defender'], ['MF', 'Midfielder'], ['FW', 'Forward']].map(x => `<option value="${x[0]}" ${p?.position === x[0] ? 'selected' : ''}>${x[1]}</option>`).join('')}</select></label><label>Photo<input type="file" name="photo" accept="image/*"></label><button class="btn btn-primary form-full" type="submit">Save Player</button></form>`); document.querySelector('#playerForm').onsubmit = async e => { e.preventDefault(); try { await api('/api/admin/players' + (id ? '/' + id : ''), { method: id ? 'PUT' : 'POST', body: new FormData(e.target) }); closeModal(); await refreshAll(); toast('Player saved') } catch (err) { toast(err.message) } } }
async function deletePlayer(id) { if (!confirm('Delete this player?')) return; try { await api('/api/admin/players/' + id, { method: 'DELETE' }); await refreshAll(); toast('Player deleted') } catch (e) { toast(e.message) } }
async function deleteAllPlayers() {
    if (!confirm('Delete every player? This also removes their goals and awards.')) return;
    try {
        await api('/api/admin/players', { method: 'DELETE' });
        await refreshAll();
        toast('All players deleted');
    } catch (error) { toast(error.message); }
}
document.querySelector('#deleteAllPlayers')?.addEventListener('click', deleteAllPlayers);
async function editMatch(id) { const m = id ? matches.find(x => x.id === id) : null; let goalRows = []; if (id) { const g = await api('/api/admin/matches/' + id + '/goals'); goalRows = g } const goalHtml = () => goalRows.map((g, i) => goalRow(g, i)).join(''); modal(m ? 'Edit Match' : 'Create Match', `<form id="matchForm" class="form-grid"><input type="hidden" name="id" value="${id || ''}"><label>Home Team<select name="home_team_id" required>${options(teams, 'id', 'name', m?.home_team_id)}</select></label><label>Away Team<select name="away_team_id" required>${options(teams, 'id', 'name', m?.away_team_id)}</select></label><label>Group<select name="group_id" required>${options(groups, 'id', 'name', m?.group_id)}</select></label><label>Status<select name="status"><option ${m?.status === 'Upcoming' || !m ? 'selected' : ''}>Upcoming</option><option ${m?.status === 'Completed' ? 'selected' : ''}>Completed</option><option ${m?.status === 'Cancelled' ? 'selected' : ''}>Cancelled</option></select></label><label>Match Date<input class="input" type="date" name="match_date" value="${m?.match_date || ''}" required></label><label>Match Time<input class="input" type="time" name="match_time" value="${m?.match_time || ''}" required></label><label>Home Score<input class="input" type="number" min="0" name="home_score" value="${m?.home_score ?? ''}"></label><label>Away Score<input class="input" type="number" min="0" name="away_score" value="${m?.away_score ?? ''}"></label><div class="form-full"><strong>Recorded Goals</strong><div id="goalRows">${goalHtml()}</div><button type="button" class="btn-small" id="addGoal" style="margin-top:8px">+ Add Goal</button></div><button class="btn btn-primary form-full" type="submit">Save Match</button></form>`); const goalContainer = document.querySelector('#goalRows'); document.querySelector('#addGoal').onclick = () => { goalRows.push({ player_id: '', team_id: '', goal_count: 1 }); goalContainer.innerHTML = goalRows.map((g, i) => goalRow(g, i)).join(''); bindGoalRows() }; bindGoalRows(); document.querySelector('#matchForm').onsubmit = async e => { e.preventDefault(); const f = new FormData(e.target); const goals = [...document.querySelectorAll('.goal-row')].map(r => ({ player_id: r.querySelector('[name="goal_player"]').value, team_id: r.querySelector('[name="goal_team"]').value, goal_count: Number(r.querySelector('[name="goal_count"]').value) })).filter(g => g.player_id && g.team_id); const body = { home_team_id: Number(f.get('home_team_id')), away_team_id: Number(f.get('away_team_id')), group_id: Number(f.get('group_id')), match_date: f.get('match_date'), match_time: f.get('match_time'), status: f.get('status'), home_score: f.get('home_score') === '' ? null : Number(f.get('home_score')), away_score: f.get('away_score') === '' ? null : Number(f.get('away_score')), goals }; try { await api('/api/admin/matches' + (id ? '/' + id : ''), { method: id ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); closeModal(); await refreshAll(); toast('Match saved') } catch (err) { toast(err.message) } } }
async function renameGroup(id) {
    const group = groups.find(item => item.id === id);
    if (!group) return;
    modal('Rename Group', `<form id="groupForm" class="form-grid"><label class="form-full">Group Name<input class="input" name="name" value="${esc(group.name)}" required></label><button class="btn btn-primary form-full" type="submit">Save Group</button></form>`);
    document.querySelector('#groupForm').onsubmit = async event => {
        event.preventDefault();
        try {
            await api('/api/admin/groups/' + id, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: new FormData(event.target).get('name') }) });
            closeModal();
            await refreshAll();
            toast('Group renamed');
        } catch (error) { toast(error.message) }
    };
}

async function editMatch(id) {
    const match = id ? matches.find(item => item.id === id) : null;
    let goalRows = [];
    let manOfMatchPlayerId = '';
    if (id) {
        const [savedGoals, award] = await Promise.all([
            api('/api/admin/matches/' + id + '/goals'),
            api('/api/admin/matches/' + id + '/man-of-the-match')
        ]);
        goalRows = savedGoals;
        manOfMatchPlayerId = award.player_id || '';
    }
    const dateValue = match?.match_date && match.match_date !== 'TBA' ? match.match_date : '';
    const timeValue = match?.match_time && match.match_time !== 'TBA' ? match.match_time : '';
    const goalsMarkup = goalRows.map((goal, index) => goalRow(goal, index)).join('');
    const playerOptions = players.map(player => `<option value="${player.id}" ${String(player.id) === String(manOfMatchPlayerId) ? 'selected' : ''}>${esc(player.full_name)} (${esc(player.team)})</option>`).join('');
    modal(match ? 'Edit Match' : 'Create Match', `<form id="matchForm" class="form-grid">
		<label>Home Team<select name="home_team_id" required>${options(teams, 'id', 'name', match?.home_team_id)}</select></label>
		<label>Away Team<select name="away_team_id" required>${options(teams, 'id', 'name', match?.away_team_id)}</select></label>
		<label>Group<select name="group_id" required>${options(groups, 'id', 'name', match?.group_id)}</select></label>
		<label>Status<select name="status"><option ${match?.status === 'Upcoming' || !match ? 'selected' : ''}>Upcoming</option><option ${match?.status === 'Completed' ? 'selected' : ''}>Completed</option><option ${match?.status === 'Cancelled' ? 'selected' : ''}>Cancelled</option></select></label>
		<label>Match Date<input class="input" type="date" name="match_date" value="${dateValue}"></label>
		<label>Match Time<input class="input" type="time" name="match_time" value="${timeValue}"></label>
		<label>Home Score<input class="input" type="number" min="0" name="home_score" value="${match?.home_score ?? ''}"></label>
		<label>Away Score<input class="input" type="number" min="0" name="away_score" value="${match?.away_score ?? ''}"></label>
		<label class="form-full">Player of the Match<select name="man_of_match_player_id"><option value="">Not assigned</option>${playerOptions}</select></label>
		<div class="form-full"><strong>Recorded Goals</strong><div id="goalRows">${goalsMarkup}</div><button type="button" class="btn-small" id="addGoal" style="margin-top:8px">+ Add Goal</button></div>
		<button class="btn btn-primary form-full" type="submit">Save Match</button>
	</form>`);
    const goalContainer = document.querySelector('#goalRows');
    document.querySelector('#addGoal').onclick = () => {
        goalRows.push({ player_id: '', team_id: '', goal_count: 1 });
        goalContainer.innerHTML = goalRows.map((goal, index) => goalRow(goal, index)).join('');
        bindGoalRows();
    };
    bindGoalRows();
    document.querySelector('#matchForm').onsubmit = async event => {
        event.preventDefault();
        const formData = new FormData(event.target);
        const goals = [...document.querySelectorAll('.goal-row')].map(row => ({
            player_id: row.querySelector('[name="goal_player"]').value,
            team_id: row.querySelector('[name="goal_team"]').value,
            goal_count: Number(row.querySelector('[name="goal_count"]').value)
        })).filter(goal => goal.player_id && goal.team_id);
        const body = {
            home_team_id: Number(formData.get('home_team_id')),
            away_team_id: Number(formData.get('away_team_id')),
            group_id: Number(formData.get('group_id')),
            match_date: formData.get('match_date'),
            match_time: formData.get('match_time'),
            status: formData.get('status'),
            home_score: formData.get('home_score') === '' ? null : Number(formData.get('home_score')),
            away_score: formData.get('away_score') === '' ? null : Number(formData.get('away_score')),
            man_of_match_player_id: formData.get('man_of_match_player_id') || null,
            goals
        };
        try {
            await api('/api/admin/matches' + (id ? '/' + id : ''), { method: id ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
            closeModal();
            await refreshAll();
            toast('Match saved');
        } catch (error) { toast(error.message) }
    };
}

function goalRow(g, i) { return `<div class="goal-row"><select name="goal_team">${'<option value="">Team</option>' + teams.map(t => `<option value="${t.id}" ${String(t.id) === String(g.team_id) ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select><select name="goal_player">${'<option value="">Player</option>' + players.map(p => `<option value="${p.id}" ${String(p.id) === String(g.player_id) ? 'selected' : ''}>${esc(p.full_name)} (${esc(p.team)})</option>`).join('')}</select><input name="goal_count" type="number" min="1" value="${g.goal_count || 1}"><button type="button" class="btn-small btn-danger" onclick="this.closest('.goal-row').remove()">×</button></div>` }
function bindGoalRows() { }
async function deleteMatch(id) { if (!confirm('Delete this match and its goals?')) return; try { await api('/api/admin/matches/' + id, { method: 'DELETE' }); await refreshAll(); toast('Match deleted') } catch (e) { toast(e.message) } }
