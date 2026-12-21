const path = require('path');
const express = require('express');
const session = require('express-session');
const db = require('./server/database/db');
const { uploadDir } = require('./server/storage');

const app = express();
const PORT = process.env.PORT || 3000;

if (process.env.ADMIN_PASSWORD !== undefined && process.env.ADMIN_PASSWORD.length < 12) {
    throw new Error('ADMIN_PASSWORD must contain at least 12 characters');
}

app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(session({
    secret: process.env.SESSION_SECRET || 'engineering-league-development-secret',
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: 'lax', maxAge: 1000 * 60 * 60 * 8 }
}));

app.use('/uploads', express.static(uploadDir));
app.use(express.static(path.join(__dirname, 'public')));

app.use('/api/auth', require('./server/routes/auth'));
app.use('/api/public', require('./server/routes/public'));
app.use('/api/admin', require('./server/routes/admin'));

app.get('/api/health', (req, res) => res.json({ ok: true }));

app.use((err, req, res, next) => {
    console.error(err);
    let status = err.status || 500;
    if (err.code === 'LIMIT_FILE_SIZE') status = 413;
    if (err.code === 'LIMIT_UNEXPECTED_FILE') status = 400;
    if (err.code === '23505' || (typeof err.code === 'string' && err.code.startsWith('SQLITE_CONSTRAINT'))) status = 409;
    res.status(status).json({ error: err.message || 'Server error' });
});

async function start() {
    await db.init();
    app.listen(PORT, () => {
        console.log(`Engineering League running at http://localhost:${PORT}`);
    });
}

start().catch(error => {
    console.error('Failed to start application:', error);
    process.exit(1);
});

async function shutdown(signal) {
    console.log(`${signal} received; closing database connection.`);
    await db.close();
    process.exit(0);
}

process.once('SIGTERM', () => shutdown('SIGTERM'));
process.once('SIGINT', () => shutdown('SIGINT'));
