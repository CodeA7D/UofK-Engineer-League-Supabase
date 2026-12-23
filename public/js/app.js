const api = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Request failed'); return r.json(); };
const $ = (s, r = document) => r.querySelector(s); const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
function logo(team, cls = 'logo-box') { const name = team.name || team.team || team.full_name || '?'; const initials = name.split(' ').map(x => x[0]).join('').slice(0, 2).toUpperCase(); return `<div class="${cls}">${team.logo ? `<img src="${team.logo}" alt="${name}">` : initials}</div>` }
function nav(page) { const links = [['index.html', 'Home', 'home'], ['groups.html', 'Groups', 'groups'], ['teams.html', 'Teams', 'teams'], ['players.html', 'Players', 'players'], ['matches.html', 'Matches', 'matches'], ['standings.html', 'Standings', 'standings'], ['top-scorers.html', 'Top Scorers', 'top-scorers'], ['about.html', 'About', 'about']]; return `<nav class="nav"><div class="container nav-inner"><a class="brand" href="index.html"><img class="brand-mark" src="assets/images/faculty-engineering-shield.jpg" alt="Faculty of Engineering shield"><div class="brand-name">DOURI <span>HANDASA</span></div></a><button class="menu-btn" aria-label="Open menu">☰</button><div class="nav-links">${links.map(([h, n, k]) => `<a class="${page === k ? 'active' : ''}" href="${h}">${n}</a>`).join('')}</div></div></nav>` }
document.body.insertAdjacentHTML('afterbegin', nav(document.body.dataset.page || ''));
$$('.page-hero').forEach(header => {
    header.insertAdjacentHTML('afterbegin', '<img class="page-hero-image" src="assets/images/photo2.jpg" alt="" aria-hidden="true"><div class="page-hero-overlay" aria-hidden="true"></div>');
});
const siteNav = $('.nav');
const updateNavScrollState = () => siteNav.classList.toggle('is-scrolled', window.scrollY > 24);
updateNavScrollState();
window.addEventListener('scroll', updateNavScrollState, { passive: true });
if (document.body.dataset.page && document.body.dataset.page !== 'home') {
    $('.nav').insertAdjacentHTML('afterend', '<a class="home-return" href="index.html"><span aria-hidden="true">←</span> Back to Home</a>');
}
const menu = $('.menu-btn'); if (menu) menu.addEventListener('click', () => $('.nav-links').classList.toggle('open'));
const footer = `<footer class="footer"><div class="container footer-grid"><div><img class="footer-banner" src="assets/images/faculty-association-banner.jpg" alt="Faculty of Engineering Association branding and social media"><p>Douri Handasa · Faculty of Engineering · University of Khartoum</p></div><div><h4>Competition</h4><a href="groups.html">Groups</a><a href="matches.html">Matches</a><a href="standings.html">Standings</a></div><div><h4>League</h4><a href="teams.html">Teams</a><a href="players.html">Players</a><a href="top-scorers.html">Top Scorers</a><a href="about.html">About</a></div></div><div class="container copyright">© 2026 Douri Handasa · University of Khartoum <span>Creators Insta: a_7md_hago  |  osoxtaj</span></div></footer>`; document.body.insertAdjacentHTML('beforeend', footer);

async function initIndex() {
    const [stats, recent, scorers] = await Promise.all([api('/api/public/stats'), api('/api/public/recent-results'), api('/api/public/top-scorers')]);
    const statItems = [['Teams', stats.teams, '♟'], ['Groups', stats.groups, '◫'], ['Matches', stats.matches, '▦'], ['Faculties', stats.faculties, '🏛']];
    $('#stats').innerHTML = statItems.map(([label, value, icon]) => `<div class="stat-card"><div class="stat-icon" aria-hidden="true">${icon}</div><div><strong>${value}</strong><span>${label}</span></div></div>`).join('');
    $('#recent').innerHTML = recent.length ? matchCard(recent[0]) : '<div class="empty">No completed matches yet.</div>';
    const player = scorers[0];
    if (!player) {
        $('#scorers').innerHTML = '<div class="empty">No scorers recorded.</div>';
        return;
    }
    const initials = player.full_name.split(' ').map(part => part[0]).join('').slice(0, 2).toUpperCase();
    const avatar = player.photo ? `<img src="${escapeHtml(player.photo)}" alt="">` : escapeHtml(initials);
    $('#scorers').innerHTML = `<article class="top-scorer-feature"><div class="player-avatar">${avatar}</div><div class="top-scorer-info"><span class="kicker">Tournament leader</span><strong>${escapeHtml(player.full_name)}</strong><small>${escapeHtml(player.faculty)}</small></div><div class="top-scorer-goals"><strong>${player.goals}</strong><span>Goals</span></div></article>`;
}
function matchCard(m) { const details = m.status === 'Upcoming' ? `Presented soon · ${m.group || 'Tournament fixture'}` : `${m.match_date} · ${m.match_time || ''} · ${m.group || 'Open Group'}`; const award = m.status === 'Completed' && m.man_of_match ? `<div class="match-award">Player of the Match · ${escapeHtml(m.man_of_match)}</div>` : ''; return `<article class="card match-card"><div class="match-meta">${details}</div><div class="match-row"><div class="match-team">${logo({ name: m.home_team, logo: m.home_logo }, 'logo-box')}<strong>${m.home_team}</strong></div><div class="score">${m.status === 'Completed' ? `${m.home_score} – ${m.away_score}` : `<span class="vs">VS</span>`}</div><div class="match-team">${logo({ name: m.away_team, logo: m.away_logo }, 'logo-box')}<strong>${m.away_team}</strong></div></div><div style="text-align:center;margin-top:14px"><span class="status ${m.status.toLowerCase()}">${m.status}</span>${award}</div></article>` }

async function initGroups() { const groups = await api('/api/public/groups'); $('#groups').innerHTML = groups.map(g => `<article class="group-card"><div class="group-title"><h3>${g.name}</h3><span class="status">${g.teams.length} teams</span></div>${g.teams.length ? g.teams.map(t => `<a class="group-team" href="team-details.html?id=${t.id}">${logo(t, 'mini-logo')}<div><strong>${t.name}</strong><span>${t.faculty}</span></div></a>`).join('') : '<div class="empty">No teams assigned</div>'}</article>`).join('') }
async function initTeams() { const [teams, facs] = await Promise.all([api('/api/public/teams'), api('/api/public/faculties')]); $('#facultyFilter').innerHTML = '<option value="">All faculties</option>' + facs.map(f => `<option>${f.name}</option>`).join(''); const render = () => { const q = $('#teamSearch').value.toLowerCase(); const f = $('#facultyFilter').value; const filtered = teams.filter(t => (t.name.toLowerCase().includes(q) || t.faculty.toLowerCase().includes(q)) && (!f || t.faculty === f)); $('#teams').innerHTML = filtered.length ? filtered.map(t => `<a class="card team-card" href="team-details.html?id=${t.id}">${logo(t)}<h3>${t.name}</h3><p>${t.faculty}</p><span class="status">${t.group || 'Unassigned'}</span></a>`).join('') : '<div class="empty">No teams match your search.</div>' }; $('#teamSearch').oninput = render; $('#facultyFilter').onchange = render; render() }
async function initTeamDetails() { const id = new URLSearchParams(location.search).get('id'); if (!id) { location.href = 'teams.html'; return } const t = await api('/api/public/teams/' + id); $('#team').innerHTML = `<div class="profile-head">${logo(t)}<div><span class="kicker">${t.faculty}</span><h2>${t.name}</h2><p>${t.group || 'Unassigned'} · ${t.description || 'Engineering League team'}</p></div></div><div class="section-head" style="margin-top:36px"><div><span class="kicker">Squad</span><h2>Players Roster</h2></div></div><div class="players-grid">${t.players.length ? t.players.map(p => `<article class="player-card ${p.position === 'GK' ? 'gk' : ''}"><div class="player-avatar">${p.photo ? `<img src="${p.photo}" alt="${p.full_name}">` : p.full_name.split(' ').map(x => x[0]).join('').slice(0, 2)}</div><span class="jersey">#${p.jersey_number}</span><h4>${p.full_name}</h4><p>${p.position === 'GK' ? 'Goalkeeper' : p.position === 'DF' ? 'Defender' : p.position === 'MF' ? 'Midfielder' : 'Forward'}</p></article>`).join('') : '<div class="empty">No players registered.</div>'}</div>` }
async function initMatches() { let matches = await api('/api/public/matches'); const render = () => { const s = $('#statusFilter').value, g = $('#groupFilter').value, sort = $('#sortFilter').value; let list = matches.filter(m => (!s || m.status === s) && (!g || m.group?.endsWith(g) || m.group === g)); list.sort((a, b) => sort === 'latest' ? `${b.match_date}${b.match_time}`.localeCompare(`${a.match_date}${a.match_time}`) : `${a.match_date}${a.match_time}`.localeCompare(`${b.match_date}${b.match_time}`)); const upcoming = list.filter(m => m.status === 'Upcoming'), completed = list.filter(m => m.status === 'Completed'); $('#upcoming').innerHTML = upcoming.length ? upcoming.map(matchCard).join('') : '<div class="empty">No upcoming matches.</div>'; $('#completed').innerHTML = completed.length ? completed.map(matchCard).join('') : '<div class="empty">No completed matches.</div>' };['statusFilter', 'groupFilter', 'sortFilter'].forEach(id => $('#' + id).onchange = render); render() }
async function initStandings() { const groups = await api('/api/public/standings'); $('#standings').innerHTML = groups.map(g => `<div class="section-sm"><div class="section-head"><div><span class="kicker">League Table</span><h2>${g.name}</h2></div></div><div class="table-wrap"><table class="standings-table"><thead><tr><th>#</th><th>Team</th><th>P</th><th>W</th><th>D</th><th>L</th><th>GF</th><th>GA</th><th>GD</th><th>PTS</th></tr></thead><tbody>${g.table.length ? g.table.map((r, i) => `<tr class="${i < 2 ? 'qualify' : ''}"><td>${i + 1}</td><td><div class="table-team">${logo(r, 'mini-logo')}${r.team}</div></td><td>${r.played}</td><td>${r.won}</td><td>${r.drawn}</td><td>${r.lost}</td><td>${r.gf}</td><td>${r.ga}</td><td>${r.gd}</td><td><strong>${r.pts}</strong></td></tr>`).join('') : '<tr><td colspan="10" class="empty">No teams assigned</td></tr>'}</tbody></table></div></div>`).join('') }
async function initScorers() { const list = await api('/api/public/top-scorers'); $('#scorers').innerHTML = list.length ? `<div class="scorer-list">${list.map((p, i) => `<div class="scorer-row"><div class="rank">${i + 1}</div><div class="player-avatar">${p.photo ? `<img src="${p.photo}" alt="${p.full_name}">` : p.full_name.split(' ').map(x => x[0]).join('').slice(0, 2)}</div><div><strong>${p.full_name}</strong><small>${p.team}</small></div><small>${p.faculty}</small><div class="goal-count">${p.goals}</div></div>`).join('')}</div>` : '<div class="empty">No goals have been recorded.</div>' }

async function initPlayers() {
    const players = await api('/api/public/players');
    const teamOptions = [...new Map(players.map(player => [player.team_id, player.team])).entries()]
        .sort((a, b) => a[1].localeCompare(b[1]));
    $('#playerTeam').innerHTML = '<option value="">All teams</option>' + teamOptions
        .map(([id, name]) => `<option value="${id}">${escapeHtml(name)}</option>`).join('');
    const render = () => {
        const query = $('#playerSearch').value.trim().toLowerCase();
        const teamId = $('#playerTeam').value;
        const filtered = players.filter(player =>
            (!teamId || String(player.team_id) === teamId) &&
            (`${player.full_name} ${player.team} ${player.faculty}`.toLowerCase().includes(query))
        );
        $('#playerCount').textContent = `${filtered.length} ${filtered.length === 1 ? 'Player' : 'Players'}`;
        $('#players').innerHTML = filtered.length ? filtered.map(player => {
            const name = escapeHtml(player.full_name);
            const initials = player.full_name.split(' ').map(part => part[0]).join('').slice(0, 2).toUpperCase();
            const avatar = player.photo
                ? `<img src="${escapeHtml(player.photo)}" alt="">`
                : escapeHtml(initials);
            const position = ({ GK: 'Goalkeeper', DF: 'Defender', MF: 'Midfielder', FW: 'Forward' })[player.position] || 'Player';
            return `<a class="player-card player-directory-card" href="team-details.html?id=${player.team_id}"><div class="player-avatar">${avatar}</div><span class="jersey">#${player.jersey_number} · ${position}</span><h4>${name}</h4><p>${escapeHtml(player.team)} · ${escapeHtml(player.faculty)}</p><strong class="goal-count">${player.goals} Goals</strong></a>`;
        }).join('') : '<div class="empty">No players match your search.</div>';
    };
    $('#playerSearch').addEventListener('input', render);
    $('#playerTeam').addEventListener('change', render);
    render();
}

const page = document.body.dataset.page; if (page === 'home') initIndex().catch(e => console.error(e)); if (page === 'groups') initGroups().catch(e => console.error(e)); if (page === 'teams') initTeams().catch(e => console.error(e)); if (page === 'players') initPlayers().catch(e => { console.error(e); $('#players').innerHTML = '<div class="empty">Players could not be loaded.</div>'; }); if (page === 'team') initTeamDetails().catch(e => console.error(e)); if (page === 'matches') initMatches().catch(e => console.error(e)); if (page === 'standings') initStandings().catch(e => console.error(e)); if (page === 'scorers') initScorers().catch(e => console.error(e));
