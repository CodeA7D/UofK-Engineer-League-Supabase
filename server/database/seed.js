const bcrypt = require('bcryptjs');
const db = require('./db');

async function seed() {
    const counts = await db.get('SELECT COUNT(*) c FROM teams');
    const adminPassword = process.env.ADMIN_PASSWORD;
    if (counts.c > 0) {
        if (adminPassword !== undefined) {
            if (adminPassword.length < 12) throw new Error('Set ADMIN_PASSWORD to a value with at least 12 characters.');
            await db.run(
                `INSERT INTO admins(username,password_hash,name) VALUES(?,?,?)
                 ON CONFLICT(username) DO UPDATE SET password_hash=excluded.password_hash`,
                ['admin', await bcrypt.hash(adminPassword, 12), 'League Administrator']
            );
            console.log('Database already seeded. Admin password updated.');
        } else {
            console.log('Database already seeded');
        }
        return process.exit(0);
    }
    if (!adminPassword || adminPassword.length < 12) throw new Error('Set ADMIN_PASSWORD to a value with at least 12 characters before seeding.');
    await db.run('DELETE FROM admins');
    await db.run('INSERT INTO admins(username,password_hash,name) VALUES(?,?,?)', ['admin', await bcrypt.hash(adminPassword, 12), 'League Administrator']);
    const fixedGroups = [['Group A', 'A'], ['Group B', 'B'], ['Group C', 'C'], ['Group D', 'D'], ['Group E', 'E'], ['Group F', 'F']];
    for (const [name, code] of fixedGroups) await db.run('INSERT INTO groups(name,code) VALUES(?,?) ON CONFLICT(code) DO UPDATE SET name=excluded.name', [name, code]);
    const faculties = db.fixedFaculties;
    const facultyIds = [];
    for (const name of faculties) { const r = await db.run('INSERT INTO faculties(name,short_name,color) VALUES(?,?,?) ON CONFLICT(name) DO UPDATE SET short_name=excluded.short_name,color=excluded.color RETURNING id', [name, name.split(' ')[0], '#155EEF']); facultyIds.push(r.id) }
    const teams = ['Electric Stars', 'Mechanical United', 'Civil Titans', 'Cyber Falcons', 'Chemical Rovers', 'Architect Kings', 'Power Strikers', 'Turbo FC', 'Build Masters', 'Data Lions', 'Reaction XI', 'Design FC'];
    const teamIds = [];
    for (let i = 0; i < teams.length; i++) { const group = ((i % 6) + 1); const g = await db.get('SELECT id FROM groups WHERE code=?', [String.fromCharCode(65 + ((i % 6)))]); const r = await db.run('INSERT INTO teams(name,faculty_id,group_id,logo,description) VALUES(?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET faculty_id=excluded.faculty_id,group_id=excluded.group_id,description=excluded.description RETURNING id', [teams[i], facultyIds[i % faculties.length], g.id, null, `${teams[i]} represents the University Engineering community with pride, teamwork and competitive spirit.`]); teamIds.push(r.id) }
    const firstNames = ['Omar', 'Ahmed', 'Hassan', 'Yusuf', 'Ali', 'Khalid', 'Adam', 'Musa', 'Samir', 'Bilal', 'Ibrahim', 'Hamza', 'Tariq', 'Zayd', 'Rayan', 'Karim', 'Faris', 'Salem'];
    const lastNames = ['Mohamed', 'Hassan', 'Ali', 'Ibrahim', 'Abdallah', 'Saleh', 'Mahmoud', 'Osman', 'Kamal', 'Adam', 'Nasr', 'Bashir'];
    const positions = ['GK', 'DF', 'DF', 'MF', 'MF', 'FW', 'FW', 'DF', 'MF', 'FW'];
    for (let t = 0; t < teamIds.length; t++)for (let p = 0; p < 10; p++) await db.run('INSERT INTO players(team_id,full_name,jersey_number,position,photo) VALUES(?,?,?,?,?)', [teamIds[t], `${firstNames[(t * 10 + p) % firstNames.length]} ${lastNames[(t * 3 + p) % lastNames.length]}`, p + 1, positions[p], null]);
    const upcoming = [[teamIds[10], teamIds[11], 6, 'TBA', 'TBA'], [teamIds[0], teamIds[6], 1, 'TBA', 'TBA'], [teamIds[2], teamIds[8], 3, 'TBA', 'TBA'], [teamIds[4], teamIds[10], 5, 'TBA', 'TBA']];
    for (const [h, a, g, date, time] of upcoming) await db.run(`INSERT INTO matches(home_team_id,away_team_id,group_id,match_date,match_time,status) VALUES(?,?,?,?,?,'Upcoming')`, [h, a, g, date, time]);
    console.log('Seed complete. Admin username: admin');
    process.exit(0);
}
seed().catch(e => { console.error(e); process.exit(1) });
